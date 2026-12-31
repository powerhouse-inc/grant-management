import { createHash } from "node:crypto";
import type { IRelationalDb } from "@powerhousedao/shared/processors";
import {
  createTestRelationalDb,
  operationsWithContext,
  testOperation,
} from "@powerhousedao/shared/processors/testing";
import type { Action, OperationWithContext } from "document-model";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GrantCall } from "../../document-models/grant-call/index.js";
import { GrantEvidence } from "../../document-models/grant-evidence/index.js";
import {
  PROBLEMS,
  readFileText,
} from "../../editors/grant-management/kit/files/index.js";
import { grantsFilesFactoryBuilder, hostDrives, hostPorts } from "./factory.js";
import {
  CALL_TYPE,
  DRIVE_TYPE,
  EVIDENCE_TYPE,
  GrantsFiles,
  RECHECK_MS,
  type DriveReads,
  type GrantsFilesPorts,
} from "./processor.js";
import { isPrivateAddress, safeFetch } from "./safe-fetch.js";
import type { DB } from "./schema.js";
import { EVIDENCE_FILE_ID, fetchCallFile, PENDING_WAITS_MS } from "./work.js";

const callsDrive = "drive-calls";
const NOW = "2027-03-01T09:00:05.000Z";
const GUIDE_URL = "https://northwind.example/calls/open-tools-3/guide.pdf";

let db: IRelationalDb | undefined;

afterEach(async () => {
  await db?.destroy();
  db = undefined;
  vi.restoreAllMocks();
});

const bytesOf = (text: string) => new TextEncoder().encode(text);
const refOf = (bytes: Uint8Array) =>
  `attachment://v1:${createHash("sha256").update(bytes).digest("hex")}`;

type AnyDocument = { header: { id: string }; state: unknown };

/** A host in memory: a web, an attachment store and documents that take actions. */
function createWorld() {
  const web = new Map<string, () => Response | Promise<Response>>();
  const hosts = new Map<string, string[]>([
    ["northwind.example", ["93.184.216.34"]],
  ]);
  const store = new Map<string, { bytes: Uint8Array; mimeType: string }>();
  const pending = new Map<string, number>();
  const calls = new Map<string, ReturnType<typeof newCall>>();
  const evidence = new Map<string, ReturnType<typeof newEvidence>>();
  const sent: { documentId: string; action: Action }[] = [];
  const fetched: string[] = [];
  const waited: number[] = [];
  let failDispatch = false;
  let now = NOW;
  // The drives that hold each document. One not named here is in the drive under test.
  const holders = new Map<string, string[] | Error>();
  const asked: string[] = [];
  const drives: DriveReads = {
    holdersOf: (documentId) => {
      asked.push(documentId);
      const found = holders.get(documentId) ?? [callsDrive];
      return found instanceof Error
        ? Promise.reject(found)
        : Promise.resolve(found);
    },
  };

  const ports: GrantsFilesPorts = {
    fetch: (url) => {
      fetched.push(url);
      const answer = web.get(url);
      if (answer === undefined) return Promise.reject(new Error("no route"));
      return Promise.resolve(answer());
    },
    lookup: (host) => {
      const found = hosts.get(host);
      return found === undefined
        ? Promise.reject(new Error("ENOTFOUND"))
        : Promise.resolve(found);
    },
    storeAttachment: ({ bytes, mimeType }) => {
      const ref = refOf(bytes);
      store.set(ref, { bytes, mimeType: mimeType ?? "" });
      return Promise.resolve(ref);
    },
    readAttachment: ({ ref }) => {
      const left = pending.get(ref) ?? 0;
      if (left > 0) {
        pending.set(ref, left - 1);
        return Promise.reject(
          Object.assign(new Error("still uploading"), {
            name: "AttachmentPending",
          }),
        );
      }
      const held = store.get(ref);
      if (held === undefined) {
        return Promise.reject(
          Object.assign(new Error("missing"), { name: "AttachmentNotFound" }),
        );
      }
      return Promise.resolve({ bytes: held.bytes, mimeType: held.mimeType });
    },
    dispatch: (documentId, actions) => {
      if (failDispatch) return Promise.reject(new Error("the reactor is down"));
      for (const action of actions) {
        sent.push({ documentId, action });
        const call = calls.get(documentId);
        if (call) {
          calls.set(documentId, GrantCall.reducer(call, action));
        }
        const file = evidence.get(documentId);
        if (file) {
          evidence.set(documentId, GrantEvidence.reducer(file, action));
        }
      }
      return Promise.resolve();
    },
    // A stand-in reader: a form feed ends a page, and a file that starts with SCAN has no text.
    readFileText: (bytes, hint) => {
      const text = new TextDecoder().decode(bytes);
      if (text.startsWith("THROW")) return Promise.reject(new Error("boom"));
      return Promise.resolve(
        text.startsWith("SCAN")
          ? {
              kind: "PDF" as const,
              pages: [],
              problem: `${hint.name} is a scan without text.`,
            }
          : { kind: "PDF" as const, pages: text.split("\f"), problem: null },
      );
    },
    now: () => now,
    wait: (ms) => {
      waited.push(ms);
      return Promise.resolve();
    },
  };

  return {
    web,
    hosts,
    store,
    pending,
    calls,
    evidence,
    sent,
    fetched,
    waited,
    ports,
    drives,
    holders,
    asked,
    setNow: (value: string) => {
      now = value;
    },
    failDispatch: (value: boolean) => {
      failDispatch = value;
    },
    pdf: (url: string, text: string) =>
      web.set(
        url,
        () =>
          new Response(bytesOf(text), {
            headers: { "content-type": "application/pdf; charset=binary" },
          }),
      ),
  };
}

function newCall() {
  return GrantCall.utils.createDocument();
}
function newEvidence() {
  return GrantEvidence.utils.createDocument();
}

async function createProcessor(world = createWorld()) {
  db = createTestRelationalDb();
  const namespace = GrantsFiles.getNamespace(callsDrive);
  const store = await db.createNamespace<DB>(namespace);
  const processor = new GrantsFiles(namespace, {}, store, callsDrive);
  processor.ports = world.ports;
  processor.drives = world.drives;
  await processor.initAndUpgrade();
  return { processor, store, world };
}

/** The document's operations from `from` on, each with the state the document has now. */
function delivery(document: AnyDocument, from = 0): OperationWithContext[] {
  return operationsWithContext(document as never)
    .filter(
      (entry) =>
        entry.context.scope === "global" && entry.operation.index >= from,
    )
    .map((entry) => ({
      ...entry,
      context: {
        ...entry.context,
        resultingState: JSON.stringify(document.state),
      },
    }));
}

const guide = {
  id: "file-guide",
  name: "Guide for applicants",
  url: GUIDE_URL,
};

function callWithGuide(world: ReturnType<typeof createWorld>) {
  const document = GrantCall.reducer(
    newCall(),
    GrantCall.actions.addCallFile(guide),
  );
  world.calls.set(document.header.id, document);
  return document;
}

const pagesOf = (store: IRelationalDb<DB>, documentId: string) =>
  store
    .selectFrom("pages")
    .select(["file_id", "page", "text"])
    .where("document_id", "=", documentId)
    .orderBy("file_id")
    .orderBy("page")
    .execute();

const fileOf = (world: ReturnType<typeof createWorld>, callId: string) =>
  world.calls.get(callId)?.state.global.files[0];

