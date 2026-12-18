import type { IRelationalDb } from "@powerhousedao/shared/processors";
import {
  createTestRelationalDb,
  operationsWithContext,
  testOperation,
} from "@powerhousedao/shared/processors/testing";
import type { OperationWithContext } from "document-model";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GrantCall } from "../../document-models/grant-call/index.js";
import { GrantSource } from "../../document-models/grant-source/index.js";
import { grantsIndexFactoryBuilder } from "./factory.js";
import {
  APPLICATION_TYPE,
  CALL_TYPE,
  COMPANY_TYPE,
  EVIDENCE_TYPE,
  GrantsIndex,
  SETTINGS_TYPE,
  SOURCE_TYPE,
} from "./processor.js";
import type { DB } from "./schema.js";

const callsDrive = "drive-calls";
let db: IRelationalDb | undefined;

// An in-memory database, the one namespace and the migration, as the factory does.
async function createProcessor() {
  db = createTestRelationalDb();
  const namespace = GrantsIndex.getNamespace(callsDrive);
  const store = await db.createNamespace<DB>(namespace);
  const processor = new GrantsIndex(namespace, {}, store, callsDrive);
  await processor.initAndUpgrade();
  return { processor, store };
}

afterEach(async () => {
  await db?.destroy();
  db = undefined;
  vi.restoreAllMocks();
});

let ordinal = 0;

/** One operation that carries the document's state after it, as a live delivery does. */
function op(
  documentId: string,
  documentType: string,
  state: unknown,
  options: { type?: string; input?: unknown; index?: number } = {},
): OperationWithContext {
  ordinal += 1;
  const entry = testOperation({
    documentId,
    documentType,
    type: options.type ?? "SOME_OPERATION",
    input: options.input ?? {},
    index: options.index ?? ordinal,
    timestampUtcMs: "2027-03-01T09:00:00.000Z",
  });
  return {
    ...entry,
    context: {
      ...entry.context,
      resultingState:
        state === undefined ? undefined : JSON.stringify({ global: state }),
    },
  };
}

const gone = (documentId: string, documentType: string) =>
  testOperation({
    documentId,
    documentType,
    type: "DELETE_DOCUMENT",
    scope: "document",
  });

function callState(overrides: Record<string, unknown> = {}) {
  return {
    externalId: "NW-OT-3",
    sourceId: "source-1",
    title: "Open Tools Round 3",
    funder: "Northwind Foundation",
    programme: "Open Tools",
    url: "https://northwind.example/calls/open-tools-3",
    summary: "Money for open source tools.",
    status: "OPEN",
    rolling: false,
    amountMin: 5000,
    amountMax: 50000,
    currency: "EUR",
    fundingRate: 70,
    aiRule: { rule: "DISCLOSE", source: null },
    dates: [
      {
        id: "date-2",
        kind: "CUT_OFF",
        at: "2027-09-01T15:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Vienna",
        gone: false,
      },
      {
        id: "date-1",
        kind: "CUT_OFF",
        at: "2027-06-01T15:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Vienna",
        gone: false,
      },
      {
        id: "date-0",
        kind: "OPENS",
        at: "2027-01-01T00:00:00.000Z",
        timeKnown: false,
        timeZone: "Europe/Vienna",
        gone: false,
      },
    ],
    conditions: [],
    reading: "READ",
    version: 2,
    fits: [
      {
        companyId: "company-1",
        fits: true,
        score: 87,
        because: "Open source tooling.",
        callVersion: 2,
      },
    ],
    ...overrides,
  };
}

const smallOnly = {
  id: "condition-size",
  number: "2.1",
  text: "Only micro and small companies.",
  appliesTo: "EVERYONE",
  gone: false,
  test: { fact: "SIZE", op: "AT_MOST", values: ["SMALL"] },
};

const inGroup = (group: string) => ({
  id: `condition-${group}`,
  number: "3.4",
  text: "One application per round.",
  appliesTo: "EVERYONE",
  gone: false,
  group,
});

const noEarlierAward = {
  id: "condition-award",
  number: "2.7",
  text: "No earlier grant from this programme.",
  appliesTo: "EVERYONE",
  gone: false,
  test: { fact: "EARLIER_AWARD", op: "NONE_OF", values: ["Open Tools"] },
};

