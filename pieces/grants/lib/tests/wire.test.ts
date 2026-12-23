import type { Action } from "document-model";
import { afterEach, describe, expect, it, vi } from "vitest";
import { documentsPort, writerPort } from "../adapters/reactor.js";
import { outside, portsFor, type StepContext } from "../wire.js";
import { CONNECTION, net } from "./net.js";

type Stored = {
  header: {
    id: string;
    documentType: string;
    name: string;
    slug: string;
    meta?: { preferredEditor?: string };
  };
  state: object;
};

const stored = (id: string, documentType: string, global?: object): Stored => ({
  header: { id, documentType, name: `Name of ${id}`, slug: `slug-${id}` },
  state:
    global === undefined
      ? { auth: {}, document: {} }
      : { auth: {}, document: {}, global },
});

const DRIVE = stored("drive-1", "powerhouse/document-drive", { nodes: [] });
/** A drive made for the app: its header names the app's editor. */
const BARE_DRIVE = stored("drive-2", "powerhouse/document-drive", {
  nodes: [],
});
const GRANTS_DRIVE: Stored = {
  ...BARE_DRIVE,
  header: {
    ...BARE_DRIVE.header,
    meta: { preferredEditor: "grant-management" },
  },
};
const COMPANY = stored("company-1", "grant-management/company", { facts: [] });
const HEADERLESS = stored("odd", "grant-management/company");

