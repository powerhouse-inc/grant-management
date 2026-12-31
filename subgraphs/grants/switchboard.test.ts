import { readFileSync } from "node:fs";
import {
  PIECES,
  PLAN_VARIABLE,
  planFingerprint,
  WORKFLOWS,
} from "../../pieces/grants/lib/workflows.js";
import { ForbiddenError } from "@powerhousedao/reactor-api";
import type { IRelationalDb } from "@powerhousedao/shared/processors";
import {
  createTestRelationalDb,
  testOperation,
} from "@powerhousedao/shared/processors/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GRANTS_EDITOR_ID } from "../../editors/grant-management/kit/drive/grants-drive.js";
import { GrantsFiles } from "../../processors/grants-files/processor.js";
import type { DB as FilesDB } from "../../processors/grants-files/schema.js";
import { GrantsIndex } from "../../processors/grants-index/processor.js";
import type { DB as IndexDB } from "../../processors/grants-index/schema.js";
import { GrantsSubgraph } from "./index.js";
import {
  grantsCall,
  grantsCalls,
  grantsLessons,
  grantsNow,
  grantsPage,
  grantsSources,
} from "./resolvers.js";
import { ownVersion, switchboardHost } from "./switchboard.js";

const NOW = "2027-03-10T09:00:00.000Z";
const DRIVE_TYPE = "powerhouse/document-drive";
const NORTHWIND = "drive-northwind";
const HARBOUR = "drive-harbour";
const PLAIN = "drive-plain";

let db: IRelationalDb | undefined;

afterEach(async () => {
  vi.restoreAllMocks();
  await db?.destroy();
  db = undefined;
});

type Meta = { preferredEditor?: string };

const document = (
  id: string,
  documentType: string,
  global: unknown,
  meta?: Meta,
) => ({
  header: { id, documentType, meta },
  state: { global },
});

/** A drive made for the app, or with another editor. Its slug is never "grant-management". */
const drive = (
  id: string,
  files: [string, string][],
  preferredEditor = GRANTS_EDITOR_ID,
) =>
  document(
    id,
    DRIVE_TYPE,
    {
      nodes: [
        { id: `folder-${id}`, kind: "folder", name: "Evidence" },
        ...files.map(([fileId, documentType]) => ({
          id: fileId,
          kind: "file",
          documentType,
        })),
      ],
    },
    { preferredEditor },
  );

/** The files of one team: a call, a company, a source, an application, evidence and settings. */
const team = (n: number): [string, string][] => [
  [`call-${n}`, "grant-management/call"],
  [`company-${n}`, "grant-management/company"],
  [`source-${n}`, "grant-management/source"],
  [`application-${n}`, "grant-management/application"],
  [`evidence-${n}`, "grant-management/evidence"],
  [`settings-${n}`, "grant-management/settings"],
];

/**
 * A Switchboard in memory with two grants drives, Northwind and Harbour, and
 * a drive of another app. Like the real host, every processor receives the
 * documents of every drive.
 */