describe("GrantsFiles: a call's files", () => {
  it("fetches a file from its link, stores the copy, splits it into pages and reports", async () => {
    const { processor, store, world } = await createProcessor();
    world.pdf(GUIDE_URL, "Who may apply\fWhat to send");
    const call = callWithGuide(world);

    await processor.onOperations(delivery(call));

    const copy = refOf(bytesOf("Who may apply\fWhat to send"));
    expect(world.store.get(copy)?.mimeType).toBe("application/pdf");
    expect(await pagesOf(store, call.header.id)).toEqual([
      { file_id: "file-guide", page: 1, text: "Who may apply" },
      { file_id: "file-guide", page: 2, text: "What to send" },
    ]);
    expect(world.sent.map((each) => each.action.type)).toEqual([
      "SET_FILE_COPY",
    ]);
    expect(fileOf(world, call.header.id)).toMatchObject({
      copy,
      copiedAt: NOW,
      pages: 2,
      problem: null,
    });
    expect(processor.lastFailure).toBeNull();
  });

  it("changes nothing when the same operation arrives twice, or when its own report comes back", async () => {
    const { processor, store, world } = await createProcessor();
    world.pdf(GUIDE_URL, "Who may apply\fWhat to send");
    const call = callWithGuide(world);
    const batch = delivery(call);

    await processor.onOperations(batch);
    const before = {
      pages: await pagesOf(store, call.header.id),
      files: await store.selectFrom("files").selectAll().execute(),
    };
    await processor.onOperations(batch);
    // The call now holds SET_FILE_COPY as well, which the processor receives too.
    await processor.onOperations(
      delivery(world.calls.get(call.header.id) as AnyDocument),
    );

    expect(world.fetched).toEqual([GUIDE_URL]);
    expect(world.sent).toHaveLength(1);
    expect({
      pages: await pagesOf(store, call.header.id),
      files: await store.selectFrom("files").selectAll().execute(),
    }).toEqual(before);
  });

  it("records why a fetch failed on the call's file, and doesn't try again by itself", async () => {
    const { processor, store, world } = await createProcessor();
    world.web.set(GUIDE_URL, () => new Response("gone", { status: 404 }));
    const call = callWithGuide(world);

    await expect(
      processor.onOperations(delivery(call)),
    ).resolves.toBeUndefined();
    await processor.onOperations(delivery(call));

    expect(fileOf(world, call.header.id)).toMatchObject({
      copy: null,
      pages: null,
      problem: "There is nothing at this link any more. Check the link.",
    });
    expect(world.fetched).toHaveLength(1);
    expect(await pagesOf(store, call.header.id)).toEqual([]);
    expect(
      await store.selectFrom("files").select(["ref", "problem"]).execute(),
    ).toEqual([
      {
        ref: null,
        problem: "There is nothing at this link any more. Check the link.",
      },
    ]);
  });

  it("refuses a link to a private or loopback address, and never asks it", async () => {
    const { processor, world } = await createProcessor();
    world.hosts.set("intranet.northwind.example", ["10.0.0.5"]);
    const links = [
      "http://127.0.0.1:8080/admin",
      "http://[::1]/",
      "http://localhost/guide.pdf",
      "https://intranet.northwind.example/guide.pdf",
      "http://169.254.169.254/latest/meta-data/",
    ];
    let call = newCall();
    links.forEach((url, index) => {
      call = GrantCall.reducer(
        call,
        GrantCall.actions.addCallFile({ id: `file-${index}`, name: "f", url }),
      );
    });
    world.calls.set(call.header.id, call);

    for (const entry of delivery(call)) {
      await processor.onOperations([
        {
          ...entry,
          context: {
            ...entry.context,
            resultingState: JSON.stringify(
              world.calls.get(call.header.id)?.state,
            ),
          },
        },
      ]);
    }

    expect(world.fetched).toEqual([]);
    expect(
      world.calls
        .get(call.header.id)
        ?.state.global.files.map((file) => file.problem),
    ).toEqual(
      links.map(
        () => "The link points to a private address, so it wasn't fetched.",
      ),
    );
  });

  it("refuses a redirect that leads to a private address", async () => {
    const { processor, world } = await createProcessor();
    world.web.set(
      GUIDE_URL,
      () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://192.168.1.10/secret" },
        }),
    );
    const call = callWithGuide(world);

    await processor.onOperations(delivery(call));

    expect(world.fetched).toEqual([GUIDE_URL]);
    expect(fileOf(world, call.header.id)?.problem).toBe(
      "The link points to a private address, so it wasn't fetched.",
    );
  });

  it("keeps the copy and records the problem when the file can't be read", async () => {
    const { processor, store, world } = await createProcessor();
    world.pdf(GUIDE_URL, "SCAN of a paper guide");
    const call = callWithGuide(world);

    await processor.onOperations(delivery(call));

    expect(fileOf(world, call.header.id)).toMatchObject({
      copy: refOf(bytesOf("SCAN of a paper guide")),
      pages: 0,
      // The link's file name stands in for a name without an extension.
      problem: "guide.pdf is a scan without text.",
    });
    expect(await pagesOf(store, call.header.id)).toEqual([]);
  });

  it("reads a copy a person uploaded, waiting while the upload finishes", async () => {
    const { processor, store, world } = await createProcessor();
    const bytes = bytesOf("Page one\fPage two\fPage three");
    const copy = refOf(bytes) as `attachment://v1:${string}`;
    world.store.set(copy, { bytes, mimeType: "application/pdf" });
    world.pending.set(copy, 2);
    const call = GrantCall.reducer(
      newCall(),
      GrantCall.actions.addCallFile({ id: "file-1", name: "rules.pdf", copy }),
    );
    world.calls.set(call.header.id, call);

    await processor.onOperations(delivery(call));

    expect(world.waited).toEqual(PENDING_WAITS_MS.slice(0, 2));
    expect(world.fetched).toEqual([]);
    expect(await pagesOf(store, call.header.id)).toHaveLength(3);
    expect(fileOf(world, call.header.id)).toMatchObject({
      copy,
      pages: 3,
      problem: null,
    });
  });

  it("says so when an upload never finishes, or the copy is missing", async () => {
    const { processor, world } = await createProcessor();
    const stuck = refOf(bytesOf("stuck")) as `attachment://v1:${string}`;
    const missing = refOf(bytesOf("missing")) as `attachment://v1:${string}`;
    world.store.set(stuck, { bytes: bytesOf("stuck"), mimeType: "" });
    world.pending.set(stuck, 99);
    let call = GrantCall.reducer(
      newCall(),
      GrantCall.actions.addCallFile({ id: "a", name: "a.pdf", copy: stuck }),
    );
    world.calls.set(call.header.id, call);
    await processor.onOperations(delivery(call));
    call = GrantCall.reducer(
      world.calls.get(call.header.id) as typeof call,
      GrantCall.actions.addCallFile({ id: "b", name: "b.pdf", copy: missing }),
    );
    world.calls.set(call.header.id, call);
    await processor.onOperations(delivery(call).slice(-1));

    expect(world.waited).toEqual(PENDING_WAITS_MS);
    expect(
      world.calls
        .get(call.header.id)
        ?.state.global.files.map((file) => file.problem),
    ).toEqual([
      "The upload didn't finish, so the file couldn't be read. Add it again.",
      "The file is no longer there. Add it again.",
    ]);
  });

  it("fetches the files again when asked, and a failed fetch keeps the pages of the copy we hold", async () => {
    const { processor, store, world } = await createProcessor();
    world.pdf(GUIDE_URL, "First edition");
    let call = callWithGuide(world);
    await processor.onOperations(delivery(call));

    // A new edition is out.
    world.pdf(GUIDE_URL, "Second edition\fWith an annex");
    call = GrantCall.reducer(
      world.calls.get(call.header.id) as typeof call,
      GrantCall.actions.requestFetch({ at: "2027-03-02T06:00:00.000Z" }),
    );
    world.calls.set(call.header.id, call);
    const asked = delivery(call).slice(-1);
    await processor.onOperations(asked);
    await processor.onOperations(asked);

    expect(world.fetched).toHaveLength(2);
    expect(await pagesOf(store, call.header.id)).toEqual([
      { file_id: "file-guide", page: 1, text: "Second edition" },
      { file_id: "file-guide", page: 2, text: "With an annex" },
    ]);
    const after = world.calls.get(call.header.id) as typeof call;
    expect(after.state.global.fetchAskedAt).toBeNull();
    expect(after.state.global.files[0].pages).toBe(2);

    // The next day the server is down.
    world.web.set(GUIDE_URL, () => new Response("", { status: 503 }));
    const again = GrantCall.reducer(
      after,
      GrantCall.actions.requestFetch({ at: "2027-03-03T06:00:00.000Z" }),
    );
    world.calls.set(call.header.id, again);
    await processor.onOperations(delivery(again).slice(-1));

    const last = world.calls.get(call.header.id) as typeof call;
    expect(last.state.global.files[0]).toMatchObject({
      copy: refOf(bytesOf("Second edition\fWith an annex")),
      problem: "The website couldn't give us this file. Try again later.",
    });
    expect(last.state.global.fetchWaitsFor).toEqual([]);
    expect(await pagesOf(store, call.header.id)).toHaveLength(2);

    // An old request, delivered again with today's state, is not answered twice.
    const stale = delivery(last).filter(
      (entry) => entry.operation.action.type === "REQUEST_FETCH",
    );
    await processor.onOperations(stale);
    expect(world.fetched).toHaveLength(3);
  });

  it("builds the pages again from the stored copy without fetching or reporting", async () => {
    const { processor, store, world } = await createProcessor();
    world.pdf(GUIDE_URL, "Who may apply\fWhat to send");
    const call = callWithGuide(world);
    await processor.onOperations(delivery(call));
    const done = world.calls.get(call.header.id) as AnyDocument;

    // An admin's rebuild empties the tables and delivers everything again.
    await processor.clear();
    await processor.onOperations(delivery(done));

    expect(world.fetched).toHaveLength(1);
    expect(world.sent).toHaveLength(1);
    expect(await pagesOf(store, call.header.id)).toHaveLength(2);
  });

  it("never throws when the result can't be reported", async () => {
    const { processor, store, world } = await createProcessor();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    world.pdf(GUIDE_URL, "Who may apply");
    world.failDispatch(true);
    const call = callWithGuide(world);

    await expect(
      processor.onOperations(delivery(call)),
    ).resolves.toBeUndefined();

    expect(error).toHaveBeenCalledOnce();
    // The pages are kept, so a later request has less to do.
    expect(await pagesOf(store, call.header.id)).toHaveLength(1);
  });

  it("never throws on a state it can't read, and handles the rest", async () => {
    const { processor, world } = await createProcessor();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    world.pdf(GUIDE_URL, "Who may apply");
    const call = callWithGuide(world);
    const [good] = delivery(call);
    const broken = {
      ...good,
      context: { ...good.context, resultingState: "{not json" },
    };
    const refused = {
      ...good,
      operation: {
        ...good.operation,
        action: { ...good.operation.action, input: { id: "no-such-file" } },
      },
    };
    const empty = {
      ...good,
      context: { ...good.context, resultingState: "null" },
    };
    const other = testOperation({
      documentId: call.header.id,
      documentType: CALL_TYPE,
      type: "SET_CALL_DETAILS",
    });

    await expect(
      processor.onOperations([broken, refused, empty, other, good]),
    ).resolves.toBeUndefined();

    expect(processor.lastFailure).toContain(call.header.id);
    expect(error).toHaveBeenCalledOnce();
    expect(world.sent).toHaveLength(1);
  });

  it("only deletes pages while it has no ports", async () => {
    const { processor, world } = await createProcessor();
    processor.ports = null;
    world.pdf(GUIDE_URL, "Who may apply");

    await processor.onOperations(delivery(callWithGuide(world)));

    expect(world.fetched).toEqual([]);
  });
});

