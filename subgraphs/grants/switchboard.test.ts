import {
  ForbiddenError,
  type ReadableFilter,
} from "@powerhousedao/reactor-api";
import type { IRelationalDb } from "@powerhousedao/shared/processors";
import {
  createTestRelationalDb,
  testOperation,
} from "@powerhousedao/shared/processors/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GrantsFiles } from "../../processors/grants-files/processor.js";
import type { DB as FilesDB } from "../../processors/grants-files/schema.js";
import { GrantsIndex } from "../../processors/grants-index/processor.js";
import type { DB as IndexDB } from "../../processors/grants-index/schema.js";
import { CALLS_DRIVE_SLUG } from "./host.js";
import { GrantsSubgraph } from "./index.js";
import { grantsNow, grantsPage } from "./resolvers.js";
import { switchboardHost } from "./switchboard.js";

const NOW = "2027-03-10T09:00:00.000Z";

let db: IRelationalDb | undefined;

afterEach(async () => {
  await db?.destroy();
  db = undefined;
});

const document = (id: string, documentType: string, global: unknown) => ({
  header: { id, documentType },
  state: { global },
});

/** A Switchboard in memory: its checks, its read client and the processors' tables. */
async function createSwitchboard() {
  db = createTestRelationalDb();
  const indexStore = await db.createNamespace<IndexDB>(
    GrantsIndex.getNamespace(""),
  );
  const index = new GrantsIndex("GrantsIndex", {}, indexStore, "drive-calls");
  await index.initAndUpgrade();
  const filesStore = await db.createNamespace<FilesDB>(
    GrantsFiles.getNamespace(""),
  );
  const files = new GrantsFiles("GrantsFiles", {}, filesStore, "drive-calls");
  files.ports = { now: () => NOW } as never;
  await files.initAndUpgrade();

  const stored = new Map<string, ReturnType<typeof document>>();
  const denied = new Set<string>();
  const access = new Map<string, ReadableFilter>();
  const slugs = new Map([
    [CALLS_DRIVE_SLUG, "drive-calls"],
    ["northwind", "drive-northwind"],
  ]);
  const deleted = new Set<string>();
  const relationships = new Map<
    string,
    Array<{ metadata?: Record<string, unknown> }>
  >();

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
    getIncomingRelationships: vi.fn((id: string) =>
      Promise.resolve({
        results: [...stored.values()].filter(
          (each) =>
            each.header.documentType === "powerhouse/document-drive" &&
            (each.state.global as { nodes: { id: string }[] }).nodes.some(
              (node) => node.id === id,
            ),
        ),
      }),
    ),
    getOutgoingRelationshipEdges: vi.fn((id: string, _type?: string) =>
      Promise.resolve({ results: relationships.get(id) ?? [] }),
    ),
  };
  const subgraph = {
    relationalDb: db,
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
    indexAccess: vi.fn((_request: unknown, driveId: string) =>
      Promise.resolve(access.get(driveId) ?? { kind: "all" }),
    ),
    filterReadableDocumentIds: vi.fn((ids: string[]) =>
      Promise.resolve(ids.filter((id) => !denied.has(id))),
    ),
  };
  const request = { clients: { read } };

  stored.set(
    "drive-calls",
    document("drive-calls", "powerhouse/document-drive", { nodes: [] }),
  );
  stored.set(
    "drive-northwind",
    document("drive-northwind", "powerhouse/document-drive", {
      nodes: [
        { id: "folder-1", kind: "folder", name: "Evidence" },
        {
          id: "application-1",
          kind: "file",
          documentType: "grant-management/application",
        },
        {
          id: "evidence-1",
          kind: "file",
          documentType: "grant-management/evidence",
        },
        {
          id: "settings-1",
          kind: "file",
          documentType: "grant-management/settings",
        },
      ],
    }),
  );
  stored.set(
    "application-1",
    document("application-1", "grant-management/application", {
      callId: "call-1",
      companyId: "company-1",
      stage: "CONSIDERING",
      decideBy: "2027-03-01T00:00:00.000Z",
    }),
  );
  stored.set(
    "evidence-1",
    document("evidence-1", "grant-management/evidence", {
      kind: "ACCOUNTS",
      confidential: false,
      personal: false,
    }),
  );
  stored.set(
    "settings-1",
    document("settings-1", "grant-management/settings", {
      approvedTopics: [],
      keptFromModels: [{ documentId: "evidence-1" }],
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
  await index.onOperations([
    operation("call-1", "grant-management/call", {
      title: "Open Tools Round 3",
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
    }),
    operation("company-1", "grant-management/company", {
      facts: [{ id: "fact-1", key: "SIZE", value: "LARGE" }],
      awards: [],
    }),
    operation("source-1", "grant-management/source", {
      title: "Northwind open calls",
      gives: "CALLS",
      active: true,
      problem: "EMPTY",
    }),
    operation(
      "application-1",
      "grant-management/application",
      { callId: "call-1", companyId: "company-1", stage: "CONSIDERING" },
      "RETRACT",
    ),
  ]);
  await files.savePages({
    documentId: "evidence-1",
    fileId: "file",
    ref: "attachment://v1:bb",
    kind: "PDF",
    pages: ["Turnover 2026"],
    problem: null,
    askedAt: NOW,
  });

  const host = () =>
    switchboardHost(subgraph as never, request as never, () => NOW);
  return {
    host,
    subgraph,
    read,
    stored,
    denied,
    access,
    deleted,
    index,
    relationships,
  };
}

describe("switchboardHost", () => {
  it("answers a slug with the document's id, after the server's own check", async () => {
    const { host, subgraph, denied } = await createSwitchboard();

    expect(await host().assertCanRead("northwind")).toBe("drive-northwind");
    expect(subgraph.assertCanRead).toHaveBeenCalledWith(
      "northwind",
      expect.anything(),
    );

    denied.add("drive-northwind");
    await expect(host().assertCanRead("northwind")).rejects.toThrow(
      /Forbidden/,
    );
  });

  it("lists a drive's documents, and reads only the ones the caller may read", async () => {
    const { host, denied, deleted, read } = await createSwitchboard();

    expect(await host().driveFiles("drive-northwind")).toEqual([
      { id: "application-1", documentType: "grant-management/application" },
      { id: "evidence-1", documentType: "grant-management/evidence" },
      { id: "settings-1", documentType: "grant-management/settings" },
    ]);
    expect(await host().driveFiles("drive-calls")).toEqual([]);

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

  it("narrows the index to what the caller may read in the Grant calls drive", async () => {
    const { host, access, subgraph, stored } = await createSwitchboard();

    const open = host();
    expect((await open.callRows()).map((row) => row.document_id)).toEqual([
      "call-1",
    ]);
    expect(await open.callRows(["call-other"])).toEqual([]);
    expect(await open.callRows([])).toEqual([]);
    expect(await open.ruledOutRows(["company-1"])).toHaveLength(1);
    expect(await open.ruledOutRows(["company-1"], "call-1")).toHaveLength(1);
    expect(await open.ruledOutRows([])).toEqual([]);
    expect(await open.sourceRows()).toHaveLength(1);
    // One lookup of the drive serves the whole request.
    expect(subgraph.indexAccess).toHaveBeenCalledTimes(1);
    expect(subgraph.indexAccess).toHaveBeenCalledWith(
      expect.anything(),
      "drive-calls",
    );

    access.set("drive-calls", { kind: "none" });
    const closed = host();
    expect(await closed.callRows()).toEqual([]);
    expect(await closed.ruledOutRows(["company-1"])).toEqual([]);
    expect(await closed.sourceRows()).toEqual([]);

    // A server without the Grant calls drive serves no row of the index.
    access.delete("drive-calls");
    stored.delete("drive-calls");
    expect(await host().callRows()).toEqual([]);
  });

  it("narrows undos to what the caller may read in the company drive", async () => {
    const { host, access } = await createSwitchboard();

    expect(await host().undoRows("drive-northwind", ["application-1"])).toEqual(
      [
        expect.objectContaining({
          document_id: "application-1",
          action_type: "RETRACT",
          op_index: 7,
        }),
      ],
    );
    expect(await host().undoRows("drive-northwind", [])).toEqual([]);

    access.set("drive-northwind", { kind: "none" });
    expect(await host().undoRows("drive-northwind", ["application-1"])).toEqual(
      [],
    );
  });

  it("reads a page, and the settings of the drive that holds a document", async () => {
    const { host } = await createSwitchboard();

    expect(await host().page("evidence-1", "file", 1)).toEqual({
      text: "Turnover 2026",
      pages: 1,
    });
    expect(await host().page("evidence-1", "file", 2)).toBeNull();
    expect(await host().settingsFor("evidence-1")).toEqual([
      expect.objectContaining({
        keptFromModels: [{ documentId: "evidence-1" }],
      }),
    ]);
    expect(await host().settingsFor("call-1")).toEqual([]);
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
    expect(items.map((item) => item.kind)).toEqual([
      "DECISION_OVERDUE",
      "SOURCE_FAILED",
      "UNDO",
    ]);
    expect(items[2]).toMatchObject({
      documentId: "application-1",
      what: "RETRACT",
    });

    await expect(
      grantsPage(host(), { documentId: "evidence-1", page: 1, forModel: true }),
    ).rejects.toMatchObject({ extensions: { reason: "KEPT_FROM_MODELS" } });
    expect(
      await grantsPage(host(), { documentId: "evidence-1", page: 1 }),
    ).toMatchObject({ text: "Turnover 2026" });

    denied.add("drive-northwind");
    read.get.mockClear();
    await expect(grantsNow(host(), { driveId: "northwind" })).rejects.toThrow(
      /Forbidden/,
    );
    expect(read.get).not.toHaveBeenCalled();
  });
});