/** A reactor client that answers from a few stored documents, two to a page. */
function reactor(outcomes: object[] = []) {
  const calls: unknown[][] = [];
  const paged = (all: Stored[]) => {
    const page = (
      from: number,
    ): { results: Stored[]; next?: () => Promise<unknown> } => ({
      results: all.slice(from, from + 2),
      ...(from + 2 < all.length
        ? { next: () => Promise.resolve(page(from + 2)) }
        : {}),
    });
    return Promise.resolve(page(0));
  };
  const handle = (documentId: string) =>
    Promise.resolve({
      documentId,
      readable: Promise.resolve({
        job: {
          result: outcomes.length > 0 ? { actions: outcomes } : undefined,
        },
      }),
    });
  const client = {
    find: (search: { type?: string; parentId?: string; ids?: string[] }) => {
      calls.push(["find", search]);
      const all = [
        DRIVE,
        GRANTS_DRIVE,
        COMPANY,
        HEADERLESS,
        stored("company-2", "grant-management/company", {}),
        stored("company-3", "grant-management/company", {}),
      ];
      return paged(
        all.filter(
          (each) =>
            (search.ids === undefined || search.ids.includes(each.header.id)) &&
            (search.type === undefined ||
              search.type === each.header.documentType),
        ),
      );
    },
    getIncomingRelationships: (id: string, kind: string) => {
      calls.push(["parents", id, kind]);
      return paged(
        id === "company-1" ? [stored("folder", "some/folder"), DRIVE] : [],
      );
    },
    query: () =>
      Promise.resolve({
        data: { grantsPage: { text: "A page" }, grantsNow: { items: [] } },
      }),
    newDocument: (type: string, options: object) => {
      calls.push(["newDocument", type, options]);
      return Promise.resolve(stored("new-1", type));
    },
    write: {
      execute: (id: string, branch: string, actions: Action[]) => {
        calls.push([
          "execute",
          id,
          branch,
          actions.map((action) => action.type),
        ]);
        return handle(id);
      },
      deleteDocument: (id: string) => {
        calls.push(["delete", id]);
        return handle(id);
      },
      drives: {
        addFile: (driveId: string, document: Stored) => {
          calls.push(["addFile", driveId, document.header.id]);
          return handle(document.header.id);
        },
      },
    },
  };
  return { client: client as unknown as StepContext["reactor"], calls };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const action = (id: string, type: string) =>
  ({ id, type, input: {}, scope: "global", timestampUtcMs: "0" }) as Action;

describe("the documents port on a reactor client", () => {
  it("reads a document's id, type, name and global state, or null", async () => {
    const { client } = reactor();
    const port = documentsPort(client);
    expect(await port.get("company-1")).toEqual({
      id: "company-1",
      type: "grant-management/company",
      name: "Name of company-1",
      state: { facts: [] },
    });
    expect(await port.get("nothing")).toBeNull();
    expect((await port.get("odd"))?.state).toBeUndefined();
  });

  it("finds every page of a type, in a drive or in all", async () => {
    const { client, calls } = reactor();
    const port = documentsPort(client);
    const everywhere = await port.find({ type: "grant-management/company" });
    expect(everywhere.map((each) => each.id)).toEqual([
      "company-1",
      "odd",
      "company-2",
      "company-3",
    ]);
    await port.find({ type: "grant-management/company", driveId: "drive-1" });
    expect(calls).toEqual([
      ["find", { type: "grant-management/company" }],
      ["find", { type: "grant-management/company", parentId: "drive-1" }],
    ]);
  });

  it("lists drives with their preferred editor, and finds the drive of a document", async () => {
    const port = documentsPort(reactor().client);
    expect(await port.drives()).toEqual([
      {
        id: "drive-1",
        slug: "slug-drive-1",
        name: "Name of drive-1",
        preferredEditor: null,
      },
      {
        id: "drive-2",
        slug: "slug-drive-2",
        name: "Name of drive-2",
        preferredEditor: "grant-management",
      },
    ]);
    expect(await port.driveOf("company-1")).toBe("drive-1");
    expect(await port.driveOf("loose")).toBeNull();
  });
});

describe("the writer port on a reactor client", () => {
  it("runs actions on the main branch and reports none refused", async () => {
    const { client, calls } = reactor();
    expect(
      await writerPort(client).execute("company-1", [action("a1", "SET_FACT")]),
    ).toEqual([]);
    expect(calls).toEqual([["execute", "company-1", "main", ["SET_FACT"]]]);
  });

  it("reports each action the document refused or the server denied", async () => {
    const { client } = reactor([
      { actionId: "a1", kind: "applied" },
      { actionId: "a2", kind: "reducer-error", message: "No such fact." },
      { actionId: "a3", kind: "denied", reason: "Not a decider." },
      { actionId: "a9", kind: "denied", reason: "Unknown action." },
    ]);
    const refused = await writerPort(client).execute("company-1", [
      action("a1", "SET_FACT"),
      action("a2", "CONFIRM_FACT"),
      action("a3", "FINISH_FACTS"),
    ]);
    expect(refused).toEqual([
      { type: "CONFIRM_FACT", message: "No such fact." },
      { type: "FINISH_FACTS", message: "Not a decider." },
      { type: "UNKNOWN", message: "Unknown action." },
    ]);
  });

  it("creates a named document in a drive, and deletes one", async () => {
    const { client, calls } = reactor();
    const port = writerPort(client);
    expect(
      await port.create("grant-management/call", "drive-1", "Round 3"),
    ).toBe("new-1");
    await port.remove("evidence-1");
    expect(calls).toEqual([
      ["newDocument", "grant-management/call", { name: "Round 3" }],
      ["addFile", "drive-1", "new-1"],
      ["delete", "evidence-1"],
    ]);
  });
});

describe("the ports of a step", () => {
  const context = (over: object = {}): StepContext => ({
    reactor: reactor().client,
    auth: { props: { ...CONNECTION, ...over } },
  });

  it("builds every port from the step's reactor client and the connection", async () => {
    const { fetch, sent } = net({
      body: JSON.stringify({
        choices: [{ message: { content: "{}" } }],
        usage: { prompt_tokens: 1, completion_tokens: 1 },
      }),
    });
    const ports = portsFor(context(), {
      fetch,
      lookup: () => Promise.resolve(["93.184.216.34"]),
    });
    expect(Object.keys(ports).toSorted()).toEqual([
      "clock",
      "documents",
      "erasure",
      "ids",
      "mail",
      "model",
      "outbox",
      "pages",
      "refresh",
      "undos",
      "vault",
      "vaultIntake",
      "web",
      "writer",
    ]);
    expect(await ports.documents.driveOf("company-1")).toBe("drive-1");
    expect(await ports.pages.read("call", "guide", 1)).toEqual(["A page"]);
    expect(await ports.vault.search("vault", "words", 3)).toEqual([]);
    expect(ports.model.name("MAIN")).toBe("main-model-1");
    await ports.model.complete({ which: "MAIN", system: "s", user: "u" });
    expect(sent[0].url).toBe(CONNECTION.modelEndpoint);
    expect(ports.clock.now()).toMatch(
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    );
    expect(ports.ids.next()).not.toBe(ports.ids.next());
    expect(await ports.writer.execute("company-1", [])).toEqual([]);
    // Without an intake address and key, nothing goes to the vault.
    expect(
      await ports.vaultIntake.add({
        driveId: "vault",
        title: "t",
        content: "c",
        description: "d",
        author: null,
        publishedAt: "2027-03-01T06:00:00.000Z",
      }),
    ).toMatchObject({ ok: false, why: "NOT_SET_UP" });
  });

  it("sends a write-back to the intake the connection names", async () => {
    const { fetch, sent } = net(
      { status: 200, body: JSON.stringify({ id: "folder-1" }) },
      {
        status: 201,
        body: JSON.stringify({ id: "source-1", readBack: "confirmed" }),
      },
    );
    const step = context({
      vaultIntakeUrl: "https://switchboard.northwind.example",
      vaultIntakeKey: "intake-key",
    });
    const ports = portsFor(step, {
      fetch,
      lookup: () => Promise.resolve(["93.184.216.34"]),
    });
    expect(
      await ports.vaultIntake.add({
        driveId: "vault",
        title: "t",
        content: "c",
        description: "d",
        author: null,
        publishedAt: "2027-03-01T06:00:00.000Z",
      }),
    ).toEqual({ ok: true, sourceId: "source-1", confirmed: true });
    expect(sent.map((each) => each.url)).toEqual([
      "https://switchboard.northwind.example/api/@powerhousedao/knowledge-note/sources/folders",
      "https://switchboard.northwind.example/api/@powerhousedao/knowledge-note/sources",
    ]);
    expect(sent[1].headers.Authorization).toBe("Bearer intake-key");
  });

  it("sends a write-back to its own Switchboard when the connection names no address", async () => {
    const source = {
      driveId: "vault",
      title: "t",
      content: "c",
      description: "d",
      author: null,
      publishedAt: "2027-03-01T06:00:00.000Z",
    };
    const giveBack = async (server: StepContext["server"]) => {
      const { fetch, sent } = net(
        { status: 200, body: JSON.stringify({ id: "folder-1" }) },
        {
          status: 201,
          body: JSON.stringify({ id: "source-1", readBack: "confirmed" }),
        },
      );
      const step = { ...context({ vaultIntakeKey: "intake-key" }), server };
      const answer = await portsFor(step, {
        fetch,
        lookup: () => Promise.resolve(["93.184.216.34"]),
      }).vaultIntake.add(source);
      return { answer, sent: sent.map((each) => new URL(each.url).origin) };
    };
    const own = { publicUrl: "https://switchboard.renamed.example" };
    expect(await giveBack(own)).toEqual({
      answer: { ok: true, sourceId: "source-1", confirmed: true },
      sent: [own.publicUrl, own.publicUrl],
    });
    // A server that doesn't know its address: nothing is sent anywhere.
    for (const server of [
      undefined,
      {},
      { publicUrl: "http://reactor.invalid" },
    ]) {
      expect(await giveBack(server)).toMatchObject({
        answer: { ok: false, why: "NOT_SET_UP" },
        sent: [],
      });
    }
  });

  it("reads a web page with the kit's own HTML reader, in the page's charset", async () => {
    const html =
      '<html><head><meta charset="iso-8859-1"></head><body><p>Förderung</p><a href="/calls/round-3">Round 3</a></body></html>';
    const bytes = Uint8Array.from(html, (letter) => letter.charCodeAt(0));
    const { fetch } = net({
      body: bytes,
      headers: { "content-type": "text/html" },
    });
    const ports = portsFor(context(), {
      fetch,
      lookup: () => Promise.resolve(["93.184.216.34"]),
    });
    const page = await ports.web.page("https://northwind.example/calls");
    expect(page.text).toContain("Förderung");
    expect(page.links).toEqual([
      { href: "https://northwind.example/calls/round-3", text: "Round 3" },
    ]);
  });

  it("refuses a private address with the processor's own check", async () => {
    const ports = portsFor(context(), {
      fetch: net().fetch,
      lookup: () => Promise.resolve(["192.168.1.10"]),
    });
    await expect(ports.web.page("https://router.example/")).rejects.toThrow(
      "private network",
    );
  });

  it("keeps each mail for the workflow's mail step, with the sender and the app's address", async () => {
    const ports = portsFor(
      context({
        mailFrom: " grants@northwind.example ",
        appUrl: "https://grants.northwind.example",
      }),
      { fetch: net().fetch, lookup: () => Promise.resolve([]) },
    );
    expect(ports.outbox).toEqual([]);
    await ports.mail.send({
      to: ["alice@northwind.example"],
      subject: "One thing needs you",
      text: "- A source that failed",
    });
    expect(ports.outbox).toEqual([
      {
        from: "grants@northwind.example",
        to: ["alice@northwind.example"],
        subject: "One thing needs you",
        body: "- A source that failed\n\nOpen Grant Management: https://grants.northwind.example",
      },
    ]);
  });

  it("refuses to prepare a mail when the connection names no sender", async () => {
    const ports = portsFor(context());
    await expect(
      ports.mail.send({ to: [], subject: "", text: "" }),
    ).rejects.toThrow("the connection names no sender");
    expect(ports.outbox).toEqual([]);
  });

  it("asks the server named in the connection to erase, with the admin's key", async () => {
    const { fetch, sent } = net({
      body: JSON.stringify({
        data: { requestErasure: { requestId: "r1", status: "PENDING" } },
      }),
    });
    const ports = portsFor(
      context({
        erasureUrl: "https://switchboard.northwind.example/graphql",
        erasureKey: "admin-key",
      }),
      { fetch, lookup: () => Promise.resolve([]) },
    );
    await ports.erasure.request("evidence-1");
    expect(sent[0]).toMatchObject({
      url: "https://switchboard.northwind.example/graphql",
      method: "POST",
      headers: { Authorization: "Bearer admin-key" },
    });
    await expect(portsFor(context()).erasure.request("e")).rejects.toThrow(
      "The connection has no erasure address and key",
    );
  });

  it("reads what was taken back from the step's own reactor client", async () => {
    expect(await portsFor(context()).undos.on("drive-1")).toEqual([]);
  });

  it("refreshes an application in the same step, and never through an operation", async () => {
    const { client, calls } = reactor();
    const ports = portsFor({ reactor: client, auth: { props: CONNECTION } });
    // No such application: the job reads, finds nothing and writes nothing.
    await expect(
      ports.refresh.application("application-1"),
    ).resolves.toBeUndefined();
    expect(calls).toEqual([["find", { ids: ["application-1"] }]]);
  });

  it("looks up an address without the network when it is given as numbers", async () => {
    expect(await outside.lookup("127.0.0.1")).toEqual(["127.0.0.1"]);
  });

  it("uses the process's own fetch", async () => {
    const real = vi.fn().mockResolvedValue({ status: 204 });
    vi.stubGlobal("fetch", real);
    expect(
      await outside.fetch("https://northwind.example/", { method: "GET" }),
    ).toEqual({ status: 204 });
    expect(real).toHaveBeenCalledWith("https://northwind.example/", {
      method: "GET",
    });
  });
});