async function createSwitchboard() {
  db = createTestRelationalDb();
  const relationalDb = db;
  const grantsDrives = [NORTHWIND, HARBOUR];

  // One processor per namespace, whether the namespace is per drive or shared.
  const indexes = new Map<string, GrantsIndex>();
  const files = new Map<string, GrantsFiles>();
  for (const driveId of grantsDrives) {
    const indexName = GrantsIndex.getNamespace(driveId);
    if (!indexes.has(indexName)) {
      const store = await relationalDb.createNamespace<IndexDB>(indexName);
      const index = new GrantsIndex("GrantsIndex", {}, store, driveId);
      await index.initAndUpgrade();
      indexes.set(indexName, index);
    }
    const filesName = GrantsFiles.getNamespace(driveId);
    if (!files.has(filesName)) {
      const store = await relationalDb.createNamespace<FilesDB>(filesName);
      const each = new GrantsFiles("GrantsFiles", {}, store, driveId);
      each.ports = { now: () => NOW } as never;
      await each.initAndUpgrade();
      files.set(filesName, each);
    }
  }
  const filesOf = (driveId: string) =>
    files.get(GrantsFiles.getNamespace(driveId)) as GrantsFiles;

  const stored = new Map<string, ReturnType<typeof document>>();
  const denied = new Set<string>();
  /** Who asks: an admin of the server, or somebody with these grants. */
  const caller = { address: "0xben", admin: true };
  const grants = new Set<string>();
  /** The documents anybody may read. */
  const open = new Set<string>();
  const slugs = new Map([
    ["northwind", NORTHWIND],
    ["harbour", HARBOUR],
    ["plain", PLAIN],
  ]);
  const deleted = new Set<string>();
  const relationships = new Map<
    string,
    Array<{ targetId?: string; metadata?: Record<string, unknown> }>
  >();
  const nodesOf = (each: ReturnType<typeof document>) =>
    (each.state.global as { nodes: { id: string }[] }).nodes;

  /** The drives that hold a document, one drive per page, as a paged read gives them. */
  const parentsPage = (id: string, from: number) => {
    const parents = [...stored.values()].filter(
      (each) =>
        each.header.documentType === DRIVE_TYPE &&
        nodesOf(each).some((node) => node.id === id),
    );
    const results = parents.slice(from, from + 1);
    const next =
      from + 1 < parents.length
        ? () => Promise.resolve(parentsPage(id, from + 1))
        : undefined;
    return { results, next };
  };

  const read = {
    get: vi.fn((id: string) => {
      const found = stored.get(id);
      return found === undefined || deleted.has(id)
        ? Promise.reject(new Error(`Document ${id} not found`))
        : Promise.resolve(found);
    }),
    getMany: vi.fn((ids: string[]) =>
      ids.some((id) => deleted.has(id) || !stored.has(id))
        ? Promise.reject(new Error("A document was not found"))
        : Promise.resolve(ids.map((id) => stored.get(id))),
    ),
    getIncomingRelationships: vi.fn((id: string, _type: string) =>
      Promise.resolve(parentsPage(id, 0)),
    ),
    getOutgoingRelationshipEdges: vi.fn((id: string, _type?: string) =>
      Promise.resolve({ results: relationships.get(id) ?? [] }),
    ),
  };
  /** As the server does it: a grant on a drive holds for what is really in it. */
  const mayRead = (id: string) =>
    Promise.resolve(
      caller.admin ||
        open.has(id) ||
        grants.has(id) ||
        [...relationships].some(
          ([parent, edges]) =>
            grants.has(parent) && edges.some(({ targetId }) => targetId === id),
        ),
    );
  const subgraph = {
    relationalDb,
    assertCanRead: vi.fn((identifier: string) =>
      denied.has(slugs.get(identifier) ?? identifier)
        ? Promise.reject(new ForbiddenError("to read the document"))
        : Promise.resolve({ fetchIdentifier: identifier }),
    ),
    resolveCanonicalDocumentId: vi.fn((identifier: string) => {
      const id = slugs.get(identifier) ?? identifier;
      return stored.has(id)
        ? Promise.resolve(id)
        : Promise.reject(new ForbiddenError("to read the document"));
    }),
    // On Powerhouse 6.3 its list never starts, so it serves only admins.
    indexAccess: vi.fn(() =>
      Promise.resolve({ kind: caller.admin ? "all" : "none" }),
    ),
    authorizationService: { isSupremeAdmin: () => caller.admin },
    documentPermissionService: {
      getUserPermission: vi.fn((id: string) =>
        Promise.resolve(grants.has(id) ? "WRITE" : null),
      ),
    },
    canReadDocument: vi.fn(mayRead),
    readableByHost: vi.fn(async (items: { id: string }[]) => {
      const may = await Promise.all(items.map(({ id }) => mayRead(id)));
      return items.filter((_, at) => may[at]);
    }),
    filterReadableDocumentIds: vi.fn((ids: string[]) =>
      Promise.resolve(ids.filter((id) => !denied.has(id))),
    ),
  };
  const request = { clients: { read }, user: { address: caller.address } };

  stored.set(NORTHWIND, drive(NORTHWIND, team(1)));
  stored.set(HARBOUR, drive(HARBOUR, team(2)));
  stored.set(
    PLAIN,
    drive(
      PLAIN,
      [
        ["call-9", "grant-management/call"],
        ["evidence-9", "grant-management/evidence"],
      ],
      "power-bd",
    ),
  );
  for (const n of [1, 2]) {
    stored.set(
      `application-${n}`,
      document(`application-${n}`, "grant-management/application", {
        callId: `call-${n}`,
        companyId: `company-${n}`,
        stage: "CONSIDERING",
        decideBy: "2027-03-01T00:00:00.000Z",
      }),
    );
    stored.set(
      `evidence-${n}`,
      document(`evidence-${n}`, "grant-management/evidence", {
        kind: "ACCOUNTS",
        confidential: false,
        personal: false,
      }),
    );
  }
  const callState = (title: string) => ({
    title,
    status: "OPEN",
    rolling: false,
    dates: [],
    conditions: [
      {
        id: "condition-size",
        number: "2.1",
        appliesTo: "EVERYONE",
        gone: false,
        test: { fact: "SIZE", op: "AT_MOST", values: ["SMALL"] },
      },
    ],
    reading: "READ",
    version: 1,
  });
  for (const n of [1, 2, 9]) {
    stored.set(
      `call-${n}`,
      document(`call-${n}`, "grant-management/call", callState(`Call ${n}`)),
    );
  }
  stored.set(
    "evidence-9",
    document("evidence-9", "grant-management/evidence", {
      kind: "ACCOUNTS",
      confidential: false,
      personal: false,
    }),
  );
  // Northwind keeps its accounts from models. Harbour doesn't.
  stored.set(
    "settings-1",
    document("settings-1", "grant-management/settings", {
      approvedTopics: [],
      keptFromModels: [{ documentId: "evidence-1" }],
      monthlyLimitEur: 100,
      spending: [],
    }),
  );
  stored.set(
    "settings-2",
    document("settings-2", "grant-management/settings", {
      approvedTopics: [],
      keptFromModels: [],
      monthlyLimitEur: 100,
      spending: [],
    }),
  );

  const state = (global: unknown) => JSON.stringify({ global });
  const operation = (
    documentId: string,
    documentType: string,
    global: unknown,
    type = "SOME_OPERATION",
  ) => {
    const entry = testOperation({
      documentId,
      documentType,
      type,
      index: 7,
      timestampUtcMs: "2027-03-09T10:00:00.000Z",
    });
    return {
      ...entry,
      context: { ...entry.context, resultingState: state(global) },
    };
  };
  const operations = [
    operation(
      "call-1",
      "grant-management/call",
      callState("Open Tools Round 3"),
    ),
    operation(
      "call-2",
      "grant-management/call",
      callState("Small Makers Fund"),
    ),
    operation("call-9", "grant-management/call", callState("Elsewhere Fund")),
    ...[1, 2].map((n) =>
      operation(`company-${n}`, "grant-management/company", {
        facts: [{ id: "fact-1", key: "SIZE", value: "LARGE" }],
        awards: [],
      }),
    ),
    operation("source-1", "grant-management/source", {
      title: "Northwind open calls",
      gives: "CALLS",
      active: true,
      problem: "EMPTY",
    }),
    operation("source-2", "grant-management/source", {
      title: "Harbour Trust news",
      gives: "CALLS",
      active: true,
      problem: "EMPTY",
    }),
    ...[1, 2].map((n) =>
      operation(
        `application-${n}`,
        "grant-management/application",
        {
          callId: `call-${n}`,
          companyId: `company-${n}`,
          stage: "CONSIDERING",
        },
        "RETRACT",
      ),
    ),
  ];
  for (const index of indexes.values()) {
    await index.onOperations(operations);
    expect(index.lastFailure).toBeNull();
  }
  const pages = (documentId: string, text: string) => ({
    documentId,
    fileId: "file",
    ref: "attachment://v1:bb",
    kind: "PDF" as const,
    pages: [text],
    problem: null,
    askedAt: NOW,
  });
  await filesOf(NORTHWIND).savePages(pages("evidence-1", "Turnover 2026"));
  await filesOf(HARBOUR).savePages(
    pages("evidence-2", "Harbour turnover 2026"),
  );
  // A row for a document of another app's drive, which no query may serve.
  await filesOf(NORTHWIND).savePages(pages("evidence-9", "Not ours"));

  const host = () =>
    switchboardHost(subgraph as never, request as never, () => NOW);
  return {
    host,
    subgraph,
    read,
    stored,
    denied,
    caller,
    grants,
    open,
    deleted,
    relationships,
  };
}