describe("GrantsFiles: a file fetched again", () => {
  const FIRST = "Who may apply\fWhat to send";
  const LATER = "2027-03-02T06:00:05.000Z";

  /** A call whose guide was fetched once, and read. */
  async function readGuide() {
    const { processor, store, world } = await createProcessor();
    world.pdf(GUIDE_URL, FIRST);
    const call = callWithGuide(world);
    const id = call.header.id;
    await processor.onOperations(delivery(call));
    let read = world.calls.get(id) as typeof call;
    for (const action of [
      GrantCall.actions.requestReading({ at: NOW }),
      GrantCall.actions.recordReading({
        conditions: [],
        requirements: [],
        criteria: [],
        readWith: "reader-model-1",
        askedAt: NOW,
      }),
    ]) {
      read = GrantCall.reducer(read, action);
    }
    world.calls.set(id, read);
    expect(read.state.global).toMatchObject({
      reading: "READ",
      readAskedAt: null,
    });
    return { processor, store, world, id, copy: refOf(bytesOf(FIRST)) };
  }

  /** Asks for the call's files again, as Watch does each morning, and delivers the request. */
  async function fetchAgain(
    processor: GrantsFiles,
    world: ReturnType<typeof createWorld>,
    id: string,
    at: string,
  ) {
    const asked = GrantCall.reducer(
      world.calls.get(id) as ReturnType<typeof newCall>,
      GrantCall.actions.requestFetch({ at }),
    );
    world.calls.set(id, asked);
    await processor.onOperations(delivery(asked).slice(-1));
    return (world.calls.get(id) as ReturnType<typeof newCall>).state.global;
  }

  it("keeps the copy and pages it holds when the link gives a file it can't read, one without text, or another kind of file", async () => {
    const { processor, store, world, id, copy } = await readGuide();
    const pages = await pagesOf(store, id);
    const stored = world.store.size;

    world.pdf(GUIDE_URL, "SCAN of a notice");
    let call = await fetchAgain(
      processor,
      world,
      id,
      "2027-03-02T06:00:00.000Z",
    );
    expect(call.files[0]).toMatchObject({
      copy,
      pages: 2,
      problem:
        "Fetched again, the file couldn't be read, so the copy we hold is kept. guide.pdf is a scan without text.",
    });
    expect(call.fetchAskedAt).toBeNull();

    world.pdf(GUIDE_URL, " \f\n");
    call = await fetchAgain(processor, world, id, "2027-03-03T06:00:00.000Z");
    expect(call.files[0]).toMatchObject({
      copy,
      problem:
        "Fetched again, the file has no text, so the copy we hold is kept.",
    });

    // A "not found" page, served as if all were well.
    const read = world.ports.readFileText;
    world.ports.readFileText = (bytes, hint) =>
      (hint.mimeType ?? "").startsWith("text/html")
        ? Promise.resolve({
            kind: "HTML" as const,
            pages: ["Page not found. Back to the home page."],
            problem: null,
          })
        : read(bytes, hint);
    world.web.set(
      GUIDE_URL,
      () =>
        new Response(bytesOf("<html><p>Page not found.</p></html>"), {
          headers: { "content-type": "text/html; charset=utf-8" },
        }),
    );
    call = await fetchAgain(processor, world, id, "2027-03-04T06:00:00.000Z");
    expect(call.files[0]).toMatchObject({
      copy,
      problem:
        "Fetched again, the link gave another kind of file (HTML, not PDF), so the copy we hold is kept.",
    });

    expect(call.readAskedAt).toBeNull();
    expect(await pagesOf(store, id)).toEqual(pages);
    expect(world.store.size).toBe(stored);
    expect(processor.lastFailure).toBeNull();

    // The funder's new edition replaces it, and the call is read again.
    world.ports.readFileText = read;
    world.pdf(GUIDE_URL, `${FIRST}\fAn annex`);
    world.setNow(LATER);
    call = await fetchAgain(processor, world, id, "2027-03-05T06:00:00.000Z");
    expect(call.files[0]).toMatchObject({
      copy: refOf(bytesOf(`${FIRST}\fAn annex`)),
      pages: 3,
      problem: null,
    });
    expect(call.readAskedAt).toBe(LATER);
    expect(await pagesOf(store, id)).toHaveLength(3);
  });

  it("keeps the copy it holds, and asks for no reading, when the link gives the same text in other bytes", async () => {
    const { processor, store, world, id, copy } = await readGuide();
    const pages = await pagesOf(store, id);
    const changedBytes = "Who may apply \fWhat  to send\n";
    world.pdf(GUIDE_URL, changedBytes);
    world.setNow(LATER);

    const call = await fetchAgain(
      processor,
      world,
      id,
      "2027-03-02T06:00:00.000Z",
    );

    expect(call.files[0]).toMatchObject({
      copy,
      pages: 2,
      problem: null,
      copiedAt: LATER,
    });
    expect(call.readAskedAt).toBeNull();
    expect(call.fetchAskedAt).toBeNull();
    expect(world.store.has(refOf(bytesOf(changedBytes)))).toBe(false);
    expect(await pagesOf(store, id)).toEqual(pages);
    expect(world.sent.at(-1)?.action.input).toMatchObject({
      copy,
      newText: false,
    });
  });

  it("compares with the copy the call holds even when its pages must be built again first", async () => {
    const { processor, store, world, id, copy } = await readGuide();
    // An admin's rebuild emptied the tables, and the first thing delivered is the morning's request.
    await processor.clear();
    world.pdf(GUIDE_URL, "SCAN of a notice");

    const call = await fetchAgain(
      processor,
      world,
      id,
      "2027-03-02T06:00:00.000Z",
    );

    expect(call.files[0]?.copy).toBe(copy);
    expect(call.files[0]?.problem).toContain("the copy we hold is kept");
    expect(await pagesOf(store, id)).toHaveLength(2);
  });

  it("tells the call that a first copy brings new text", async () => {
    const { world } = await readGuide();
    expect(world.sent[0].action.input).toMatchObject({ newText: true });
  });

  it("has a call read again when an upload's pages arrive after a reading that went without them", async () => {
    const { processor, world, id } = await readGuide();
    const bytes = bytesOf("Annex B\fDeclaration of honour");
    const copy = refOf(bytes) as `attachment://v1:${string}`;
    world.store.set(copy, { bytes, mimeType: "application/pdf" });
    // A person uploads an annex. The reading ran before its pages were split.
    let call = world.calls.get(id) as ReturnType<typeof newCall>;
    for (const action of [
      GrantCall.actions.addCallFile({
        id: "file-annex",
        name: "annex.pdf",
        copy,
      }),
      GrantCall.actions.requestReading({ at: LATER }),
      GrantCall.actions.recordReading({
        conditions: [],
        requirements: [],
        criteria: [],
        readWith: "reader-model-1",
        askedAt: LATER,
      }),
    ]) {
      call = GrantCall.reducer(call, action);
    }
    world.calls.set(id, call);
    expect(call.state.global.readAskedAt).toBeNull();
    world.setNow("2027-03-02T06:01:00.000Z");

    await processor.onOperations(delivery(call).slice(-3, -2));

    const after = (world.calls.get(id) as typeof call).state.global;
    expect(after.files[1]).toMatchObject({ copy, pages: 2 });
    expect(after.readAskedAt).toBe("2027-03-02T06:01:00.000Z");
  });
});

describe("GrantsFiles: a report that didn't arrive", () => {
  const ANNEX_URL = "https://northwind.example/calls/open-tools-3/annex.pdf";

  it("sends it again from what it holds once the call is touched, without fetching again", async () => {
    const { processor, world } = await createProcessor();
    vi.spyOn(console, "error").mockImplementation(() => {});
    world.pdf(GUIDE_URL, "Who may apply\fWhat to send");
    world.failDispatch(true);
    const call = callWithGuide(world);
    const id = call.header.id;
    await processor.onOperations(delivery(call));
    expect(fileOf(world, id)).toMatchObject({ copy: null, problem: null });

    // Asking for a reading touches the call. While the reactor is still down, nothing changes.
    const touch = GrantCall.reducer(
      world.calls.get(id) as typeof call,
      GrantCall.actions.requestReading({ at: "2027-03-01T09:20:00.000Z" }),
    );
    await processor.onOperations(delivery(touch).slice(-1));
    expect(processor.lastFailure).toContain("the reactor is down");

    // The reading waits for the guide. Asking for it again touches the call.
    world.failDispatch(false);
    const asked = GrantCall.reducer(
      world.calls.get(id) as typeof call,
      GrantCall.actions.requestReading({ at: "2027-03-01T09:30:00.000Z" }),
    );
    world.calls.set(id, asked);
    await processor.onOperations(delivery(asked).slice(-1));

    expect(fileOf(world, id)).toMatchObject({
      copy: refOf(bytesOf("Who may apply\fWhat to send")),
      pages: 2,
      problem: null,
    });
    expect(world.fetched).toEqual([GUIDE_URL]);
  });

  it("leaves the call for the next start to look at", async () => {
    const { processor, store, world } = await createProcessor();
    vi.spyOn(console, "error").mockImplementation(() => {});
    processor.reads = {} as never;
    const heads = () => store.selectFrom("heads").selectAll().execute();
    world.pdf(GUIDE_URL, "Who may apply");
    world.failDispatch(true);
    await processor.onOperations(delivery(callWithGuide(world)));
    expect(await heads()).toEqual([]);

    world.failDispatch(false);
    const told = callWithGuide(world);
    await processor.onOperations(delivery(told));
    expect(await heads()).toMatchObject([{ document_id: told.header.id }]);
  });

  it("sends a failure it holds again too", async () => {
    const { processor, world } = await createProcessor();
    vi.spyOn(console, "error").mockImplementation(() => {});
    world.web.set(GUIDE_URL, () => new Response("gone", { status: 404 }));
    world.failDispatch(true);
    const call = callWithGuide(world);
    await processor.onOperations(delivery(call));
    world.failDispatch(false);
    await processor.onOperations(delivery(call));

    expect(fileOf(world, call.header.id)).toMatchObject({
      copy: null,
      problem: "There is nothing at this link any more. Check the link.",
    });
    expect(world.fetched).toHaveLength(1);
  });

  it("tries it again on a later delivery for any document", async () => {
    const { processor, world } = await createProcessor();
    vi.spyOn(console, "error").mockImplementation(() => {});
    world.pdf(GUIDE_URL, "Who may apply");
    world.failDispatch(true);
    const call = callWithGuide(world);
    await processor.onOperations(delivery(call));

    // Still down a minute later: it waits for the next delivery after that.
    world.setNow(new Date(Date.parse(NOW) + RECHECK_MS).toISOString());
    await processor.onOperations([]);
    expect(fileOf(world, call.header.id)).toMatchObject({ copy: null });
    expect(processor.lastFailure).toContain("the reactor is down");

    world.failDispatch(false);
    world.setNow(new Date(Date.parse(NOW) + 2 * RECHECK_MS).toISOString());
    await processor.onOperations([]);

    expect(fileOf(world, call.header.id)).toMatchObject({
      copy: refOf(bytesOf("Who may apply")),
      pages: 1,
    });
  });

  it("fetches and reports each file once when the states of one delivery don't show its reports yet", async () => {
    const { processor, world } = await createProcessor();
    world.pdf(GUIDE_URL, "Who may apply");
    world.pdf(ANNEX_URL, "Annex A");
    let call = callWithGuide(world);
    call = GrantCall.reducer(
      call,
      GrantCall.actions.addCallFile({
        id: "file-annex",
        name: "Annex",
        url: ANNEX_URL,
      }),
    );
    world.calls.set(call.header.id, call);

    // Both operations come with the state before either report.
    await processor.onOperations(delivery(call));
    await processor.onOperations(delivery(call));

    expect(world.fetched).toEqual([GUIDE_URL, ANNEX_URL]);
    expect(world.sent.map((each) => each.action.type)).toEqual([
      "SET_FILE_COPY",
      "SET_FILE_COPY",
    ]);
  });
});