function companyState(
  size: string,
  awards: unknown[] = [],
  fact: Record<string, unknown> = {
    confirmedBy: "0x1111111111111111111111111111111111111111",
  },
) {
  return {
    facts: [
      {
        id: "fact-size",
        key: "SIZE",
        value: size,
        year: null,
        confirmedBy: null,
        source: { kind: "PERSON", seenAt: "2027-01-01T00:00:00.000Z" },
        ...fact,
      },
    ],
    awards,
    signers: [],
    factsAskedAt: null,
  };
}

const reasons = (store: IRelationalDb<DB>) =>
  store
    .selectFrom("ruled_out")
    .selectAll()
    .orderBy("document_id")
    .orderBy("company_id")
    .orderBy("kind")
    .execute();

describe("GrantsIndex", () => {
  it("keeps one namespace per drive", () => {
    expect(GrantsIndex.getNamespace("drive-a")).toBe("GrantsIndex_drive_a");
    expect(GrantsIndex.getNamespace("drive-a")).not.toBe(
      GrantsIndex.getNamespace("drive-b"),
    );
  });

  it("writes a call's row, with its deadlines in order and no fit score", async () => {
    const { processor, store } = await createProcessor();

    await processor.onOperations([op("call-1", CALL_TYPE, callState())]);

    const [row] = await store.selectFrom("calls").selectAll().execute();
    expect(row).toMatchObject({
      document_id: "call-1",
      title: "Open Tools Round 3",
      funder: "Northwind Foundation",
      status: "OPEN",
      ai_rule: "DISCLOSE",
      reading: "READ",
      version: 2,
      amount_max: 50000,
    });
    expect(
      (JSON.parse(row.cut_offs) as { id: string }[]).map((each) => each.id),
    ).toEqual(["date-1", "date-2"]);
    expect(JSON.stringify(row)).not.toContain("87");
    expect(Object.keys(row)).not.toContain("score");
  });

  it("changes nothing when the same operation arrives twice", async () => {
    const { processor, store } = await createProcessor();
    const batch = [
      op("call-1", CALL_TYPE, callState({ conditions: [smallOnly] })),
      op("company-1", COMPANY_TYPE, companyState("MEDIUM")),
      op(
        "settings-1",
        SETTINGS_TYPE,
        { people: [] },
        { type: "RETRACT", input: { target: "action-9" }, index: 4 },
      ),
    ];

    await processor.onOperations(batch);
    const before = {
      calls: await store.selectFrom("calls").selectAll().execute(),
      reasons: await reasons(store),
      undos: await store.selectFrom("undos").selectAll().execute(),
    };
    await processor.onOperations(batch);

    expect({
      calls: await store.selectFrom("calls").selectAll().execute(),
      reasons: await reasons(store),
      undos: await store.selectFrom("undos").selectAll().execute(),
    }).toEqual(before);
    expect(before.reasons).toHaveLength(1);
    expect(before.undos).toHaveLength(1);
  });

  it("rules a call out for the company that fails a condition, and says which", async () => {
    const { processor, store } = await createProcessor();

    await processor.onOperations([
      op("company-small", COMPANY_TYPE, companyState("SMALL")),
      op("company-big", COMPANY_TYPE, companyState("LARGE")),
    ]);
    await processor.onOperations([
      op("call-1", CALL_TYPE, callState({ conditions: [smallOnly] })),
    ]);

    expect(await reasons(store)).toEqual([
      expect.objectContaining({
        document_id: "call-1",
        company_id: "company-big",
        kind: "FAILED_CONDITION",
        condition_id: "condition-size",
        condition_number: "2.1",
        fact_ids: '["fact-size"]',
      }),
    ]);
  });

  it("doesn't rule a company out on a size a model proposed until a person confirms it", async () => {
    const { processor, store } = await createProcessor();
    const proposed = { madeBy: "MODEL", confirmedBy: null };
    await processor.onOperations([
      op("call-1", CALL_TYPE, callState({ conditions: [smallOnly] })),
      op("company-1", COMPANY_TYPE, companyState("LARGE", [], proposed)),
      // An older fact says who made it through its source.
      op(
        "company-2",
        COMPANY_TYPE,
        companyState("LARGE", [], { source: { kind: "EVIDENCE" } }),
      ),
    ]);
    expect(await reasons(store)).toEqual([]);

    await processor.onOperations([
      op(
        "company-1",
        COMPANY_TYPE,
        companyState("LARGE", [], { ...proposed, confirmedBy: "0x2222" }),
      ),
    ]);
    expect(await reasons(store)).toEqual([
      expect.objectContaining({
        company_id: "company-1",
        kind: "FAILED_CONDITION",
      }),
    ]);
  });

  it("works a company's reasons out again when its facts change", async () => {
    const { processor, store } = await createProcessor();
    await processor.onOperations([
      op("call-1", CALL_TYPE, callState({ conditions: [smallOnly] })),
      op("company-1", COMPANY_TYPE, companyState("LARGE")),
    ]);
    expect(await reasons(store)).toHaveLength(1);

    await processor.onOperations([
      op("company-1", COMPANY_TYPE, companyState("SMALL")),
    ]);

    expect(await reasons(store)).toEqual([]);
  });

  it("rules a call out for a past award", async () => {
    const { processor, store } = await createProcessor();

    await processor.onOperations([
      op("call-1", CALL_TYPE, callState({ conditions: [noEarlierAward] })),
      op(
        "company-1",
        COMPANY_TYPE,
        companyState("SMALL", [
          { id: "award-1", programme: "Open Tools", project: "Ledger kit" },
        ]),
      ),
    ]);

    expect(await reasons(store)).toEqual([
      expect.objectContaining({
        kind: "PAST_AWARD",
        condition_id: "condition-award",
        condition_number: "2.7",
        award_ids: '["award-1"]',
      }),
    ]);
  });

  it("rules out the other call of a group once we apply to one, whatever order the documents arrive in", async () => {
    const { processor, store } = await createProcessor();

    await processor.onOperations([
      op("call-b", CALL_TYPE, callState({ conditions: [inGroup("round-3")] })),
      op("company-1", COMPANY_TYPE, companyState("SMALL")),
    ]);
    await processor.onOperations([
      op("application-1", APPLICATION_TYPE, {
        companyId: "company-1",
        callId: "call-a",
        stage: "PREPARING",
      }),
    ]);
    expect(await reasons(store)).toEqual([]);

    // The call we apply to arrives last, and brings the group with it.
    await processor.onOperations([
      op("call-a", CALL_TYPE, callState({ conditions: [inGroup("round-3")] })),
    ]);

    expect(await reasons(store)).toEqual([
      expect.objectContaining({
        document_id: "call-b",
        company_id: "company-1",
        kind: "SAME_GROUP",
        group_name: "round-3",
        other_call_id: "call-a",
        other_application_id: "application-1",
      }),
    ]);

    // Moving the application to another company frees the first one.
    await processor.onOperations([
      op("application-1", APPLICATION_TYPE, {
        companyId: "company-2",
        callId: "call-a",
        stage: "PREPARING",
      }),
    ]);
    expect(await reasons(store)).toEqual([]);
  });

  it("deletes a deleted document's rows, and what it ruled out", async () => {
    const { processor, store } = await createProcessor();
    await processor.onOperations([
      op(
        "call-a",
        CALL_TYPE,
        callState({ conditions: [inGroup("g"), smallOnly] }),
      ),
      op("call-b", CALL_TYPE, callState({ conditions: [inGroup("g")] })),
      op("company-1", COMPANY_TYPE, companyState("LARGE")),
      op("application-1", APPLICATION_TYPE, {
        companyId: "company-1",
        callId: "call-a",
        stage: "SUBMITTED",
      }),
      op("source-1", SOURCE_TYPE, { gives: "CALLS", active: true }),
    ]);
    expect(await reasons(store)).toHaveLength(2);

    // The application goes: the other call of the group is open again.
    await processor.onOperations([gone("application-1", APPLICATION_TYPE)]);
    expect(await reasons(store)).toEqual([
      expect.objectContaining({
        document_id: "call-a",
        kind: "FAILED_CONDITION",
      }),
    ]);

    await processor.onOperations([
      gone("call-a", CALL_TYPE),
      gone("source-1", SOURCE_TYPE),
    ]);
    expect(await reasons(store)).toEqual([]);
    expect(
      (await store.selectFrom("calls").select("document_id").execute()).map(
        (row) => row.document_id,
      ),
    ).toEqual(["call-b"]);
    expect(await store.selectFrom("sources").selectAll().execute()).toEqual([]);
  });

  it("deletes a deleted company's reasons", async () => {
    const { processor, store } = await createProcessor();
    await processor.onOperations([
      op("call-1", CALL_TYPE, callState({ conditions: [smallOnly] })),
      op("company-1", COMPANY_TYPE, companyState("LARGE")),
    ]);

    await processor.onOperations([
      testOperation({
        documentId: "company-1",
        documentType: COMPANY_TYPE,
        type: "PURGE_DOCUMENT",
        scope: "document",
      }),
    ]);

    expect(await reasons(store)).toEqual([]);
    expect(await store.selectFrom("companies").selectAll().execute()).toEqual(
      [],
    );
  });

  it("shows an empty source as failed, and a paused one as not", async () => {
    const { processor, store } = await createProcessor();
    const { actions, reducer, utils } = GrantSource;
    let document = utils.createDocument();
    document = reducer(
      document,
      actions.setSource({
        title: "Northwind open calls",
        url: "https://northwind.example/calls",
        reader: "WEB_PAGE",
        gives: "CALLS",
      }),
    );
    document = reducer(
      document,
      actions.recordCheck({
        at: "2027-03-01T06:00:00.000Z",
        count: 0,
        problem: "EMPTY",
      }),
    );

    await processor.onOperations(
      operationsWithContext(document).map((entry) => ({
        ...entry,
        context: {
          ...entry.context,
          resultingState: JSON.stringify(document.state),
        },
      })),
    );
    await processor.onOperations([
      op("source-paused", SOURCE_TYPE, {
        gives: "CALLS",
        active: false,
        problem: "UNREACHABLE",
      }),
    ]);

    const rows = await store
      .selectFrom("sources")
      .select(["document_id", "problem", "failed", "last_check_at"])
      .orderBy("failed", "desc")
      .execute();
    expect(rows).toEqual([
      {
        document_id: document.header.id,
        problem: "EMPTY",
        failed: true,
        last_check_at: "2027-03-01T06:00:00.000Z",
      },
      {
        document_id: "source-paused",
        problem: "UNREACHABLE",
        failed: false,
        last_check_at: null,
      },
    ]);
  });

  it("indexes a call made by the model's own reducer", async () => {
    const { processor, store } = await createProcessor();
    const { actions, reducer, utils } = GrantCall;
    const document = reducer(
      utils.createDocument(),
      actions.setCallDate({
        id: "date-1",
        kind: "CUT_OFF",
        at: "2027-06-01T15:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Vienna",
        gone: false,
      }),
    );

    await processor.onOperations(
      operationsWithContext(document).map((entry) => ({
        ...entry,
        context: {
          ...entry.context,
          resultingState: JSON.stringify(document.state),
        },
      })),
    );

    const [row] = await store.selectFrom("calls").selectAll().execute();
    expect(row.document_id).toBe(document.header.id);
    expect(row.ai_rule).toBe("NOT_STATED");
    expect(JSON.parse(row.cut_offs)).toEqual([
      {
        id: "date-1",
        at: "2027-06-01T15:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Vienna",
      },
    ]);
  });

  it("records an undo on an application, evidence or the settings, with who signed it", async () => {
    const { processor, store } = await createProcessor();
    const signed = (entry: OperationWithContext): OperationWithContext => ({
      ...entry,
      operation: {
        ...entry.operation,
        action: {
          ...entry.operation.action,
          context: {
            signer: {
              user: {
                address: "0x2222222222222222222222222222222222222222",
                networkId: "eip155",
                chainId: 1,
              },
              app: { name: "Connect", key: "did:key:test" },
              signatures: [],
            },
          },
        },
      },
    });

    await processor.onOperations([
      signed(
        op(
          "application-1",
          APPLICATION_TYPE,
          { stage: "CONSIDERING" },
          { type: "RETRACT", input: { target: "action-7" }, index: 12 },
        ),
      ),
      // A replay can come without the state. The undo is still recorded.
      op("evidence-1", EVIDENCE_TYPE, undefined, {
        type: "UNDO",
        input: { count: 1 },
        index: 3,
      }),
      // A call isn't watched for undos: nobody's decision lives there.
      op("call-1", CALL_TYPE, callState(), { type: "RETRACT", index: 5 }),
    ]);

    expect(
      await store
        .selectFrom("undos")
        .selectAll()
        .orderBy("document_id")
        .execute(),
    ).toEqual([
      {
        document_id: "application-1",
        scope: "global",
        op_index: 12,
        document_type: APPLICATION_TYPE,
        action_type: "RETRACT",
        target: "action-7",
        by_address: "0x2222222222222222222222222222222222222222",
        at: "2027-03-01T09:00:00.000Z",
      },
      {
        document_id: "evidence-1",
        scope: "global",
        op_index: 3,
        document_type: EVIDENCE_TYPE,
        action_type: "UNDO",
        target: null,
        by_address: null,
        at: "2027-03-01T09:00:00.000Z",
      },
    ]);
  });

  it("drops the index when the Grant calls drive is deleted", async () => {
    const { processor, store } = await createProcessor();
    await processor.onOperations([op("call-1", CALL_TYPE, callState())]);

    await processor.onOperations([
      gone(callsDrive, "powerhouse/document-drive"),
    ]);

    await expect(
      store.selectFrom("calls").selectAll().execute(),
    ).rejects.toThrow();
    expect(processor.lastFailure).toBeNull();
  });

  it("never throws: a state it can't read is noted and the rest is indexed", async () => {
    const { processor, store } = await createProcessor();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = op("call-broken", CALL_TYPE, callState());
    broken.context.resultingState = "{not json";

    await expect(
      processor.onOperations([
        broken,
        op("call-empty", CALL_TYPE, undefined),
        op("call-1", CALL_TYPE, callState()),
      ]),
    ).resolves.toBeUndefined();

    expect(processor.lastFailure).toContain("call-broken");
    expect(error).toHaveBeenCalledOnce();
    expect(
      (await store.selectFrom("calls").select("document_id").execute()).map(
        (row) => row.document_id,
      ),
    ).toEqual(["call-1"]);
  });

  it("never throws when the database fails", async () => {
    const { processor } = await createProcessor();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await db?.destroy();

    await expect(
      processor.onOperations([
        gone("call-1", CALL_TYPE),
        op("call-1", CALL_TYPE, callState()),
      ]),
    ).resolves.toBeUndefined();

    expect(processor.lastFailure).toContain("a batch of operations");
    expect(error).toHaveBeenCalled();
    db = createTestRelationalDb();
  });
});