const ids = (rows: { document_id: string }[]) =>
  rows.map((row) => row.document_id);

describe("switchboardHost", () => {
  it("answers a slug with the document's id, after the server's own check", async () => {
    const { host, subgraph, denied } = await createSwitchboard();

    expect(await host().assertCanRead("northwind")).toBe(NORTHWIND);
    expect(subgraph.assertCanRead).toHaveBeenCalledWith(
      "northwind",
      expect.anything(),
    );

    denied.add(NORTHWIND);
    await expect(host().assertCanRead("northwind")).rejects.toThrow(
      /Forbidden/,
    );
  });

  it("lists a grants drive's documents, and reads only the ones the caller may read", async () => {
    const { host, denied, deleted, read } = await createSwitchboard();

    expect(await host().driveFiles(NORTHWIND)).toEqual(
      team(1).map(([id, documentType]) => ({ id, documentType })),
    );
    // A drive of another app lists nothing.
    expect(await host().driveFiles(PLAIN)).toEqual([]);

    denied.add("evidence-1");
    const found = await host().documents(["application-1", "evidence-1"]);
    expect(found).toHaveLength(1);
    expect(found).toMatchObject([
      {
        id: "application-1",
        documentType: "grant-management/application",
        state: { callId: "call-1" },
      },
    ]);
    expect(await host().documents([])).toEqual([]);
    expect(await host().documents(["evidence-1"])).toEqual([]);

    // A drive keeps the entry of a deleted document. The rest is still read.
    deleted.add("settings-1");
    read.get.mockClear();
    expect(
      (await host().documents(["settings-1", "application-1"])).map(
        (each) => each.id,
      ),
    ).toEqual(["application-1"]);
    expect(read.get).toHaveBeenCalledTimes(2);
  });

  it("reads the index of the drive it is asked about, narrowed to its files and the caller's filter", async () => {
    const { host, caller, subgraph, read } = await createSwitchboard();
    const query = vi.spyOn(GrantsIndex, "query");

    const open = host();
    expect(ids(await open.callRows(NORTHWIND))).toEqual(["call-1"]);
    expect(await open.callRows(NORTHWIND, ["call-2"])).toEqual([]);
    expect(await open.callRows(NORTHWIND, [])).toEqual([]);
    expect(ids(await open.ruledOutRows(NORTHWIND, ["company-1"]))).toEqual([
      "call-1",
    ]);
    expect(
      await open.ruledOutRows(NORTHWIND, ["company-1"], "call-1"),
    ).toHaveLength(1);
    expect(await open.ruledOutRows(NORTHWIND, ["company-2"])).toEqual([]);
    expect(await open.ruledOutRows(NORTHWIND, [])).toEqual([]);
    expect(ids(await open.sourceRows(NORTHWIND))).toEqual(["source-1"]);
    // One lookup of the drive serves the whole request.
    expect(read.get).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith(NORTHWIND, subgraph.relationalDb);

    caller.admin = false;
    const closed = host();
    expect(await closed.callRows(NORTHWIND)).toEqual([]);
    expect(await closed.ruledOutRows(NORTHWIND, ["company-1"])).toEqual([]);
    expect(await closed.sourceRows(NORTHWIND)).toEqual([]);
  });

  it("keeps two grants drives apart: calls, reasons, sources and undos", async () => {
    const { host } = await createSwitchboard();
    const each = host();

    expect(ids(await each.callRows(HARBOUR))).toEqual(["call-2"]);
    expect(await each.callRows(HARBOUR, ["call-1"])).toEqual([]);
    expect(ids(await each.ruledOutRows(HARBOUR, ["company-2"]))).toEqual([
      "call-2",
    ]);
    expect(await each.ruledOutRows(HARBOUR, ["company-1"])).toEqual([]);
    expect(ids(await each.sourceRows(HARBOUR))).toEqual(["source-2"]);
    expect(ids(await each.undoRows(HARBOUR, ["application-2"]))).toEqual([
      "application-2",
    ]);
    expect(await each.undoRows(HARBOUR, ["application-1"])).toEqual([]);
    expect(await each.undoRows(NORTHWIND, ["application-2"])).toEqual([]);
  });

  it("serves nothing of a drive that isn't a grants drive", async () => {
    const { host } = await createSwitchboard();
    const each = host();

    expect(await each.callRows(PLAIN)).toEqual([]);
    expect(await each.callRows(PLAIN, ["call-9"])).toEqual([]);
    expect(await each.sourceRows(PLAIN)).toEqual([]);
    expect(await each.ruledOutRows(PLAIN, ["company-1"])).toEqual([]);
    expect(await each.undoRows(PLAIN, ["call-9"])).toEqual([]);
  });

  it("serves somebody with a grant on the drive all that is in it, after one check", async () => {
    const { host, caller, grants, relationships, subgraph } =
      await createSwitchboard();
    caller.admin = false;
    grants.add(NORTHWIND);
    relationships.set(
      NORTHWIND,
      team(1).map(([targetId]) => ({ targetId })),
    );

    const ben = host();
    expect(ids(await ben.callRows(NORTHWIND))).toEqual(["call-1"]);
    expect(ids(await ben.sourceRows(NORTHWIND))).toEqual(["source-1"]);
    expect(ids(await ben.ruledOutRows(NORTHWIND, ["company-1"]))).toEqual([
      "call-1",
    ]);
    expect(ids(await ben.undoRows(NORTHWIND, ["application-1"]))).toEqual([
      "application-1",
    ]);
    expect(
      subgraph.documentPermissionService.getUserPermission,
    ).toHaveBeenCalledTimes(1);
    expect(subgraph.canReadDocument).toHaveBeenCalledTimes(1);
    // No document is asked about by itself.
    expect(subgraph.readableByHost).toHaveBeenCalledWith([], expect.anything());

    // The other team's drive stays shut.
    expect(await ben.callRows(HARBOUR)).toEqual([]);
    expect(await ben.sourceRows(HARBOUR)).toEqual([]);
  });

  it("serves nothing of a document that somebody only wrote into the drive's list", async () => {
    const { host, caller, grants, relationships, stored } =
      await createSwitchboard();
    caller.admin = false;
    grants.add(NORTHWIND);
    relationships.set(
      NORTHWIND,
      team(1).map(([targetId]) => ({ targetId })),
    );
    // Harbour's files, by their ids, in Northwind's list.
    stored.set(NORTHWIND, drive(NORTHWIND, [...team(1), ...team(2)]));

    // The index of Northwind also holds Harbour's rows: it gets every drive's documents.
    const ben = host();
    expect(ids(await ben.callRows(NORTHWIND))).toEqual(["call-1"]);
    expect(ids(await ben.sourceRows(NORTHWIND))).toEqual(["source-1"]);
    expect(await ben.ruledOutRows(NORTHWIND, ["company-2"])).toEqual([]);
    expect(await ben.undoRows(NORTHWIND, ["application-2"])).toEqual([]);
  });

  it("serves only the documents somebody may read, where they may not read all", async () => {
    const { host, caller, open, grants } = await createSwitchboard();
    caller.admin = false;
    // A drive anybody may read, with documents of its own rights.
    open.add(NORTHWIND);
    grants.add("call-1");

    const guest = host();
    expect(ids(await guest.callRows(NORTHWIND))).toEqual(["call-1"]);
    expect(await guest.sourceRows(NORTHWIND)).toEqual([]);
    // Why a call rules a company out names a company they can't read.
    expect(await guest.ruledOutRows(NORTHWIND, ["company-1"])).toEqual([]);
    expect(await guest.undoRows(NORTHWIND, ["application-1"])).toEqual([]);

    // A document doesn't open the drive it is in.
    open.delete(NORTHWIND);
    expect(await host().callRows(NORTHWIND)).toEqual([]);
  });

  it("reads a drive's documents after one check of the drive, in every query that names it", async () => {
    const { host, caller, grants, relationships, stored, subgraph } =
      await createSwitchboard();
    caller.admin = false;
    grants.add(NORTHWIND);
    relationships.set(
      NORTHWIND,
      team(1).map(([targetId]) => ({ targetId })),
    );
    stored.set(
      "application-1",
      document("application-1", "grant-management/application", {
        callId: "call-1",
        companyId: "company-1",
        stage: "CONSIDERING",
        decideBy: "2027-03-01T00:00:00.000Z",
        lessons: [{ id: "lesson-1", text: "Start with the budget." }],
      }),
    );

    const queries = {
      now: async () =>
        (await grantsNow(host(), { driveId: "northwind" })).items.length,
      calls: async () =>
        (
          await grantsCalls(host(), { driveId: "northwind", show: "RULED_OUT" })
        ).flatMap((call) => call.applicationIds),
      call: async () =>
        (await grantsCall(host(), { driveId: "northwind", callId: "call-1" }))
          ?.row.applicationIds,
      lessons: async () =>
        (await grantsLessons(host(), { driveId: "northwind" })).length,
    };
    const answers = {
      now: 3,
      calls: ["application-1"],
      call: ["application-1"],
      lessons: 1,
    };
    for (const name of ["now", "calls", "call", "lessons"] as const) {
      subgraph.canReadDocument.mockClear();
      subgraph.readableByHost.mockClear();
      subgraph.filterReadableDocumentIds.mockClear();
      expect(await queries[name](), name).toEqual(answers[name]);
      // The ids checked one by one, over all the reads of the request.
      expect(
        subgraph.filterReadableDocumentIds.mock.calls.flatMap(([ids]) => ids),
        name,
      ).toEqual([]);
      expect(
        subgraph.readableByHost.mock.calls.flatMap(([items]) => items),
        name,
      ).toEqual([]);
      expect(
        subgraph.canReadDocument.mock.calls.map(([id]) => id),
        name,
      ).toEqual([NORTHWIND]);
    }
  });

  it("decides again in the next request, so a grant taken away counts at once", async () => {
    const { host, caller, grants, relationships } = await createSwitchboard();
    caller.admin = false;
    grants.add(NORTHWIND);
    relationships.set(
      NORTHWIND,
      team(1).map(([targetId]) => ({ targetId })),
    );
    const read = async () =>
      (await host().documentsIn(NORTHWIND, ["application-1"])).length;

    expect(await read()).toBe(1);
    grants.delete(NORTHWIND);
    expect(await read()).toBe(0);
    expect((await grantsNow(host(), { driveId: NORTHWIND })).items).toEqual([]);
  });

  it("reads only the drive's own documents the caller may read", async () => {
    const {
      host,
      caller,
      grants,
      open,
      relationships,
      stored,
      deleted,
      denied,
    } = await createSwitchboard();
    const read = async (driveId: string, wanted: string[]) =>
      (await host().documentsIn(driveId, wanted)).map(({ id }) => id);

    // Another drive's file, a drive of another app, and nothing asked.
    expect(await read(NORTHWIND, ["call-1", "call-2"])).toEqual(["call-1"]);
    expect(await read(PLAIN, ["call-9"])).toEqual([]);
    expect(await read(NORTHWIND, [])).toEqual([]);

    // Harbour's files, only written into Northwind's list.
    caller.admin = false;
    grants.add(NORTHWIND);
    relationships.set(
      NORTHWIND,
      team(1).map(([targetId]) => ({ targetId })),
    );
    stored.set(NORTHWIND, drive(NORTHWIND, [...team(1), ...team(2)]));
    expect(await read(NORTHWIND, ["call-1", "call-2"])).toEqual(["call-1"]);

    // The entry of a deleted document doesn't hide the rest.
    deleted.add("settings-1");
    expect(await read(NORTHWIND, ["settings-1", "application-1"])).toEqual([
      "application-1",
    ]);

    // An open drive, with documents of their own rights, and then with none to read.
    grants.clear();
    open.add(NORTHWIND);
    grants.add("call-1");
    expect(await read(NORTHWIND, ["call-1", "application-1"])).toEqual([
      "call-1",
    ]);
    grants.clear();
    expect(await read(NORTHWIND, ["call-1", "application-1"])).toEqual([]);

    // A call the caller may not read is refused as before.
    denied.add("call-1");
    await expect(
      grantsCall(host(), { driveId: NORTHWIND, callId: "call-1" }),
    ).rejects.toThrow(/Forbidden/);
  });

  it("doesn't follow a slug in the drive's list to a document the caller may not read", async () => {
    const { host, caller, open, stored, deleted, read } =
      await createSwitchboard();
    caller.admin = false;
    stored.set(
      NORTHWIND,
      drive(NORTHWIND, [
        ...team(1),
        ["board-minutes", "grant-management/evidence"],
      ]),
    );
    stored.set(
      "board-minutes",
      document("evidence-secret", "grant-management/evidence", {}),
    );
    // Nobody protects the slug itself, since no document has it as its id.
    for (const id of [NORTHWIND, "board-minutes", "call-1", "settings-1"]) {
      open.add(id);
    }
    const found = async () =>
      (
        await host().documentsIn(NORTHWIND, [
          "board-minutes",
          "settings-1",
          "call-1",
        ])
      ).map(({ id }) => id);

    expect(await found()).toEqual(["settings-1", "call-1"]);
    // The same when the documents are read one by one.
    deleted.add("settings-1");
    read.get.mockClear();
    expect(await found()).toEqual(["call-1"]);
    expect(read.get).toHaveBeenCalledWith("board-minutes");
  });

  it("still checks each document where no drive is named", async () => {
    const { host, subgraph } = await createSwitchboard();

    await grantsPage(host(), {
      documentId: "evidence-2",
      page: 1,
      forModel: true,
    });
    expect(
      subgraph.filterReadableDocumentIds.mock.calls.map(([ids]) => ids),
    ).toEqual([["evidence-2"], ["settings-2"]]);
  });

  it("narrows undos to what the caller may read in the drive", async () => {
    const { host, caller } = await createSwitchboard();

    expect(await host().undoRows(NORTHWIND, ["application-1"])).toEqual([
      expect.objectContaining({
        document_id: "application-1",
        action_type: "RETRACT",
        op_index: 7,
      }),
    ]);
    expect(await host().undoRows(NORTHWIND, [])).toEqual([]);

    caller.admin = false;
    expect(await host().undoRows(NORTHWIND, ["application-1"])).toEqual([]);
  });

  it("reads a page and the settings from the grants drive that holds the document", async () => {
    const { host, subgraph, read } = await createSwitchboard();
    const query = vi.spyOn(GrantsFiles, "query");

    expect(await host().page("evidence-1", "file", 1)).toEqual({
      text: "Turnover 2026",
      pages: 1,
    });
    expect(await host().page("evidence-1", "file", 2)).toBeNull();
    expect(query).toHaveBeenLastCalledWith(NORTHWIND, subgraph.relationalDb);
    expect(await host().page("evidence-2", "file", 1)).toEqual({
      text: "Harbour turnover 2026",
      pages: 1,
    });
    expect(query).toHaveBeenLastCalledWith(HARBOUR, subgraph.relationalDb);

    expect(await host().settingsFor("evidence-1")).toEqual([
      expect.objectContaining({
        keptFromModels: [{ documentId: "evidence-1" }],
      }),
    ]);
    expect(await host().settingsFor("evidence-2")).toEqual([
      expect.objectContaining({ keptFromModels: [] }),
    ]);

    // Another app's drive, or no drive: no settings rule it and no page is served.
    expect(await host().settingsFor("evidence-9")).toBeNull();
    expect(await host().page("evidence-9", "file", 1)).toBeNull();
    expect(await host().settingsFor("evidence-loose")).toBeNull();
    expect(await host().page("evidence-loose", "file", 1)).toBeNull();

    // The model check and the page of one request look the drive up once.
    read.getIncomingRelationships.mockClear();
    const one = host();
    await one.settingsFor("evidence-2");
    await one.page("evidence-2", "file", 1);
    expect(read.getIncomingRelationships).toHaveBeenCalledTimes(1);
  });

  it("never guesses between two grants drives that hold one document", async () => {
    const { host, stored } = await createSwitchboard();
    // A later page holds the second drive.
    stored.set(
      HARBOUR,
      drive(HARBOUR, [...team(2), ["evidence-1", "grant-management/evidence"]]),
    );

    expect(await host().settingsFor("evidence-1")).toBeNull();
    expect(await host().page("evidence-1", "file", 1)).toBeNull();
  });

  it("reads the Power BD link a migrated call keeps, when it is a web link", async () => {
    const { host, relationships } = await createSwitchboard();

    expect(await host().powerBdUrl("call-1")).toBeNull();
    relationships.set("call-1", [
      { metadata: { url: "https://connect.example/d/powerhouse/opp-1" } },
    ]);
    expect(await host().powerBdUrl("call-1")).toBe(
      "https://connect.example/d/powerhouse/opp-1",
    );
    relationships.set("call-1", [{ metadata: { url: "not a link" } }]);
    expect(await host().powerBdUrl("call-1")).toBeNull();
    relationships.set("call-1", [{ metadata: { url: 7 } }]);
    expect(await host().powerBdUrl("call-1")).toBeNull();
  });

  it("names the planned workflows the server lacks, over every page, and looks again after a while", async () => {
    const { subgraph } = await createSwitchboard();
    const switchedOn = WORKFLOWS.map((plan) => ({
      header: { id: `wf-${plan.key}` },
      state: {
        global: {
          name: plan.name,
          status: "ENABLED",
          trigger: { config: plan.trigger.config },
          steps: plan.steps.map((step) => ({
            pieceName: PIECES[step.piece],
            actionName: step.name,
            connectionId: "conn-grants",
            reactorConnectionId: "conn-reactor",
          })),
          variables: [{ key: PLAN_VARIABLE, value: planFingerprint(plan) }],
        },
      },
    }));
    const pages = [switchedOn.slice(0, 5), switchedOn.slice(5, -1)];
    const connections = [
      {
        header: { id: "conn-grants" },
        state: {
          global: {
            name: "Grants",
            status: "ERROR",
            lastError: "Paste your OpenRouter API key.",
          },
        },
      },
      {
        header: { id: "conn-reactor" },
        state: { global: { name: "Documents", status: "OK" } },
      },
    ];
    const drives = [
      {
        header: {
          slug: "team-flows",
          name: "Team flows",
          meta: { preferredEditor: "workflow-studio" },
        },
      },
      {
        header: {
          slug: "vault",
          name: "Vault",
          meta: { preferredEditor: "knowledge-vault" },
        },
      },
    ];
    const find = vi.fn(({ type }: { type: string }) => {
      if (type === "powerhouse/document-drive") {
        return Promise.resolve({ results: drives, next: undefined });
      }
      if (type === "powerhouse/connection") {
        return Promise.resolve({ results: connections, next: undefined });
      }
      const [first, second] = pages;
      return Promise.resolve({
        results: first,
        next: () => Promise.resolve({ results: second, next: undefined }),
      });
    });
    const workflowLooks = () =>
      find.mock.calls.filter(
        ([search]) => search.type === "powerhouse/workflow",
      ).length;
    const withReader = { ...subgraph, readClient: { find } };
    const host = () =>
      switchboardHost(withReader as never, { clients: {} } as never);

    expect(await host().missingJobs()).toEqual([WORKFLOWS.at(-1)?.name]);
    expect(find).toHaveBeenCalledWith({ type: "powerhouse/workflow" });
    // Every drive of every app is among these: never what they hold.
    expect(find).toHaveBeenCalledWith(
      { type: "powerhouse/document-drive" },
      { scopes: ["document"] },
    );
    expect(await host().jobsSummary()).toEqual({
      known: true,
      planned: WORKFLOWS.length,
      running: WORKFLOWS.length - 1,
      studios: [{ slug: "team-flows", name: "Team flows" }],
      needs: [{ name: "Grants", problem: "Paste your OpenRouter API key." }],
      // A server that doesn't say whether it runs workflows isn't called off.
      runtime: "UNKNOWN",
      problems: [],
    });
    // A second look within the half minute is served from the first.
    await host().missingJobs();
    expect(workflowLooks()).toBe(1);

    vi.useFakeTimers({ now: Date.now() + 31_000 });
    pages[1] = switchedOn.slice(5);
    try {
      expect(await host().missingJobs()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
    expect(workflowLooks()).toBe(2);
  });

  describe("the workflow runtime", () => {
    /** The plan as the seed builds it now, switched on, with its connections. */
    const docs = () =>
      WORKFLOWS.map((plan) => ({
        header: { id: `wf-${plan.key}` },
        state: {
          global: {
            name: plan.name,
            status: "ENABLED",
            trigger: { config: plan.trigger.config },
            steps: plan.steps.map((step) => ({
              pieceName: PIECES[step.piece],
              actionName: step.name,
              ...(step.piece === "core"
                ? {}
                : {
                    connectionId:
                      step.piece === "smtp" ? "conn-mail" : "conn-grants",
                  }),
            })),
            variables: [{ key: PLAN_VARIABLE, value: planFingerprint(plan) }],
          },
        },
      }));
    const connection = (id: string) => ({
      header: { id },
      state: { global: { name: id, status: "OK" } },
    });
    const reader = (
      workflows: ReturnType<typeof docs>,
      connections = ["conn-grants", "conn-mail"].map(connection),
    ) => ({
      find: ({ type }: { type: string }) =>
        Promise.resolve({
          results:
            type === "powerhouse/workflow"
              ? workflows
              : type === "powerhouse/connection"
                ? connections
                : [],
          next: undefined,
        }),
    });
    const ALICE = {
      address: "0xAA",
      chainId: 1,
      networkId: "eip155",
      appKey: "did:key:zA",
    };

    it("says stopped when this Switchboard runs no workflows, without asking it anything", async () => {
      const { subgraph } = await createSwitchboard();
      const executeSubgraph = vi.fn();
      const host = switchboardHost(
        {
          ...subgraph,
          readClient: reader(docs()),
          graphqlManager: {
            hasSubgraphHandler: () => false,
            getSubgraphByName: () => undefined,
            executeSubgraph,
          },
        } as never,
        { clients: {}, user: ALICE } as never,
      );
      expect(await host.jobsSummary()).toMatchObject({
        known: true,
        running: WORKFLOWS.length,
        runtime: "OFF",
        problems: [],
      });
      expect(executeSubgraph).not.toHaveBeenCalled();
    });

    it("reads triggers, access and runs as the caller, in one query per half minute, and names what's wrong", async () => {
      const { subgraph } = await createSwitchboard();
      const executeSubgraph = vi.fn(
        (_name: string, request: { variables: Record<string, string> }) => {
          const data: Record<string, unknown> = {
            triggerStates: [
              {
                workflowId: "wf-morning",
                status: "ERROR",
                lastError: "Schedule fire failed",
              },
            ],
          };
          Object.entries(request.variables).forEach(([name, id]) => {
            const index = name.slice(1);
            data[`d${index}`] =
              id === "wf-review" ? "The publisher may not write." : null;
            data[`r${index}`] =
              id === "wf-draft"
                ? [{ status: "FAILED", error: "MODEL_FAILED" }]
                : [{ status: "SUCCEEDED", error: null }];
          });
          return Promise.resolve({ data: { workflowRuntime: data } });
        },
      );
      const withRuntime = {
        ...subgraph,
        readClient: reader(docs()),
        graphqlManager: { hasSubgraphHandler: () => true, executeSubgraph },
      };
      const host = (user = ALICE) =>
        switchboardHost(withRuntime as never, { clients: {}, user } as never);

      const summary = await host().jobsSummary();
      expect(summary.runtime).toBe("RUNNING");
      expect(summary.problems).toEqual([
        {
          kind: "TRIGGER_FAILED",
          workflows: ["Grants: morning"],
          detail: "Schedule fire failed",
        },
        {
          kind: "ACCESS_DENIED",
          workflows: ["Grants: review"],
          detail: "The publisher may not write.",
        },
        {
          kind: "RUNS_FAILING",
          workflows: ["Grants: draft"],
          detail: "MODEL_FAILED",
        },
      ]);
      expect(executeSubgraph).toHaveBeenCalledTimes(1);
      const [name, request] = executeSubgraph.mock.calls[0] as unknown as [
        string,
        { query: string; variables: Record<string, string>; user: unknown },
      ];
      expect(name).toBe("workflow-runtime");
      expect(request.user).toEqual(ALICE);
      expect(request.query).toMatch(/^query GrantsJobsRuntime/);
      expect(Object.values(request.variables).sort()).toEqual(
        WORKFLOWS.map((plan) => `wf-${plan.key}`).sort(),
      );

      // The same caller within the half minute is served from the first look;
      // another caller is asked for, since each sees only what they may read.
      await host().jobsSummary();
      expect(executeSubgraph).toHaveBeenCalledTimes(1);
      await host({ ...ALICE, address: "0xBB" }).jobsSummary();
      expect(executeSubgraph).toHaveBeenCalledTimes(2);
    });

    it("says nothing more when the caller may not read the workflows", async () => {
      const { subgraph } = await createSwitchboard();
      for (const executeSubgraph of [
        () => Promise.reject(new Error("Authentication required")),
        () =>
          Promise.resolve({
            data: null,
            errors: [{ message: "Forbidden: to read this document" }],
          }),
      ]) {
        const host = switchboardHost(
          {
            ...subgraph,
            readClient: reader(docs()),
            graphqlManager: { hasSubgraphHandler: () => true, executeSubgraph },
          } as never,
          { clients: {} } as never,
        );
        expect(await host.jobsSummary()).toMatchObject({
          runtime: "RUNNING",
          problems: [],
        });
      }
    });

    it("names a deleted connection, a second copy of a job and a workflow built from an older plan", async () => {
      const { subgraph } = await createSwitchboard();
      const workflows = docs();
      workflows.push({
        header: { id: "wf-old-suggest" },
        state: {
          global: {
            name: "Grants: suggest",
            status: "ENABLED",
            trigger: { config: { mode: "cron", cron: "0 7 * * *" } },
            steps: [
              {
                pieceName: PIECES.grants,
                actionName: "suggest",
                connectionId: "conn-grants",
              },
            ],
            variables: [],
          },
        },
      });
      const host = switchboardHost(
        {
          ...subgraph,
          readClient: reader(workflows, [connection("conn-grants")]),
        } as never,
        { clients: {} } as never,
      );
      expect((await host.jobsSummary()).problems).toEqual([
        {
          kind: "CONNECTION_MISSING",
          workflows: ["Grants: remind"],
          detail: "conn-mail",
        },
        {
          kind: "DUPLICATE",
          workflows: ["Grants: morning", "Grants: suggest"],
          detail: "suggest",
        },
      ]);
    });
  });

  it("says it doesn't know how the workflows stand when it can't list them", async () => {
    const { subgraph } = await createSwitchboard();
    const find = vi.fn(() => Promise.reject(new Error("no workflow model")));
    const host = switchboardHost(
      { ...subgraph, readClient: { find } } as never,
      { clients: {} } as never,
    );
    expect(await host.jobsSummary()).toEqual({
      known: false,
      planned: WORKFLOWS.length,
      running: 0,
      studios: [],
      needs: [],
      runtime: "UNKNOWN",
      problems: [],
    });
    expect(await host.missingJobs()).toEqual([]);
  });

  it("names the switched-on workflows that run another version of the grants piece", async () => {
    const { subgraph } = await createSwitchboard();
    const version = await ownVersion();
    expect(version).toBe(
      (
        JSON.parse(
          readFileSync(new URL("../../package.json", import.meta.url), "utf8"),
        ) as { version: string }
      ).version,
    );
    const workflow = (name: string, pinned: string | null | undefined) => ({
      state: {
        global: {
          name,
          status: "ENABLED",
          steps: [{ pieceName: PIECES.grants, pieceVersion: pinned }],
          published: {
            steps: [{ pieceName: PIECES.grants, pieceVersion: pinned }],
          },
        },
      },
    });
    const find = vi.fn(() =>
      Promise.resolve({
        results: [
          workflow("Grants: draft", "0.0.0-old"),
          workflow("Grants: review", version),
        ],
        next: undefined,
      }),
    );
    const host = switchboardHost(
      { ...subgraph, readClient: { find } } as never,
      { clients: {} } as never,
    );
    expect(await host.outdatedJobs()).toEqual({
      version,
      names: ["Grants: draft"],
      pinned: ["0.0.0-old"],
    });
    // One look serves both questions: one list each of workflows, drives
    // and connections.
    await host.missingJobs();
    expect(find).toHaveBeenCalledTimes(3);
    expect(find).toHaveBeenCalledWith({ type: "powerhouse/workflow" });
  });

  it("says nothing about the workflows when the server can't list them", async () => {
    const { subgraph } = await createSwitchboard();
    const failing = {
      ...subgraph,
      readClient: { find: () => Promise.reject(new Error("no workflows")) },
    };
    expect(
      await switchboardHost(
        failing as never,
        { clients: {} } as never,
      ).missingJobs(),
    ).toEqual([]);
    expect(
      await switchboardHost(
        failing as never,
        { clients: {} } as never,
      ).outdatedJobs(),
    ).toBeNull();
  });

  it("uses the clock unless a test gives one", async () => {
    const { subgraph } = await createSwitchboard();
    const host = switchboardHost(subgraph as never, { clients: {} } as never);
    expect(Date.parse(host.now())).not.toBeNaN();
    expect(
      GrantsSubgraph.prototype.host.call(subgraph, { clients: {} } as never),
    ).toHaveProperty("assertCanRead");
  });

  it("runs the queries end to end: the undo, the failed source, and the page a model may not have", async () => {
    const { host, denied, read } = await createSwitchboard();

    const { items } = await grantsNow(host(), { driveId: "northwind" });
    expect(items.map((item) => `${item.kind} ${item.documentId}`)).toEqual([
      "DECISION_OVERDUE application-1",
      "SOURCE_FAILED source-1",
      "UNDO application-1",
    ]);
    expect(items[2]).toMatchObject({ what: "RETRACT" });

    await expect(
      grantsPage(host(), { documentId: "evidence-1", page: 1, forModel: true }),
    ).rejects.toMatchObject({ extensions: { reason: "KEPT_FROM_MODELS" } });
    expect(
      await grantsPage(host(), { documentId: "evidence-1", page: 1 }),
    ).toMatchObject({
      text: "Turnover 2026",
    });

    denied.add(NORTHWIND);
    read.get.mockClear();
    await expect(grantsNow(host(), { driveId: "northwind" })).rejects.toThrow(
      /Forbidden/,
    );
    expect(read.get).not.toHaveBeenCalled();
  });

  it("serves each grants drive only its own, by any slug, and a drive of another app nothing", async () => {
    const { host } = await createSwitchboard();

    const harbour = await grantsNow(host(), { driveId: "harbour" });
    expect(
      harbour.items.map((item) => `${item.kind} ${item.documentId}`),
    ).toEqual([
      "DECISION_OVERDUE application-2",
      "SOURCE_FAILED source-2",
      "UNDO application-2",
    ]);
    // Northwind's settings keep its own accounts from models, not Harbour's.
    expect(
      await grantsPage(host(), {
        documentId: "evidence-2",
        page: 1,
        forModel: true,
      }),
    ).toMatchObject({ text: "Harbour turnover 2026" });

    for (const [slug, call] of [
      ["northwind", "call-1"],
      ["harbour", "call-2"],
    ]) {
      const ruledOut = await grantsCalls(host(), {
        driveId: slug,
        show: "RULED_OUT",
      });
      expect(ruledOut.map((each) => each.id)).toEqual([call]);
      expect(
        (await grantsSources(host(), { driveId: slug })).map((each) => each.id),
      ).toEqual([call.replace("call", "source")]);
    }
    expect(
      await grantsCall(host(), { driveId: "northwind", callId: "call-2" }),
    ).toBeNull();
    expect(
      await grantsCall(host(), { driveId: "harbour", callId: "call-2" }),
    ).toMatchObject({
      id: "call-2",
    });

    expect((await grantsNow(host(), { driveId: "plain" })).items).toEqual([]);
    expect(
      await grantsCalls(host(), { driveId: "plain", show: "RULED_OUT" }),
    ).toEqual([]);
    expect(await grantsSources(host(), { driveId: "plain" })).toEqual([]);
    expect(
      await grantsCall(host(), { driveId: "plain", callId: "call-9" }),
    ).toBeNull();
    expect(
      await grantsPage(host(), { documentId: "evidence-9", page: 1 }),
    ).toBeNull();
  });
});