describe("GrantsFiles: evidence", () => {
  function evidenceWith(
    world: ReturnType<typeof createWorld>,
    text: string,
    name = "register-extract.pdf",
  ) {
    const bytes = bytesOf(text);
    const ref = refOf(bytes) as `attachment://v1:${string}`;
    world.store.set(ref, { bytes, mimeType: "application/pdf" });
    const file = { ref, name, mimeType: "application/pdf" };
    return { ref, file };
  }

  const setFile = (
    file: { ref: `attachment://v1:${string}`; name: string; mimeType: string },
    at = "2027-03-01T08:00:00.000Z",
  ) =>
    GrantEvidence.actions.setFile({
      file,
      kind: "REGISTER_EXTRACT",
      confidential: true,
      personal: false,
      at,
    });

  it("splits an evidence file into pages when a reading is asked for, once", async () => {
    const { processor, store, world } = await createProcessor();
    const { file } = evidenceWith(world, "Registered 2019\fTwo directors");
    let document = GrantEvidence.reducer(newEvidence(), setFile(file));
    document = GrantEvidence.reducer(
      document,
      GrantEvidence.actions.requestFileReading({
        at: "2027-03-01T08:00:01.000Z",
      }),
    );
    world.evidence.set(document.header.id, document);
    const batch = delivery(document);

    await processor.onOperations(batch);
    await processor.onOperations(batch);
    await processor.onOperations(
      delivery(world.evidence.get(document.header.id) as AnyDocument),
    );

    expect(await pagesOf(store, document.header.id)).toEqual([
      { file_id: EVIDENCE_FILE_ID, page: 1, text: "Registered 2019" },
      { file_id: EVIDENCE_FILE_ID, page: 2, text: "Two directors" },
    ]);
    expect(world.sent.map((each) => each.action.type)).toEqual([
      "SET_FILE_TEXT",
    ]);
    expect(world.evidence.get(document.header.id)?.state.global).toMatchObject({
      pages: 2,
      problem: null,
      readAskedAt: null,
    });
  });

  it("records why an evidence file couldn't be read", async () => {
    const { processor, store, world } = await createProcessor();
    const { file } = evidenceWith(world, "SCAN", "certificate.pdf");
    let document = GrantEvidence.reducer(newEvidence(), setFile(file));
    document = GrantEvidence.reducer(
      document,
      GrantEvidence.actions.requestFileReading({
        at: "2027-03-01T08:00:01.000Z",
      }),
    );
    world.evidence.set(document.header.id, document);

    await processor.onOperations(delivery(document));

    expect(world.evidence.get(document.header.id)?.state.global).toMatchObject({
      pages: 0,
      problem: "certificate.pdf is a scan without text.",
      readAskedAt: null,
    });
    expect(await pagesOf(store, document.header.id)).toEqual([]);
    expect(
      await store.selectFrom("files").select(["pages", "problem"]).execute(),
    ).toEqual([
      { pages: 0, problem: "certificate.pdf is a scan without text." },
    ]);
  });

  it("records a reader that throws as a problem", async () => {
    const { processor, world } = await createProcessor();
    const { file } = evidenceWith(world, "THROW");
    let document = GrantEvidence.reducer(newEvidence(), setFile(file));
    document = GrantEvidence.reducer(
      document,
      GrantEvidence.actions.requestFileReading({
        at: "2027-03-01T08:00:01.000Z",
      }),
    );
    world.evidence.set(document.header.id, document);

    await processor.onOperations(delivery(document));

    expect(world.evidence.get(document.header.id)?.state.global.problem).toBe(
      "We couldn't read this file. Please try again.",
    );
  });

  it("deletes the old file's pages when a different file replaces it", async () => {
    const { processor, store, world } = await createProcessor();
    const first = evidenceWith(world, "Old extract");
    const second = evidenceWith(world, "New extract\fSecond page");
    let document = GrantEvidence.reducer(newEvidence(), setFile(first.file));
    document = GrantEvidence.reducer(
      document,
      GrantEvidence.actions.requestFileReading({
        at: "2027-03-01T08:00:01.000Z",
      }),
    );
    world.evidence.set(document.header.id, document);
    await processor.onOperations(delivery(document));
    expect(await pagesOf(store, document.header.id)).toHaveLength(1);

    document = GrantEvidence.reducer(
      world.evidence.get(document.header.id) as typeof document,
      setFile(second.file, "2027-03-05T08:00:00.000Z"),
    );
    world.evidence.set(document.header.id, document);
    await processor.onOperations(delivery(document).slice(-1));

    expect(await pagesOf(store, document.header.id)).toEqual([]);
    expect(await store.selectFrom("files").selectAll().execute()).toEqual([]);
  });

  it("builds an evidence file's pages again without reporting", async () => {
    const { processor, store, world } = await createProcessor();
    const { file } = evidenceWith(world, "Registered 2019");
    let document = GrantEvidence.reducer(newEvidence(), setFile(file));
    document = GrantEvidence.reducer(
      document,
      GrantEvidence.actions.requestFileReading({
        at: "2027-03-01T08:00:01.000Z",
      }),
    );
    world.evidence.set(document.header.id, document);
    await processor.onOperations(delivery(document));
    const done = world.evidence.get(document.header.id) as AnyDocument;

    await processor.clear();
    await processor.onOperations(delivery(done));

    expect(world.sent).toHaveLength(1);
    expect(await pagesOf(store, document.header.id)).toHaveLength(1);
  });

  it("deletes a deleted document's pages", async () => {
    const { processor, store, world } = await createProcessor();
    const { file } = evidenceWith(world, "Curriculum vitae", "cv.pdf");
    let document = GrantEvidence.reducer(newEvidence(), setFile(file));
    document = GrantEvidence.reducer(
      document,
      GrantEvidence.actions.requestFileReading({
        at: "2027-03-01T08:00:01.000Z",
      }),
    );
    world.evidence.set(document.header.id, document);
    world.pdf(GUIDE_URL, "Who may apply");
    const call = callWithGuide(world);
    await processor.onOperations([...delivery(document), ...delivery(call)]);

    await processor.onOperations([
      testOperation({
        documentId: document.header.id,
        documentType: EVIDENCE_TYPE,
        type: "DELETE_DOCUMENT",
        scope: "document",
      }),
    ]);

    expect(await pagesOf(store, document.header.id)).toEqual([]);
    expect(
      await store.selectFrom("files").select("document_id").execute(),
    ).toEqual([{ document_id: call.header.id }]);
    expect(await pagesOf(store, call.header.id)).toHaveLength(1);
  });

  it("drops the pages when the Grant calls drive is deleted", async () => {
    const { processor, store, world } = await createProcessor();
    world.pdf(GUIDE_URL, "Who may apply");
    await processor.onOperations(delivery(callWithGuide(world)));

    await processor.onOperations([
      testOperation({
        documentId: callsDrive,
        documentType: "powerhouse/document-drive",
        type: "DELETE_DOCUMENT",
        scope: "document",
      }),
      ...delivery(callWithGuide(world)),
    ]);

    await expect(
      store.selectFrom("pages").selectAll().execute(),
    ).rejects.toThrow();
    expect(world.fetched).toHaveLength(1);
  });
});