describe("grantsIndexFactoryBuilder", () => {
  const header = (id: string, slug: string, preferredEditor?: string) =>
    ({
      id,
      slug,
      name: slug,
      ...(preferredEditor === undefined ? {} : { meta: { preferredEditor } }),
    }) as never;

  it("builds a processor for every Grant Management drive, whatever its slug, and none for another drive", async () => {
    db = createTestRelationalDb();
    const factory = await grantsIndexFactoryBuilder({
      relationalDb: db,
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
    expect(records[0].processor).toBeInstanceOf(GrantsIndex);
    expect((records[0].processor as GrantsIndex).namespace).toBe(
      GrantsIndex.getNamespace("drive-a"),
    );
    expect(records[0].filter.documentType).toEqual([
      CALL_TYPE,
      SOURCE_TYPE,
      COMPANY_TYPE,
      APPLICATION_TYPE,
      EVIDENCE_TYPE,
      SETTINGS_TYPE,
    ]);
  });

  it("gives two Grant Management drives a namespace each, and deleting one leaves the other", async () => {
    db = createTestRelationalDb();
    const factory = await grantsIndexFactoryBuilder({
      relationalDb: db,
    } as never);
    const [a] = await factory(
      header("drive-a", "northwind-grants", "grant-management"),
      "switchboard",
    );
    const [b] = await factory(
      header("drive-b", "contoso-grants", "grant-management"),
      "switchboard",
    );
    const first = a.processor as GrantsIndex;
    const second = b.processor as GrantsIndex;
    expect(first.namespace).not.toBe(second.namespace);

    await first.onOperations([op("call-a", CALL_TYPE, callState())]);
    await second.onOperations([op("call-b", CALL_TYPE, callState())]);
    const callsOf = (driveId: string) =>
      GrantsIndex.query(driveId, db as IRelationalDb)
        .selectFrom("calls")
        .select("document_id")
        .execute();
    expect(await callsOf("drive-a")).toEqual([{ document_id: "call-a" }]);
    expect(await callsOf("drive-b")).toEqual([{ document_id: "call-b" }]);

    await first.onOperations([gone("drive-a", "powerhouse/document-drive")]);

    await expect(callsOf("drive-a")).rejects.toThrow();
    expect(await callsOf("drive-b")).toEqual([{ document_id: "call-b" }]);
    expect(second.lastFailure).toBeNull();
  });
});
