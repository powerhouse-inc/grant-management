/** A catch-up that a restart cuts off, or that can't do all it has to: the next one makes up for it. */
import type { IRelationalDb } from "@powerhousedao/shared/processors";
import {
  createTestRelationalDb,
  testOperation,
} from "@powerhousedao/shared/processors/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  CALL_TYPE,
  COMPANY_TYPE,
  EVIDENCE_TYPE,
  GrantsIndex,
} from "../grants-index/processor.js";
import type { DB } from "../grants-index/schema.js";
import type { DocumentReads } from "./caught-up.js";

const DRIVE = "drive-1";
const CALL = {
  title: "Open Tools",
  status: "OPEN",
  reading: "READ",
  rolling: false,
  aiRule: { rule: "DISCLOSE", source: null },
  dates: [],
  version: 1,
  conditions: [
    {
      id: "condition-size",
      number: "2.1",
      text: "Only micro and small companies.",
      appliesTo: "EVERYONE",
      gone: false,
      test: { fact: "SIZE", op: "AT_MOST", values: ["SMALL"] },
    },
  ],
};
const company = (size: string) => ({
  facts: [{ id: "f", key: "SIZE", value: size, confirmedBy: "0x1" }],
  awards: [],
});

let db: IRelationalDb;
let store: IRelationalDb<DB>;
let documents: Map<string, { type: string; state: unknown; head: number }>;

const documentOf = (id: string) => {
  const found = documents.get(id);
  if (!found)
    throw Object.assign(new Error(id), { name: "DocumentNotFoundError" });
  return {
    header: {
      id,
      documentType: found.type,
      lastModifiedAtUtcIso: "2027-03-01T09:00:00.000Z",
      revision: { global: found.head },
    },
    state: { global: found.state },
  };
};
/** What the processor reads; `onGet` can end it at a document, as a restart does. */
const reads = (onGet: (id: string) => void = () => {}) =>
  ({
    find: ({ type }: { type: string }) =>
      Promise.resolve({
        results: [...documents]
          .filter(([, document]) => document.type === type)
          .map(([id]) => documentOf(id)),
      }),
    get: async (id: string) => {
      onGet(id);
      return Promise.resolve(documentOf(id));
    },
    getOperations: () => Promise.resolve({ results: [] }),
  }) as unknown as DocumentReads;

async function begun(from: DocumentReads) {
  const processor = new GrantsIndex(
    GrantsIndex.getNamespace(DRIVE),
    {},
    store,
    DRIVE,
  );
  await processor.initAndUpgrade();
  processor.reads = from;
  await processor.begin();
  return processor;
}
const ruledOut = async () =>
  (await store.selectFrom("ruled_out").select("company_id").execute()).map(
    (row) => row.company_id,
  );
const headsOf = async () =>
  (await store.selectFrom("heads").select("document_id").execute())
    .map((row) => row.document_id)
    .sort();

beforeEach(async () => {
  db = createTestRelationalDb();
  store = await db.createNamespace<DB>(GrantsIndex.getNamespace(DRIVE));
  documents = new Map([
    ["call", { type: CALL_TYPE, state: CALL, head: 3 }],
    ["company", { type: COMPANY_TYPE, state: company("LARGE"), head: 2 }],
    ["evidence", { type: EVIDENCE_TYPE, state: {}, head: 1 }],
  ]);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.destroy();
});

it("works out what is ruled out after a restart in the middle of a catch-up", async () => {
  const first = await begun(
    reads((id) => {
      if (id === "evidence") void first.onDisconnect();
    }),
  );
  await first.catchUp();
  // It had taken these in already, and nothing says why the call is ruled out.
  expect(await headsOf()).toEqual(expect.arrayContaining(["call", "company"]));
  expect(await ruledOut()).toEqual([]);

  await (await begun(reads())).catchUp();
  expect(await ruledOut()).toEqual(["company"]);
  expect(await headsOf()).toEqual(["call", "company", "evidence"]);
});

it("looks again at a company whose reasons could not be written", async () => {
  const processor = await begun(reads());
  await processor.catchUp();
  documents.set("company", {
    type: COMPANY_TYPE,
    state: company("SMALL"),
    head: 3,
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = vi.spyOn(store, "transaction").mockImplementation(() => {
    throw new Error("the database is gone");
  });
  const live = testOperation({
    documentId: "company",
    documentType: COMPANY_TYPE,
    type: "SET_FACT",
    index: 2,
  });
  live.context.resultingState = JSON.stringify({ global: company("SMALL") });
  await processor.onOperations([live]);
  broken.mockRestore();
  expect(await ruledOut()).toEqual(["company"]);

  await (await begun(reads())).catchUp();
  expect(await ruledOut()).toEqual([]);
});

it("forgets the undos of a document that was deleted while nothing listened", async () => {
  await (await begun(reads())).catchUp();
  await store
    .insertInto("undos")
    .values({
      document_id: "deleted",
      scope: "global",
      op_index: 1,
      document_type: EVIDENCE_TYPE,
      action_type: "UNDO",
      target: null,
      by_address: null,
      at: "2027-03-01T09:00:00.000Z",
    })
    .execute();
  await (await begun(reads())).catchUp();
  expect(await store.selectFrom("undos").selectAll().execute()).toEqual([]);
});