describe("GrantsFiles: one drive's documents", () => {
  const otherDrive = "drive-other";
  const LATER = new Date(Date.parse(NOW) + RECHECK_MS).toISOString();

  /** A drive operation, as the host delivers it. */
  const driveOp = (
    driveId: string,
    type: string,
    input: unknown,
    scope = "global",
  ) =>
    testOperation({
      documentId: driveId,
      documentType: DRIVE_TYPE,
      type,
      input,
      scope,
    });

  const pendingOf = (store: IRelationalDb<DB>) =>
    store.selectFrom("pending").select("document_id").execute();

  it("acts only for a document its own drive holds, so two Grant Management drives fetch a file once", async () => {
    const world = createWorld();
    db = createTestRelationalDb();
    const make = async (driveId: string) => {
      const namespace = GrantsFiles.getNamespace(driveId);
      const store = await (db as IRelationalDb).createNamespace<DB>(namespace);
      const processor = new GrantsFiles(namespace, {}, store, driveId);
      processor.ports = world.ports;
      processor.drives = world.drives;
      await processor.initAndUpgrade();
      return { processor, store };
    };
    const ours = await make(callsDrive);
    const theirs = await make(otherDrive);
    world.pdf(GUIDE_URL, "Who may apply");
    const call = callWithGuide(world);
    world.holders.set(call.header.id, [callsDrive]);

    await ours.processor.onOperations(delivery(call));
    await theirs.processor.onOperations(delivery(call));

    expect(world.fetched).toEqual([GUIDE_URL]);
    expect(world.sent).toHaveLength(1);
    expect(await pagesOf(ours.store, call.header.id)).toHaveLength(1);
    expect(await pagesOf(theirs.store, call.header.id)).toEqual([]);
    expect(await pendingOf(theirs.store)).toEqual([]);

    // Deleting the other drive drops its pages only.
    await theirs.processor.onOperations([
      driveOp(otherDrive, "DELETE_DOCUMENT", {}, "document"),
    ]);
    expect(await pagesOf(ours.store, call.header.id)).toHaveLength(1);
  });

  it("never acts for a document of a drive that isn't a Grant Management drive", async () => {
    const { processor, store, world } = await createProcessor();
    world.pdf(GUIDE_URL, "Who may apply");
    const call = callWithGuide(world);
    world.holders.set(call.header.id, ["drive-notes"]);

    await processor.onOperations(delivery(call));
    await processor.onOperations(delivery(call));

    expect(world.fetched).toEqual([]);
    expect(world.sent).toEqual([]);
    expect(await pendingOf(store)).toEqual([]);
    // Asked once, then remembered.
    expect(world.asked).toEqual([call.header.id]);
  });

  it("keeps a call whose drive isn't known yet, and fetches once its drive adds it", async () => {
    const { processor, store, world } = await createProcessor();
    world.pdf(GUIDE_URL, "Who may apply");
    const call = callWithGuide(world);
    world.holders.set(call.header.id, []);

    await processor.onOperations(delivery(call));
    expect(world.fetched).toEqual([]);
    expect(await pendingOf(store)).toEqual([{ document_id: call.header.id }]);

    // Another drive adding a file changes nothing here.
    await processor.onOperations([
      driveOp(otherDrive, "ADD_FILE", { id: call.header.id }),
    ]);
    expect(world.fetched).toEqual([]);

    await processor.onOperations([
      driveOp(callsDrive, "ADD_FILE", { id: call.header.id }),
    ]);

    expect(world.fetched).toEqual([GUIDE_URL]);
    expect(world.sent.map((each) => each.action.type)).toEqual([
      "SET_FILE_COPY",
    ]);
    expect(await pagesOf(store, call.header.id)).toHaveLength(1);
    expect(await pendingOf(store)).toEqual([]);

    // Its own report comes back, and nothing more happens.
    await processor.onOperations(
      delivery(world.calls.get(call.header.id) as AnyDocument),
    );
    expect(world.fetched).toHaveLength(1);
  });

  it("acts at once when the relationship comes before the call's operations", async () => {
    const { processor, store, world } = await createProcessor();
    world.pdf(GUIDE_URL, "Who may apply");
    const call = callWithGuide(world);
    // The reactor hasn't indexed the relationship yet.
    world.holders.set(call.header.id, []);

    await processor.onOperations([
      driveOp(
        callsDrive,
        "ADD_RELATIONSHIP",
        {
          sourceId: callsDrive,
          targetId: call.header.id,
          relationshipType: "child",
        },
        "document",
      ),
      ...delivery(call),
    ]);

    expect(world.fetched).toEqual([GUIDE_URL]);
    expect(world.asked).toEqual([]);
    expect(await pendingOf(store)).toEqual([]);
  });

  it("reads an evidence file that waited for its drive, from its latest state", async () => {
    const { processor, store, world } = await createProcessor();
    const bytes = bytesOf("Registered 2019");
    const ref = refOf(bytes) as `attachment://v1:${string}`;
    world.store.set(ref, { bytes, mimeType: "application/pdf" });
    let document = GrantEvidence.reducer(
      newEvidence(),
      GrantEvidence.actions.setFile({
        file: { ref, name: "extract.pdf", mimeType: "application/pdf" },
        kind: "REGISTER_EXTRACT",
        confidential: true,
        personal: false,
        at: "2027-03-01T08:00:00.000Z",
      }),
    );
    world.evidence.set(document.header.id, document);
    world.holders.set(document.header.id, []);
    await processor.onOperations(delivery(document));
    document = GrantEvidence.reducer(
      document,
      GrantEvidence.actions.requestFileReading({
        at: "2027-03-01T08:00:01.000Z",
      }),
    );
    world.evidence.set(document.header.id, document);
    await processor.onOperations(delivery(document, 1));
    expect(world.sent).toEqual([]);

    await processor.onOperations([
      driveOp(
        callsDrive,
        "ADD_RELATIONSHIP",
        {
          sourceId: callsDrive,
          targetId: document.header.id,
          relationshipType: "child",
        },
        "document",
      ),
    ]);

    expect(world.sent.map((each) => each.action.type)).toEqual([
      "SET_FILE_TEXT",
    ]);
    expect(await pagesOf(store, document.header.id)).toHaveLength(1);
    expect(await pendingOf(store)).toEqual([]);
  });

  it("builds nothing for a waiting evidence file that was never asked to be read", async () => {
    const { processor, store, world } = await createProcessor();
    const { evidence } = world;
    const document = GrantEvidence.reducer(
      newEvidence(),
      GrantEvidence.actions.setFile({
        file: {
          ref: "attachment://v1:abc",
          name: "extract.pdf",
          mimeType: "application/pdf",
        },
        kind: "REGISTER_EXTRACT",
        confidential: true,
        personal: false,
        at: "2027-03-01T08:00:00.000Z",
      }),
    );
    evidence.set(document.header.id, document);
    world.holders.set(document.header.id, []);
    await processor.onOperations(delivery(document));

    await processor.onOperations([
      driveOp(callsDrive, "ADD_FILE", { id: document.header.id }),
    ]);

    expect(world.sent).toEqual([]);
    expect(await pagesOf(store, document.header.id)).toEqual([]);
    expect(await pendingOf(store)).toEqual([]);
  });

  it("handles a waiting call from the latest state it saw", async () => {
    const { processor, world } = await createProcessor();
    const FAQ_URL = "https://northwind.example/calls/open-tools-3/faq.pdf";
    world.pdf(GUIDE_URL, "Who may apply");
    world.pdf(FAQ_URL, "Questions");
    const first = callWithGuide(world);
    world.holders.set(first.header.id, []);
    await processor.onOperations(delivery(first));
    // A second file is added while the call waits. Here the state comes with an operation the processor doesn't answer.
    const latest = GrantCall.reducer(
      first,
      GrantCall.actions.addCallFile({
        id: "file-faq",
        name: "FAQ",
        url: FAQ_URL,
      }),
    );
    world.calls.set(first.header.id, latest);
    const [, later] = delivery(latest);
    await processor.onOperations([
      {
        ...later,
        operation: {
          ...later.operation,
          action: { ...later.operation.action, type: "SET_CALL_DETAILS" },
        },
      },
    ]);
    expect(world.fetched).toEqual([]);

    world.holders.delete(first.header.id);
    await processor.onOperations(delivery(first));

    expect(world.fetched).toEqual([GUIDE_URL, FAQ_URL]);
  });

  it("looks again for a waiting document's drive on a later delivery", async () => {
    const { processor, store, world } = await createProcessor();
    world.pdf(GUIDE_URL, "Who may apply");
    const mine = callWithGuide(world);
    const theirs = callWithGuide(world);
    world.holders.set(mine.header.id, []);
    world.holders.set(theirs.header.id, []);
    await processor.onOperations([...delivery(mine), ...delivery(theirs)]);
    expect(await pendingOf(store)).toHaveLength(2);

    world.holders.set(mine.header.id, [callsDrive]);
    world.holders.set(theirs.header.id, [otherDrive]);
    // Too soon: nothing is asked again.
    await processor.onOperations([]);
    expect(world.fetched).toEqual([]);

    world.setNow(LATER);
    await processor.onOperations([]);

    expect(world.fetched).toEqual([GUIDE_URL]);
    expect(world.sent.map((each) => each.documentId)).toEqual([mine.header.id]);
    expect(await pendingOf(store)).toEqual([]);
  });

  it("keeps a document waiting when the reactor can't say, and never throws", async () => {
    const { processor, store, world } = await createProcessor();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    world.pdf(GUIDE_URL, "Who may apply");
    const call = callWithGuide(world);
    world.holders.set(call.header.id, new Error("the reactor is busy"));

    await expect(
      processor.onOperations(delivery(call)),
    ).resolves.toBeUndefined();

    expect(processor.lastFailure).toContain("the reactor is busy");
    expect(error).toHaveBeenCalledOnce();
    expect(await pendingOf(store)).toEqual([{ document_id: call.header.id }]);

    // A deleted document stops waiting.
    await processor.onOperations([
      testOperation({
        documentId: call.header.id,
        documentType: CALL_TYPE,
        type: "DELETE_DOCUMENT",
        scope: "document",
      }),
    ]);
    expect(await pendingOf(store)).toEqual([]);
  });

  it("asks the reactor again after a file leaves this drive", async () => {
    const { processor, world } = await createProcessor();
    world.pdf(GUIDE_URL, "Who may apply");
    const call = callWithGuide(world);
    const [added] = delivery(call);
    await processor.onOperations([added]);
    expect(world.asked).toEqual([call.header.id]);

    await processor.onOperations([
      driveOp(
        callsDrive,
        "REMOVE_RELATIONSHIP",
        {
          sourceId: callsDrive,
          targetId: call.header.id,
          relationshipType: "child",
        },
        "document",
      ),
      // Another drive's relationship, or another kind, changes nothing here.
      driveOp(
        otherDrive,
        "ADD_RELATIONSHIP",
        {
          sourceId: otherDrive,
          targetId: call.header.id,
          relationshipType: "child",
        },
        "document",
      ),
    ]);
    world.holders.set(call.header.id, [otherDrive]);
    await processor.onOperations([added]);
    expect(world.asked).toEqual([call.header.id, call.header.id]);

    await processor.onOperations([
      driveOp(callsDrive, "ADD_FILE", { id: call.header.id }),
      driveOp(callsDrive, "DELETE_NODE", { id: "folder-1" }),
    ]);
    await processor.onOperations([added]);
    expect(world.asked).toHaveLength(3);
  });
});

describe("safeFetch", () => {
  const ports = (
    answers: Record<string, () => Response | Promise<Response>>,
  ) => ({
    fetch: (url: string, init: { signal: AbortSignal }) => {
      if (!(url in answers)) return Promise.reject(new Error("no route"));
      const answer = answers[url];
      return Promise.race([
        Promise.resolve(answer()),
        new Promise<Response>((_, reject) => {
          init.signal.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        }),
      ]);
    },
    lookup: (host: string) =>
      host === "nowhere.example"
        ? Promise.reject(new Error("ENOTFOUND"))
        : Promise.resolve(host === "empty.example" ? [] : ["93.184.216.34"]),
  });

  it.each([
    [
      "ftp://northwind.example/guide.pdf",
      "The link isn't a web address, so it wasn't fetched.",
    ],
    ["not a link", "The link isn't a web address, so it wasn't fetched."],
    [
      "https://user:secret@northwind.example/",
      "The link carries a user name or a password, so it wasn't fetched.",
    ],
    ["https://nowhere.example/", "The website in the link couldn't be found."],
    ["https://empty.example/", "The website in the link couldn't be found."],
    [
      "https://northwind.example/unknown",
      "We couldn't fetch this file. Please try again.",
    ],
  ])("refuses %s", async (link, problem) => {
    expect(await safeFetch(link, ports({}))).toEqual({ ok: false, problem });
  });

  it("stops at the size limit, whether the server declares the size or not", async () => {
    const big = new Uint8Array(2048);
    const answers = {
      "https://northwind.example/declared": () =>
        new Response(big, { headers: { "content-length": "2048" } }),
      "https://northwind.example/streamed": () =>
        new Response(
          new ReadableStream({
            pull(controller) {
              controller.enqueue(new Uint8Array(600));
            },
          }),
        ),
    };
    for (const link of Object.keys(answers)) {
      expect(await safeFetch(link, ports(answers), { maxBytes: 1024 })).toEqual(
        {
          ok: false,
          problem: "The file is larger than 0 MB, so it wasn't fetched.",
        },
      );
    }
  });

  it("gives up when the server doesn't answer in time", async () => {
    const result = await safeFetch(
      "https://northwind.example/slow",
      ports({
        "https://northwind.example/slow": () => new Promise<Response>(() => {}),
      }),
      { timeoutMs: 20 },
    );
    expect(result).toEqual({
      ok: false,
      problem: "The website didn't answer within 0 seconds.",
    });
  });

  it("follows redirects to public addresses, up to a limit", async () => {
    const hop = (to: string) => () =>
      new Response(null, { status: 301, headers: { location: to } });
    const answers = {
      "https://northwind.example/a": hop("/b"),
      "https://northwind.example/b": hop("https://northwind.example/c"),
      "https://northwind.example/c": () => new Response("the file"),
      "https://northwind.example/loop": hop("/loop"),
      "https://northwind.example/nowhere": () =>
        new Response(null, { status: 302 }),
      "https://northwind.example/bad": hop("http://[bad"),
      "https://northwind.example/empty": () => new Response(null),
    };

    const found = await safeFetch(
      "https://northwind.example/a",
      ports(answers),
    );
    expect(found).toMatchObject({
      ok: true,
      url: "https://northwind.example/c",
      mimeType: "text/plain",
    });
    expect(
      await safeFetch("https://northwind.example/loop", ports(answers), {
        maxRedirects: 2,
      }),
    ).toEqual({
      ok: false,
      problem: "The link redirects too many times, so it wasn't fetched.",
    });
    expect(
      await safeFetch("https://northwind.example/nowhere", ports(answers)),
    ).toEqual({
      ok: false,
      problem: "The link leads nowhere.",
    });
    expect(
      await safeFetch("https://northwind.example/bad", ports(answers)),
    ).toEqual({
      ok: false,
      problem: "The link leads nowhere.",
    });
    expect(
      await safeFetch("https://northwind.example/empty", ports(answers)),
    ).toEqual({ ok: false, problem: "The website sent an empty file." });
  });

  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.0.1",
    "192.0.0.8",
    "192.0.2.1",
    "198.18.0.1",
    "198.51.100.7",
    "203.0.113.9",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "[::1]",
    "::ffff:127.0.0.1",
    "::ffff:10.0.0.1",
    "::192.168.1.1",
    "64:ff9b::a00:1",
    "fc00::1",
    "fd12:3456::1",
    "fe80::1%eth0",
    "ff02::1",
    "2001:db8::1",
    "not-an-address",
    "1:2:3",
    "1::2::3",
    "::ffff:999.0.0.1",
    "gggg::1",
    "1:2:3:4:5:6:7:8:9",
  ])("treats %s as private", (address) => {
    expect(isPrivateAddress(address)).toBe(true);
  });

  it.each([
    "93.184.216.34",
    "8.8.8.8",
    "172.32.0.1",
    "100.128.0.1",
    "2606:4700:4700::1111",
    "::ffff:8.8.8.8",
    "64:ff9b::808:808",
    "2001:4860:4860:0:0:0:0:8888",
  ])("treats %s as public", (address) => {
    expect(isPrivateAddress(address)).toBe(false);
  });
});

describe("fetchCallFile", () => {
  it("reports that a file couldn't be stored, and says when nothing could record a failure", async () => {
    const world = createWorld();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    world.pdf(GUIDE_URL, "Who may apply");
    const call = callWithGuide(world);
    const saved: unknown[] = [];
    const ports = {
      ...world.ports,
      storeAttachment: () => Promise.reject(new Error("the disk is full")),
      savePages: (record: unknown) => {
        saved.push(record);
        return Promise.resolve();
      },
    };

    const stored = await fetchCallFile(ports, {
      callId: call.header.id,
      file: guide,
      askedAt: NOW,
    });
    expect(stored).toEqual({
      ref: null,
      pages: 0,
      problem: "We couldn't store this file. Please try again.",
      reported: true,
    });
    expect(saved).toHaveLength(1);

    world.failDispatch(true);
    const lost = await fetchCallFile(
      { ...ports, savePages: () => Promise.reject(new Error("no table")) },
      { callId: call.header.id, file: guide, askedAt: NOW },
    );
    expect(lost.reported).toBe(false);
    expect(error).toHaveBeenCalledTimes(4);
  });

  it("fetches a link to an EU topic's page from the topic's JSON, reads its text and adds no linked file", async () => {
    const world = createWorld();
    const page =
      "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/EXAMPLE-2027-TOOLS-01";
    const data =
      "https://ec.europa.eu/info/funding-tenders/opportunities/data/topicDetails/example-2027-tools-01.json";
    world.hosts.set("ec.europa.eu", ["93.184.216.34"]);
    world.web.set(
      data,
      () =>
        new Response(
          JSON.stringify({
            TopicDetails: {
              identifier: "EXAMPLE-2027-TOOLS-01",
              title: "Open tools for research data",
              description:
                '<p>Projects build open tools. See <a href="https://northwind.example/guide.pdf">the guide</a>.</p>',
            },
          }),
          { headers: { "content-type": "application/json" } },
        ),
    );
    const file = { id: "file-page", name: "Call page", url: page };
    const call = GrantCall.reducer(
      newCall(),
      GrantCall.actions.addCallFile(file),
    );
    world.calls.set(call.header.id, call);
    const saved: { pages: string[]; kind: string | null }[] = [];

    const outcome = await fetchCallFile(
      {
        ...world.ports,
        readFileText,
        savePages: (record) => {
          saved.push(record);
          return Promise.resolve();
        },
      },
      { callId: call.header.id, file, askedAt: NOW },
    );
    expect(world.fetched).toEqual([data]);
    expect(outcome).toMatchObject({ pages: 1, problem: null, reported: true });
    expect(saved).toMatchObject([
      {
        kind: "TEXT",
        pages: [
          "Open tools for research data\nTopic: EXAMPLE-2027-TOOLS-01\n\nDescription\n\nProjects build open tools. See the guide.",
        ],
      },
    ]);
    // The file keeps the page's link, for a person to open.
    expect(world.sent.map((each) => each.action.type)).toEqual([
      "SET_FILE_COPY",
    ]);
    expect(fileOf(world, call.header.id)).toMatchObject({
      url: page,
      pages: 1,
      problem: null,
    });
  });

  it("says of a page that needs a browser what to do, never trades words for it, and lets go of what an older version took for its text", async () => {
    const SHELL = `<html><head><title>Winter round</title>${'<script src="/a.js"></script>'.repeat(9)}</head><body><div>Menu</div><div>Loading...</div></body></html>`;
    const url = "https://northwind.example/winter";
    const file = { id: "file-page", name: "winter", url };
    const tried = async (pages: string[] | null) => {
      const world = createWorld();
      world.web.set(
        url,
        () => new Response(SHELL, { headers: { "content-type": "text/html" } }),
      );
      const call = [
        GrantCall.actions.addCallFile(file),
        GrantCall.actions.requestReading({ at: NOW }),
      ].reduce((state, action) => GrantCall.reducer(state, action), newCall());
      world.calls.set(call.header.id, call);
      const outcome = await fetchCallFile(
        { ...world.ports, readFileText, savePages: () => Promise.resolve() },
        {
          callId: call.header.id,
          file,
          askedAt: NOW,
          held: pages && { copy: "attachment://v1:old", kind: "HTML", pages },
        },
      );
      const { files, readAskedAt } = (
        world.calls.get(call.header.id) as ReturnType<typeof newCall>
      ).state.global;
      return { outcome, file: files[0], readAskedAt };
    };

    const first = await tried(null);
    expect(first.file).toMatchObject({
      pages: 1,
      problem: PROBLEMS.needsBrowser,
    });
    // It answers the request that is open, and asks for none of its own.
    expect(first.readAskedAt).toBe(NOW);

    const good = await tried(["Apply by 1 March 2027."]);
    expect(good.outcome.ref).toBeNull();
    expect(good.file.problem).toContain("so the copy we hold is kept");

    const stale = await tried(["Menu\nLoading..."]);
    expect(stale.file).toMatchObject({
      pages: 1,
      problem: PROBLEMS.needsBrowser,
    });
  });

  it("keeps a result off the document when asked, and reports pages that couldn't be kept", async () => {
    const world = createWorld();
    world.pdf(GUIDE_URL, "Who may apply");
    world.web.set(
      "https://northwind.example/missing",
      () => new Response("", { status: 410 }),
    );
    const call = callWithGuide(world);
    const base = { callId: call.header.id, askedAt: NOW };

    const quiet = await fetchCallFile(
      { ...world.ports, savePages: () => Promise.resolve() },
      { ...base, file: guide, report: false },
    );
    const quietFailure = await fetchCallFile(
      { ...world.ports, savePages: () => Promise.resolve() },
      {
        ...base,
        file: { ...guide, url: "https://northwind.example/missing" },
        report: false,
      },
    );
    expect(quiet).toMatchObject({ pages: 1, reported: false });
    expect(quietFailure).toMatchObject({ pages: 0, reported: false });
    expect(world.sent).toEqual([]);

    const unkept = await fetchCallFile(
      {
        ...world.ports,
        savePages: () => Promise.reject(new Error("no table")),
      },
      { ...base, file: guide },
    );
    expect(unkept).toMatchObject({
      pages: 0,
      problem: "We couldn't keep this file's pages. Please try again.",
      reported: true,
    });
  });
});

describe("grantsFilesFactoryBuilder", () => {
  const header = (id: string, slug: string, preferredEditor?: string) =>
    ({
      id,
      slug,
      name: slug,
      ...(preferredEditor === undefined ? {} : { meta: { preferredEditor } }),
    }) as never;

  it("builds a processor for every Grant Management drive, whatever its slug, with the host's ports", async () => {
    db = createTestRelationalDb();
    const factory = await grantsFilesFactoryBuilder({
      relationalDb: db,
      attachments: {},
      dispatch: {},
      read: {},
    } as never);

    expect(
      await factory(header("drive-x", "grant-management"), "switchboard"),
    ).toEqual([]);
    expect(
      await factory(
        header("drive-y", "notes", "powerhouse-drive-explorer"),
        "switchboard",
      ),
    ).toEqual([]);
    const records = await factory(
      header("drive-a", "northwind-grants", "grant-management"),
      "switchboard",
    );

    expect(records).toHaveLength(1);
    const processor = records[0].processor as GrantsFiles;
    expect(processor).toBeInstanceOf(GrantsFiles);
    expect(processor.namespace).toBe(GrantsFiles.getNamespace("drive-a"));
    expect(processor.ports).not.toBeNull();
    expect(processor.drives).not.toBeNull();
    expect(records[0].filter.documentType).toEqual([
      CALL_TYPE,
      EVIDENCE_TYPE,
      DRIVE_TYPE,
    ]);
  });

  it("learns a document's drives from its child relationships, page by page", async () => {
    const edges = (...sources: string[]) =>
      sources.map((sourceId) => ({ sourceId }));
    const getIncomingRelationshipEdges = vi.fn(() =>
      Promise.resolve({
        results: edges("drive-a"),
        next: () => Promise.resolve({ results: edges("drive-b") }),
      }),
    );
    const drives = hostDrives({
      read: { getIncomingRelationshipEdges },
    } as never);

    expect(await drives.holdersOf("call-1")).toEqual(["drive-a", "drive-b"]);
    expect(getIncomingRelationshipEdges).toHaveBeenCalledWith(
      "call-1",
      "child",
    );
  });

  it("stores, reads and writes through the host", async () => {
    const upload = vi.fn(() => Promise.resolve({ ref: "attachment://v1:abc" }));
    const downloadBlob = vi.fn(() =>
      Promise.resolve({
        blob: new Blob([bytesOf("stored")], { type: "application/pdf" }),
      }),
    );
    const execute = vi.fn(() => Promise.resolve({ id: "job", status: "ok" }));
    const ports = hostPorts({
      attachments: { upload, downloadBlob },
      dispatch: { execute },
    } as never);

    expect(
      await ports.storeAttachment({
        documentId: "call-1",
        bytes: bytesOf("fetched"),
        name: "guide.pdf",
        mimeType: null,
      }),
    ).toBe("attachment://v1:abc");
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: "guide.pdf",
        mimeType: "application/octet-stream",
        documentId: "call-1",
      }),
    );
    const read = await ports.readAttachment({
      documentId: "call-1",
      ref: "attachment://v1:abc",
    });
    expect(new TextDecoder().decode(read.bytes)).toBe("stored");
    expect(read.mimeType).toBe("application/pdf");
    downloadBlob.mockResolvedValueOnce({ blob: new Blob([bytesOf("x")]) });
    expect(
      (await ports.readAttachment({ documentId: "c", ref: "r" })).mimeType,
    ).toBeNull();

    const action = GrantEvidence.actions.setFileText({ pages: 1 });
    await ports.dispatch("evidence-1", [action]);
    expect(execute).toHaveBeenCalledWith("evidence-1", "main", [action]);

    // The machine's own name for itself: answered from its hosts file, not the network.
    const own = await ports.lookup("localhost");
    expect(own.length).toBeGreaterThan(0);
    expect(own.every(isPrivateAddress)).toBe(true);
    expect(Date.parse(ports.now())).not.toBeNaN();
    await ports.wait(1);
  });
});

describe("GrantsFiles: the documents a call's page links to", () => {
  const PAGE_URL = "https://northwind.example/calls/open-tools-3/";
  const OTHER_HOST = "files.northwind-gov.example";
  const FORM = `${PAGE_URL}files/form-1.docx`;
  const PLAN = `${PAGE_URL}files/financial-plan.xlsx`;
  const DECISION = `https://${OTHER_HOST}/open-tools-3/decision.pdf`;

  /** An invented call page, with the site's own links around the call's. */
  const pageHtml = (main: string) => `<!DOCTYPE html><html><body>
    <header><a href="/">Home</a><a href="/annual-report.pdf">Report</a></header>
    <nav><a href="/calls/">Calls</a></nav>
    <main><h1>Open Tools, round 3</h1>${main}</main>
    <footer><a href="/privacy.pdf">Privacy</a></footer>
  </body></html>`;

  const MAIN = `
    <p>The <a href="files/form-1.docx">application form</a>
    and the <a href="files/financial-plan.xlsx">financial plan</a>.</p>
    <p><a href="${DECISION}">Decision on the call</a>
    <img src="files/poster.png" alt="Poster"> <a href="/news/">News</a></p>`;

  function linkedWorld() {
    const world = createWorld();
    world.hosts.set(OTHER_HOST, ["93.184.216.35"]);
    const html = (url: string, body: string) =>
      world.web.set(
        url,
        () =>
          new Response(bytesOf(body), {
            headers: { "content-type": "text/html; charset=utf-8" },
          }),
      );
    html(PAGE_URL, pageHtml(MAIN));
    world.pdf(FORM, "Form 1");
    world.pdf(PLAN, "Budget sheet");
    world.pdf(DECISION, "Funding rate 60%");
    return { world, html };
  }

  function callAddedByLink(world: ReturnType<typeof createWorld>) {
    let call = GrantCall.reducer(
      newCall(),
      GrantCall.actions.addCallFile({
        id: "file-page",
        name: PAGE_URL,
        url: PAGE_URL,
      }),
    );
    call = GrantCall.reducer(
      call,
      GrantCall.actions.requestReading({ at: NOW }),
    );
    world.calls.set(call.header.id, call);
    return call;
  }

  const filesOf = (world: ReturnType<typeof createWorld>, callId: string) =>
    world.calls.get(callId)?.state.global.files ?? [];

  /** Delivers what the call holds now, from `from` on, as the host would. */
  async function deliverFrom(
    processor: GrantsFiles,
    world: ReturnType<typeof createWorld>,
    callId: string,
    from: number,
  ) {
    await processor.onOperations(
      delivery(world.calls.get(callId) as AnyDocument, from),
    );
  }

  it("adds the documents the page links to as files of the call before it reports the page, then fetches them", async () => {
    const { world } = linkedWorld();
    const { processor, store } = await createProcessor(world);
    const call = callAddedByLink(world);
    const id = call.header.id;

    await processor.onOperations(delivery(call));

    const types = world.sent.map((each) => each.action.type);
    expect(types).toEqual([
      "ADD_CALL_FILE",
      "ADD_CALL_FILE",
      "ADD_CALL_FILE",
      "SET_FILE_COPY",
    ]);
    // When the page's copy is reported, the reading still waits for the documents.
    expect(
      filesOf(world, id).map((file) => [file.name, file.url, file.copy]),
    ).toEqual([
      [PAGE_URL, PAGE_URL, expect.stringMatching(/^attachment:/)],
      ["form-1.docx", FORM, null],
      ["financial-plan.xlsx", PLAN, null],
      ["decision.pdf", DECISION, null],
    ]);

    await deliverFrom(processor, world, id, 2);

    expect(world.fetched).toEqual([PAGE_URL, FORM, PLAN, DECISION]);
    expect(
      filesOf(world, id).every((file) => file.copy !== null && file.pages),
    ).toBe(true);
    const pages = await pagesOf(store, id);
    expect(pages.map((page) => page.text)).toContain("Funding rate 60%");
    expect(processor.lastFailure).toBeNull();
  });

  it("keeps a form in an old Word or Excel format as a file of the call, and its problem asks for a copy that can be read", async () => {
    const { world, html } = linkedWorld();
    const OLD_FORM = `${PAGE_URL}files/old-form.doc`;
    const OLD_SHEET = `${PAGE_URL}files/old-budget.xls`;
    html(
      PAGE_URL,
      pageHtml(
        `<a href="files/old-form.doc">Form</a> <a href="files/old-budget.xls">Budget</a>`,
      ),
    );
    // The first bytes of every old Office file.
    const oldOffice = new Uint8Array([
      0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0,
    ]);
    for (const [url, type] of [
      [OLD_FORM, "application/msword"],
      [OLD_SHEET, "application/vnd.ms-excel"],
    ]) {
      world.web.set(
        url,
        () => new Response(oldOffice, { headers: { "content-type": type } }),
      );
    }
    // The real reader, so the problem is the one a person sees.
    const { processor } = await createProcessor({
      ...world,
      ports: { ...world.ports, readFileText },
    });
    const call = callAddedByLink(world);
    const id = call.header.id;

    await processor.onOperations(delivery(call));
    await deliverFrom(processor, world, id, 2);

    expect(world.fetched).toEqual([PAGE_URL, OLD_FORM, OLD_SHEET]);
    expect(
      filesOf(world, id)
        .slice(1)
        .map((file) => [file.name, file.problem, file.copy !== null]),
    ).toEqual([
      ["old-form.doc", PROBLEMS.oldDoc, true],
      ["old-budget.xls", PROBLEMS.oldXls, true],
    ]);
    expect(processor.lastFailure).toBeNull();
  });

  it("adds the pages of the site with the call's rules, and follows none of their links to pages", async () => {
    const { world, html } = linkedWorld();
    const long = (what: string) => `${what} `.repeat(40);
    const RULES = "https://northwind.example/open-tools/eligibility";
    const TERMS = "https://northwind.example/open-tools/terms.pdf";
    html(
      PAGE_URL,
      pageHtml(`<p>${long("The call.")}</p>
        <a href="/open-tools/eligibility">Who can apply</a>
        <a href="/open-tools/faq">FAQ</a>
        <a href="/open-tools/apply">Apply</a>
        <a href="/open-tools/criteria">Criteria</a>
        <a href="/open-tools/rules">Rules</a>`),
    );
    html(
      RULES,
      pageHtml(`<p>${long("Only small teams.")}</p>
        <a href="/open-tools/more-rules">More rules</a>
        <a href="/open-tools/terms.pdf">Terms</a>`),
    );
    // Almost no text, gone, another site, and the call's page again: none is worth a file.
    html("https://northwind.example/open-tools/apply", pageHtml("Form"));
    world.web.set(
      "https://northwind.example/open-tools/faq",
      () => new Response("Gone", { status: 404 }),
    );
    world.web.set(
      "https://northwind.example/open-tools/criteria",
      () =>
        new Response(null, {
          status: 302,
          headers: { location: `https://${OTHER_HOST}/criteria` },
        }),
    );
    html(`https://${OTHER_HOST}/criteria`, pageHtml(long("Elsewhere.")));
    html(
      "https://northwind.example/open-tools/rules",
      pageHtml(`<p>${long("The call.")}</p>
        <a href="/open-tools/eligibility">Who can apply</a>
        <a href="/open-tools/faq">FAQ</a>
        <a href="/open-tools/apply">Apply</a>
        <a href="/open-tools/criteria">Criteria</a>
        <a href="/open-tools/rules">Rules</a>`),
    );
    world.pdf(TERMS, "The fund pays 60%.");
    const { processor } = await createProcessor({
      ...world,
      ports: { ...world.ports, readFileText },
    });
    const call = callAddedByLink(world);
    const id = call.header.id;

    await processor.onOperations(delivery(call));
    expect(filesOf(world, id).map((file) => [file.name, file.url])).toEqual([
      [PAGE_URL, PAGE_URL],
      ["Who can apply", RULES],
    ]);
    // It was added before the page was reported, so the reading waits for it.
    expect(world.sent.map((each) => each.action.type)).toEqual([
      "ADD_CALL_FILE",
      "SET_FILE_COPY",
    ]);

    await deliverFrom(processor, world, id, 2);
    expect(filesOf(world, id).map((file) => file.url)).toEqual([
      PAGE_URL,
      RULES,
      TERMS,
    ]);
    expect(filesOf(world, id)[1]).toMatchObject({ problem: null });
    expect(processor.lastFailure).toBeNull();
  });

  it("adds no document twice when the page is fetched again, and takes up a new one", async () => {
    const { world, html } = linkedWorld();
    const { processor } = await createProcessor(world);
    const call = callAddedByLink(world);
    const id = call.header.id;
    await processor.onOperations(delivery(call));
    await deliverFrom(processor, world, id, 2);
    const before = filesOf(world, id).length;

    // The funder adds an annex to the page, and a person asks for the files again.
    const ANNEX = `${PAGE_URL}files/annex.zip`;
    html(PAGE_URL, pageHtml(`${MAIN}<a href="files/annex.zip">Annex</a>`));
    world.pdf(ANNEX, "Annex");
    const asked = GrantCall.reducer(
      world.calls.get(id) as typeof call,
      GrantCall.actions.requestFetch({ at: "2027-03-02T06:00:00.000Z" }),
    );
    world.calls.set(id, asked);
    const request = delivery(asked).slice(-1);
    await processor.onOperations(request);
    await deliverFrom(processor, world, id, request[0].operation.index + 1);

    const files = filesOf(world, id);
    expect(files).toHaveLength(before + 1);
    expect(files.filter((file) => file.url === ANNEX)).toHaveLength(1);
    expect(files.at(-1)?.copy).not.toBeNull();
  });

  it("adds no document again whose link changes only in its query or fragment", async () => {
    const { world, html } = linkedWorld();
    const signedForm = (version: number) =>
      pageHtml(
        `<a href="files/form-1.docx?v=${version}&sig=s${version}#top">Form</a>`,
      );
    html(PAGE_URL, signedForm(1));
    const { processor } = await createProcessor(world);
    const call = callAddedByLink(world);
    const id = call.header.id;
    await processor.onOperations(delivery(call));
    expect(filesOf(world, id)).toHaveLength(2);

    for (const [version, at] of [
      [2, "2027-03-02T06:00:00.000Z"],
      [3, "2027-03-03T06:00:00.000Z"],
    ] as const) {
      html(PAGE_URL, signedForm(version));
      const asked = GrantCall.reducer(
        world.calls.get(id) as typeof call,
        GrantCall.actions.requestFetch({ at }),
      );
      world.calls.set(id, asked);
      await processor.onOperations(delivery(asked).slice(-1));
    }

    expect(filesOf(world, id).map((file) => file.name)).toEqual([
      PAGE_URL,
      "form-1.docx",
    ]);
  });

  it("adds at most fifteen documents to a call, however often its page changes", async () => {
    const { world, html } = linkedWorld();
    const annexes = (from: number) =>
      pageHtml(
        Array.from(
          { length: 15 },
          (_, n) => `<a href="files/annex-${from + n}.pdf">Annex</a>`,
        ).join(""),
      );
    html(PAGE_URL, annexes(1));
    const { processor } = await createProcessor(world);
    const call = callAddedByLink(world);
    const id = call.header.id;
    await processor.onOperations(delivery(call));
    expect(filesOf(world, id)).toHaveLength(16);

    html(PAGE_URL, annexes(16));
    const asked = GrantCall.reducer(
      world.calls.get(id) as typeof call,
      GrantCall.actions.requestFetch({ at: "2027-03-02T06:00:00.000Z" }),
    );
    world.calls.set(id, asked);
    vi.spyOn(console, "error").mockImplementation(() => {});
    await processor.onOperations(delivery(asked).slice(-1));

    expect(filesOf(world, id)).toHaveLength(16);
  });

  it("follows no links from a document, even one that turns out to be a page", async () => {
    const { world, html } = linkedWorld();
    html(
      DECISION,
      pageHtml(`<a href="https://${OTHER_HOST}/more.pdf">More</a>`),
    );
    const { processor } = await createProcessor(world);
    const call = callAddedByLink(world);
    await processor.onOperations(delivery(call));
    await deliverFrom(processor, world, call.header.id, 2);

    expect(filesOf(world, call.header.id)).toHaveLength(4);
    expect(world.fetched).not.toContain(`https://${OTHER_HOST}/more.pdf`);
  });

  it("adds nothing while it only builds the pages again", async () => {
    const { world } = linkedWorld();
    const call = callAddedByLink(world);

    await fetchCallFile(
      { ...world.ports, savePages: () => Promise.resolve() },
      {
        callId: call.header.id,
        file: { id: "file-page", name: PAGE_URL, url: PAGE_URL },
        askedAt: NOW,
        report: false,
      },
    );

    expect(world.sent).toEqual([]);
  });
});
