import { ForbiddenError } from "@powerhousedao/reactor-api";
import type { IRelationalDb } from "@powerhousedao/shared/processors";
import {
  createTestRelationalDb,
  testOperation,
} from "@powerhousedao/shared/processors/testing";
import type { OperationWithContext } from "document-model";
import { buildASTSchema, parse, validate, visit } from "graphql";
import { GrantCall } from "../../document-models/grant-call/index.js";
import { GrantSource } from "../../document-models/grant-source/index.js";
import { GRANTS_NOW_QUERY } from "../../editors/grant-management/lib/grants-types.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GrantsFiles } from "../../processors/grants-files/processor.js";
import type { DB as FilesDB } from "../../processors/grants-files/schema.js";
import { EVIDENCE_FILE_ID } from "../../processors/grants-files/work.js";
import { GrantsIndex } from "../../processors/grants-index/processor.js";
import type { DB as IndexDB } from "../../processors/grants-index/schema.js";
import type { GrantsHost, HostDocument } from "./host.js";
import { GrantsSubgraph } from "./index.js";
import {
  callRows,
  pageRow,
  ruledOutRows,
  sourceRows,
  undoRows,
  type Readable,
} from "./queries.js";
import {
  grantsCall,
  grantsCalls,
  grantsLessons,
  grantsNow,
  grantsPage,
  grantsSources,
} from "./resolvers.js";

const CALL = "grant-management/call";
const SOURCE = "grant-management/source";
const COMPANY = "grant-management/company";
const APPLICATION = "grant-management/application";
const EVIDENCE = "grant-management/evidence";
const SETTINGS = "grant-management/settings";

const NOW = "2027-03-10T09:00:00.000Z";
const DRIVE = "drive-northwind";
const ADA = "0x1111111111111111111111111111111111111111";

let db: IRelationalDb | undefined;

afterEach(async () => {
  await db?.destroy();
  db = undefined;
});

/** A server in memory: the two processors' tables, documents, drives and who may read what. */
async function createWorld() {
  db = createTestRelationalDb();
  const indexStore = await db.createNamespace<IndexDB>(
    GrantsIndex.getNamespace(DRIVE),
  );
  const index = new GrantsIndex("GrantsIndex", {}, indexStore, DRIVE);
  await index.initAndUpgrade();
  const filesStore = await db.createNamespace<FilesDB>(
    GrantsFiles.getNamespace(DRIVE),
  );
  const files = new GrantsFiles("GrantsFiles", {}, filesStore, DRIVE);
  files.ports = { now: () => NOW } as never;
  await files.initAndUpgrade();

  const documents = new Map<string, HostDocument>();
  const drives = new Map<string, { id: string; documentType: string }[]>([
    [DRIVE, []],
  ]);
  const settingsOf = new Map<string, string[]>();
  const powerBdLinks = new Map<string, string>();
  const missingJobs: string[] = [];
  const hidden = new Set<string>();
  const asked: string[] = [];
  const pending: OperationWithContext[] = [];
  let index_ = 0;

  const canRead = (id: string) => !hidden.has(id);
  const readable: Readable = (query, column) =>
    hidden.size === 0 ? query : query.where(column, "not in", [...hidden]);
  /** The readable rows of one drive's own files, as the server narrows them. None for an empty drive. */
  const inDrive = (driveId: string): Readable | null => {
    const ids = (drives.get(driveId) ?? []).map((file) => file.id);
    if (ids.length === 0) return null;
    return (query, column) => readable(query.where(column, "in", ids), column);
  };
  const indexOf = (driveId: string) =>
    GrantsIndex.query(driveId, db as IRelationalDb);
  /** The drive that lists a document, as the server finds it for a page. */
  const ownerOf = (documentId: string) =>
    [...drives].find(([, listed]) =>
      listed.some((file) => file.id === documentId),
    )?.[0];

  const host: GrantsHost = {
    now: () => NOW,
    assertCanRead: (identifier) => {
      asked.push(identifier);
      const known = drives.has(identifier) || documents.has(identifier);
      // A missing document and a forbidden one give the same answer.
      return known && canRead(identifier)
        ? Promise.resolve(identifier)
        : Promise.reject(new ForbiddenError("to read the document"));
    },
    driveFiles: (driveId) => Promise.resolve(drives.get(driveId) ?? []),
    documents: (ids) =>
      Promise.resolve(
        ids.flatMap((id) => {
          const found = documents.get(id);
          return found !== undefined && canRead(id) ? [found] : [];
        }),
      ),
    documentsIn: (driveId, ids) =>
      host.documents(
        ids.filter((id) =>
          (drives.get(driveId) ?? []).some((file) => file.id === id),
        ),
      ),
    callRows: async (driveId, ids) => {
      const scoped = inDrive(driveId);
      return scoped ? callRows(indexOf(driveId), scoped, ids) : [];
    },
    ruledOutRows: async (driveId, companyIds, callId) => {
      const scoped = inDrive(driveId);
      return scoped
        ? ruledOutRows(indexOf(driveId), scoped, companyIds, callId)
        : [];
    },
    sourceRows: async (driveId) => {
      const scoped = inDrive(driveId);
      return scoped ? sourceRows(indexOf(driveId), scoped) : [];
    },
    undoRows: async (driveId, documentIds) => {
      const scoped = inDrive(driveId);
      return scoped ? undoRows(indexOf(driveId), scoped, documentIds) : [];
    },
    page: async (documentId, fileId, page) => {
      const owner = ownerOf(documentId);
      return owner === undefined
        ? null
        : pageRow(
            GrantsFiles.query(owner, db as IRelationalDb),
            documentId,
            fileId,
            page,
          );
    },
    settingsFor: (documentId) =>
      Promise.resolve(
        ownerOf(documentId) === undefined
          ? null
          : (settingsOf.get(documentId) ?? []).flatMap((id) => {
              const found = documents.get(id);
              return found === undefined ? [] : [found.state as never];
            }),
      ),
    powerBdUrl: (documentId) =>
      Promise.resolve(powerBdLinks.get(documentId) ?? null),
    missingJobs: () => Promise.resolve([...missingJobs]),
    outdatedJobs: () => Promise.resolve(null),
    jobsSummary: () =>
      Promise.resolve({
        known: true,
        planned: 10,
        running: 10 - missingJobs.length,
        studios: [{ slug: "workflows", name: "Workflows" }],
        needs: [],
        runtime: "RUNNING",
        problems: [],
      }),
  };

  /** Stores a document, lists it in a drive, and queues it for the index. */
  function put(
    id: string,
    documentType: string,
    state: Record<string, unknown>,
    driveId: string | null = DRIVE,
  ) {
    documents.set(id, { id, documentType, state });
    if (driveId !== null) {
      const listed = drives.get(driveId) ?? [];
      if (!listed.some((file) => file.id === id)) {
        drives.set(driveId, [...listed, { id, documentType }]);
      }
    }
    index_ += 1;
    const entry = testOperation({
      documentId: id,
      documentType,
      type: "SOME_OPERATION",
      index: index_,
      timestampUtcMs: NOW,
    });
    pending.push({
      ...entry,
      context: {
        ...entry.context,
        resultingState: JSON.stringify({ global: state }),
      },
    });
  }

  async function indexed() {
    await index.onOperations(pending.splice(0));
    expect(index.lastFailure).toBeNull();
  }

  return {
    host,
    put,
    indexed,
    index,
    files,
    hidden,
    asked,
    settingsOf,
    powerBdLinks,
    missingJobs,
    documents,
    drives,
  };
}

type World = Awaited<ReturnType<typeof createWorld>>;

function callState(overrides: Record<string, unknown> = {}) {
  return {
    title: "Open Tools Round 3",
    funder: "Northwind Foundation",
    programme: "Open Tools",
    url: "https://northwind.example/calls/open-tools-3",
    summary: "Money for open source tools.",
    status: "OPEN",
    rolling: false,
    currency: "EUR",
    amountMax: 50000,
    aiRule: { rule: "ALLOWED" },
    dates: [
      {
        id: "date-1",
        kind: "CUT_OFF",
        at: "2027-06-01T15:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Vienna",
        gone: false,
      },
    ],
    conditions: [],
    requirements: [
      {
        id: "requirement-1",
        number: "5.1",
        text: "Describe the work plan.",
        kind: "ANSWER",
      },
    ],
    criteria: [{ id: "criterion-1", number: "A", name: "Impact" }],
    reading: "READ",
    version: 1,
    fits: [],
    pastAwards: [],
    ...overrides,
  };
}

function applicationState(overrides: Record<string, unknown> = {}) {
  return {
    callId: "call-1",
    companyId: "company-1",
    stage: "CONSIDERING",
    suggestion: null,
    cutOff: null,
    decideBy: null,
    decision: null,
    missedWhy: null,
    rows: [],
    submission: null,
    requests: [],
    proposedResult: null,
    result: null,
    lessons: [],
    ...overrides,
  };
}

const smallOnly = {
  id: "condition-size",
  number: "2.1",
  appliesTo: "EVERYONE",
  gone: false,
  test: { fact: "SIZE", op: "AT_MOST", values: ["SMALL"] },
};

const company = (size: string) => ({
  facts: [{ id: "fact-size", key: "SIZE", value: size, confirmedBy: ADA }],
  awards: [],
  factsAskedAt: null,
});

/** The two calls and the two companies most tests start from. */
async function seed(world: World) {
  world.put("company-1", COMPANY, company("LARGE"));
  world.put("call-1", CALL, callState());
  world.put(
    "call-2",
    CALL,
    callState({
      title: "Small Makers Fund",
      funder: "Harbour Trust",
      programme: "Small Makers",
      summary: "For micro and small companies.",
      conditions: [smallOnly],
      dates: [
        {
          id: "date-1",
          kind: "CUT_OFF",
          at: "2027-04-15T10:00:00.000Z",
          timeKnown: true,
          timeZone: "Europe/Ljubljana",
          gone: false,
        },
      ],
    }),
  );
  await world.indexed();
}

describe("grantsNow", () => {
  it("lists what needs a person, in the order of the specification", async () => {
    const world = await createWorld();
    await seed(world);
    world.put(
      "call-1",
      CALL,
      callState({
        fits: [
          {
            companyId: "company-1",
            fits: true,
            score: 91,
            because: "x",
            callVersion: 1,
          },
        ],
      }),
    );
    world.put(
      "call-2",
      CALL,
      callState({
        title: "Small Makers Fund",
        fits: [
          {
            companyId: "company-1",
            fits: true,
            score: 97,
            because: "x",
            callVersion: 1,
          },
        ],
      }),
    );
    world.put(
      "application-answering",
      APPLICATION,
      applicationState({
        stage: "ANSWERING",
        requests: [
          {
            id: "request-1",
            dueAt: "2027-03-20T12:00:00.000Z",
            timeZone: "Europe/Vienna",
            text: "Send the missing offer.",
            answeredAt: null,
          },
        ],
      }),
    );
    world.put(
      "application-overdue",
      APPLICATION,
      applicationState({ decideBy: "2027-03-01T00:00:00.000Z" }),
    );
    world.put(
      "application-suggested-lower",
      APPLICATION,
      applicationState({
        suggestion: { on: "2027-03-09T00:00:00.000Z", because: "Fits." },
      }),
    );
    world.put(
      "application-suggested-higher",
      APPLICATION,
      applicationState({
        callId: "call-2",
        suggestion: { on: "2027-03-08T00:00:00.000Z", because: "Fits well." },
      }),
    );
    world.put("source-empty", SOURCE, {
      title: "Harbour Trust news",
      gives: "CALLS",
      active: true,
      reader: "WEB_PAGE",
      lastCheckAt: "2027-03-10T06:00:00.000Z",
      problem: "EMPTY",
    });
    world.put("settings-1", SETTINGS, {
      people: [],
      approvedTopics: [],
      keptFromModels: [],
      monthlyLimitEur: 100,
      spending: [{ month: "2027-03", eur: 100 }],
    });
    world.put("evidence-1", EVIDENCE, {
      title: "Tax certificate",
      personal: false,
      validUntil: "2027-03-20T00:00:00.000Z",
    });
    await world.indexed();
    await world.index.onOperations([
      testOperation({
        documentId: "settings-1",
        documentType: SETTINGS,
        type: "RETRACT",
        input: { target: "action-3" },
        index: 99,
        timestampUtcMs: "2027-03-09T10:00:00.000Z",
      }),
    ]);

    const result = await grantsNow(world.host, { driveId: DRIVE });

    expect(result.now).toBe(NOW);
    expect(
      result.items.map((item) => `${item.kind} ${item.documentId}`),
    ).toEqual([
      "FUNDER_REQUEST application-answering",
      "DECISION_OVERDUE application-overdue",
      "EVIDENCE_EXPIRING evidence-1",
      // The better fit first, though it was suggested earlier.
      "SUGGESTION application-suggested-higher",
      "SUGGESTION application-suggested-lower",
      "SOURCE_FAILED source-empty",
      "AI_LIMIT_REACHED settings-1",
      "UNDO settings-1",
    ]);
    expect(result.items[0]).toMatchObject({
      title: "Open Tools Round 3",
      text: "Send the missing offer.",
      daysLeft: 10,
    });
    expect(result.items.at(-1)).toMatchObject({ what: "RETRACT" });
    // A fit score never leaves the server.
    expect(JSON.stringify(result)).not.toMatch(/score|91|97/);
  });

  it("shows an empty source as failed", async () => {
    const world = await createWorld();
    world.put("source-1", SOURCE, {
      title: "Northwind open calls",
      gives: "CALLS",
      active: true,
      reader: "WEB_PAGE",
      lastCheckAt: "2027-03-10T06:00:00.000Z",
      lastGoodAt: "2027-03-08T06:00:00.000Z",
      problem: "EMPTY",
    });
    await world.indexed();

    const { items } = await grantsNow(world.host, { driveId: DRIVE });

    expect(items).toEqual([
      expect.objectContaining({
        kind: "SOURCE_FAILED",
        what: "EMPTY",
        title: "Northwind open calls",
        at: "2027-03-08T06:00:00.000Z",
      }),
    ]);
  });

  it("says why AI jobs stopped, and which workflows the server lacks", async () => {
    const world = await createWorld();
    world.put("settings-1", SETTINGS, {
      people: [],
      keptFromModels: [],
      approvedTopics: [],
      monthlyLimitEur: 100,
      spending: [],
      modelProblem: {
        why: "KEY_REFUSED",
        status: 401,
        at: "2027-03-10T08:30:00.000Z",
      },
    });
    world.missingJobs.push("Grants: read call, when asked", "Grants: draft");
    await world.indexed();

    const { items, jobs } = await grantsNow(world.host, { driveId: DRIVE });

    expect(jobs).toEqual({
      known: true,
      planned: 10,
      running: 8,
      studios: [{ slug: "workflows", name: "Workflows" }],
      needs: [],
      runtime: "RUNNING",
      problems: [],
    });
    expect(items).toEqual([
      expect.objectContaining({
        kind: "AI_NOT_WORKING",
        what: "KEY_REFUSED",
        at: "2027-03-10T08:30:00.000Z",
        documentId: "settings-1",
      }),
      expect.objectContaining({
        kind: "JOBS_NOT_SET_UP",
        count: 2,
        text: "Grants: read call, when asked\nGrants: draft",
      }),
    ]);
  });

  it("refuses a caller who may not read the drive, before it reads anything", async () => {
    const world = await createWorld();
    await seed(world);
    world.hidden.add(DRIVE);

    await expect(grantsNow(world.host, { driveId: DRIVE })).rejects.toThrow(
      /Forbidden/,
    );
    await expect(
      grantsNow(world.host, { driveId: "no-such-drive" }),
    ).rejects.toThrow(/Forbidden/);
    expect(world.asked).toEqual([DRIVE, "no-such-drive"]);
  });

  it("leaves out what the caller may not read inside a drive they may read", async () => {
    const world = await createWorld();
    await seed(world);
    world.put(
      "application-secret",
      APPLICATION,
      applicationState({ decideBy: "2027-03-01T00:00:00.000Z" }),
    );
    world.put("source-broken", SOURCE, {
      gives: "CALLS",
      active: true,
      problem: "UNREACHABLE",
    });
    await world.indexed();
    expect(
      (await grantsNow(world.host, { driveId: DRIVE })).items,
    ).toHaveLength(2);

    world.hidden.add("application-secret").add("source-broken");

    expect((await grantsNow(world.host, { driveId: DRIVE })).items).toEqual([]);
  });
});

describe("grantsCalls", () => {
  it("lists open calls by deadline and leaves out what is ruled out for every company", async () => {
    const world = await createWorld();
    await seed(world);
    world.put("application-1", APPLICATION, applicationState());
    await world.indexed();

    const open = await grantsCalls(world.host, { driveId: DRIVE });
    expect(open.map((call) => call.id)).toEqual(["call-1"]);
    expect(open[0]).toMatchObject({
      title: "Open Tools Round 3",
      cutOff: "2027-06-01T15:00:00.000Z",
      timeZone: "Europe/Vienna",
      daysLeft: 83,
      aiRule: "ALLOWED",
      ruledOut: [],
      applicationIds: ["application-1"],
    });

    const ruledOut = await grantsCalls(world.host, {
      driveId: DRIVE,
      show: "RULED_OUT",
    });
    expect(ruledOut.map((call) => call.id)).toEqual(["call-2"]);
    expect(ruledOut[0].ruledOut).toEqual([
      {
        callId: "call-2",
        companyId: "company-1",
        kind: "FAILED_CONDITION",
        conditionId: "condition-size",
        conditionNumber: "2.1",
        group: null,
        otherCallId: null,
        otherApplicationId: null,
        awardIds: [],
        factIds: ["fact-size"],
      },
    ]);
  });

  it("keeps a call open while one company of the drive can still apply, finds by text and stops at the limit", async () => {
    const world = await createWorld();
    await seed(world);
    world.put("company-2", COMPANY, company("SMALL"));
    await world.indexed();

    const all = await grantsCalls(world.host, { driveId: DRIVE });
    expect(all.map((call) => call.id)).toEqual(["call-2", "call-1"]);
    expect(all[0].ruledOut.map((each) => each.companyId)).toEqual([
      "company-1",
    ]);

    expect(
      (
        await grantsCalls(world.host, { driveId: DRIVE, text: "harbour small" })
      ).map((call) => call.id),
    ).toEqual(["call-2"]);
    expect(
      await grantsCalls(world.host, { driveId: DRIVE, limit: 1 }),
    ).toHaveLength(1);
    expect(JSON.stringify(all)).not.toContain("score");
  });

  it("lists the calls that are over when asked, and keeps them out of the open list", async () => {
    const world = await createWorld();
    await seed(world);
    world.put(
      "call-3",
      CALL,
      callState({ title: "Closed Round", status: "CLOSED" }),
    );
    await world.indexed();

    const open = await grantsCalls(world.host, { driveId: DRIVE });
    expect(open.map((call) => call.id)).not.toContain("call-3");
    const closed = await grantsCalls(world.host, {
      driveId: DRIVE,
      show: "CLOSED",
    });
    expect(closed.map((call) => call.id)).toEqual(["call-3"]);
  });

  it("gives no calls to a caller who may not read them", async () => {
    const world = await createWorld();
    await seed(world);
    world.hidden.add("call-1").add("call-2");

    expect(await grantsCalls(world.host, { driveId: DRIVE })).toEqual([]);
    expect(
      await grantsCalls(world.host, { driveId: DRIVE, show: "RULED_OUT" }),
    ).toEqual([]);

    world.hidden.add(DRIVE);
    await expect(grantsCalls(world.host, { driveId: DRIVE })).rejects.toThrow(
      /Forbidden/,
    );
  });

  it("answers with nothing before the index has its tables", async () => {
    const world = await createWorld();
    world.put("company-1", COMPANY, company("SMALL"));
    await world.index.onOperations([
      testOperation({
        documentId: DRIVE,
        documentType: "powerhouse/document-drive",
        type: "DELETE_DOCUMENT",
        scope: "document",
      }),
    ]);

    expect(await grantsCalls(world.host, { driveId: DRIVE })).toEqual([]);
    expect(await grantsSources(world.host, { driveId: DRIVE })).toEqual([]);
    expect((await grantsNow(world.host, { driveId: DRIVE })).items).toEqual([]);
  });
});

describe("grantsCall", () => {
  it("returns the call without any score, its past awards and our earlier decisions on the programme", async () => {
    const world = await createWorld();
    await seed(world);
    world.put(
      "call-1",
      CALL,
      callState({
        fits: [
          {
            companyId: "company-1",
            fits: true,
            score: 91,
            because: "Open source tooling.",
            callVersion: 1,
          },
          {
            companyId: "company-elsewhere",
            fits: false,
            score: 12,
            because: "Too large.",
            callVersion: 1,
          },
        ],
        pastAwards: [
          {
            id: "past-1",
            company: "Tidewater Labs",
            project: "Mesh sync",
            amount: 40000,
            year: 2026,
            url: "https://northwind.example/winners-2026",
          },
        ],
      }),
    );
    world.put("call-old", CALL, callState({ title: "Open Tools Round 2" }));
    world.put(
      "application-old",
      APPLICATION,
      applicationState({
        callId: "call-old",
        stage: "DECIDED",
        decision: {
          go: true,
          reason: "A good match.",
          at: "2026-02-01T10:00:00.000Z",
        },
        submission: { at: "2026-04-01T10:00:00.000Z" },
        result: {
          funded: false,
          reason: "BELOW_THRESHOLD",
          decidedOn: "2026-07-01T00:00:00.000Z",
        },
      }),
    );
    world.put("application-now", APPLICATION, applicationState());
    world.powerBdLinks.set(
      "call-1",
      "https://connect.example/d/powerhouse/opp-1",
    );
    await world.indexed();

    const call = await grantsCall(world.host, {
      driveId: DRIVE,
      callId: "call-1",
    });

    expect(call?.row).toMatchObject({
      id: "call-1",
      cutOff: "2027-06-01T15:00:00.000Z",
      applicationIds: ["application-now"],
    });
    expect(call?.fits).toEqual([
      {
        companyId: "company-1",
        fits: true,
        because: "Open source tooling.",
        callVersion: 1,
      },
    ]);
    expect(call?.pastAwards).toEqual([
      {
        id: "past-1",
        company: "Tidewater Labs",
        project: "Mesh sync",
        amount: 40000,
        year: 2026,
        url: "https://northwind.example/winners-2026",
        page: null,
      },
    ]);
    expect(call?.earlierDecisions).toEqual([
      expect.objectContaining({
        applicationId: "application-old",
        callId: "call-old",
        callTitle: "Open Tools Round 2",
        go: true,
        funded: false,
        resultReason: "BELOW_THRESHOLD",
      }),
    ]);
    expect(call?.state).toMatchObject({
      requirements: [{ id: "requirement-1" }],
    });
    expect(call?.powerBdUrl).toBe("https://connect.example/d/powerhouse/opp-1");
    expect(JSON.stringify(call)).not.toMatch(/score|91|12,/);
  });

  it("says why the call is ruled out for the drive's companies", async () => {
    const world = await createWorld();
    await seed(world);

    const call = await grantsCall(world.host, {
      driveId: DRIVE,
      callId: "call-2",
    });

    expect(call?.row.ruledOut).toEqual([
      expect.objectContaining({
        kind: "FAILED_CONDITION",
        companyId: "company-1",
      }),
    ]);
  });

  it("refuses a caller who may not read the call, and answers nothing for a document that isn't a call", async () => {
    const world = await createWorld();
    await seed(world);

    expect(
      await grantsCall(world.host, { driveId: DRIVE, callId: "company-1" }),
    ).toBeNull();

    world.hidden.add("call-1");
    await expect(
      grantsCall(world.host, { driveId: DRIVE, callId: "call-1" }),
    ).rejects.toThrow(/Forbidden/);
  });

  it("answers nothing for a call of another drive", async () => {
    const world = await createWorld();
    await seed(world);
    world.put("call-harbour", CALL, callState(), "drive-harbour");
    await world.indexed();

    expect(
      await grantsCall(world.host, { driveId: DRIVE, callId: "call-harbour" }),
    ).toBeNull();
    expect(
      await grantsCall(world.host, {
        driveId: "drive-harbour",
        callId: "call-harbour",
      }),
    ).toMatchObject({ id: "call-harbour" });
  });
});

describe("grantsPage", () => {
  async function withPages(world: World) {
    world.put("call-1", CALL, callState());
    world.put("evidence-1", EVIDENCE, {
      kind: "REGISTER_EXTRACT",
      confidential: true,
      personal: false,
    });
    world.put("settings-1", SETTINGS, {
      approvedTopics: [],
      keptFromModels: [],
    });
    world.settingsOf.set("evidence-1", ["settings-1"]);
    await world.files.savePages({
      documentId: "call-1",
      fileId: "file-guide",
      ref: "attachment://v1:aa",
      kind: "PDF",
      pages: ["Who may apply", "What to send"],
      problem: null,
      askedAt: NOW,
    });
    await world.files.savePages({
      documentId: "evidence-1",
      fileId: EVIDENCE_FILE_ID,
      ref: "attachment://v1:bb",
      kind: "PDF",
      pages: ["Registered 2019"],
      problem: null,
      askedAt: NOW,
    });
  }

  it("serves a page of a call's file and of an evidence file", async () => {
    const world = await createWorld();
    await withPages(world);

    expect(
      await grantsPage(world.host, {
        documentId: "call-1",
        fileId: "file-guide",
        page: 2,
      }),
    ).toEqual({
      documentId: "call-1",
      fileId: "file-guide",
      page: 2,
      pages: 2,
      text: "What to send",
    });
    // A person who may read the document reads its pages, confidential or not.
    expect(
      await grantsPage(world.host, { documentId: "evidence-1", page: 1 }),
    ).toEqual({
      documentId: "evidence-1",
      fileId: EVIDENCE_FILE_ID,
      page: 1,
      pages: 1,
      text: "Registered 2019",
    });
    // A call's file may go to a model.
    expect(
      await grantsPage(world.host, {
        documentId: "call-1",
        fileId: "file-guide",
        page: 1,
        forModel: true,
      }),
    ).toMatchObject({ text: "Who may apply" });
  });

  it("answers nothing for a page, a file or a kind of document that has no pages", async () => {
    const world = await createWorld();
    await withPages(world);

    expect(
      await grantsPage(world.host, {
        documentId: "call-1",
        fileId: "file-guide",
        page: 3,
      }),
    ).toBeNull();
    expect(
      await grantsPage(world.host, { documentId: "call-1", page: 1 }),
    ).toBeNull();
    expect(
      await grantsPage(world.host, { documentId: "settings-1", page: 1 }),
    ).toBeNull();
    world.documents.delete("call-1");
    world.drives.set("call-1", []);
    expect(
      await grantsPage(world.host, {
        documentId: "call-1",
        fileId: "file-guide",
        page: 1,
      }),
    ).toBeNull();
  });

  it("serves no page of a document that no drive holds, to a person or a model", async () => {
    const world = await createWorld();
    await withPages(world);
    world.put(
      "evidence-loose",
      EVIDENCE,
      { kind: "ACCOUNTS", confidential: false, personal: false },
      null,
    );
    await world.files.savePages({
      documentId: "evidence-loose",
      fileId: EVIDENCE_FILE_ID,
      ref: "attachment://v1:cc",
      kind: "PDF",
      pages: ["Turnover 2026"],
      problem: null,
      askedAt: NOW,
    });

    expect(
      await grantsPage(world.host, { documentId: "evidence-loose", page: 1 }),
    ).toBeNull();
    expect(
      await grantsPage(world.host, {
        documentId: "evidence-loose",
        page: 1,
        forModel: true,
      }),
    ).toBeNull();
  });

  it("refuses a caller who may not read the document", async () => {
    const world = await createWorld();
    await withPages(world);
    world.hidden.add("evidence-1");

    await expect(
      grantsPage(world.host, { documentId: "evidence-1", page: 1 }),
    ).rejects.toThrow(/Forbidden/);
  });

  it.each([
    [
      { kind: "REGISTER_EXTRACT", confidential: true, personal: false },
      "CONFIDENTIAL",
    ],
    [{ kind: "LETTER", confidential: true, personal: true }, "CONFIDENTIAL"],
    [{ kind: "CV", confidential: true, personal: true }, "ALWAYS_PRIVATE"],
    [{ kind: null, confidential: false, personal: false }, "NOT_LABELLED"],
  ])("never serves %o to a job acting for a model", async (labels, why) => {
    const world = await createWorld();
    await withPages(world);
    world.put("evidence-1", EVIDENCE, labels);

    await expect(
      grantsPage(world.host, {
        documentId: "evidence-1",
        page: 1,
        forModel: true,
      }),
    ).rejects.toMatchObject({
      message: "An AI model may not read this file.",
      extensions: { code: "FORBIDDEN", reason: why },
    });
  });

  it("serves a file that isn't confidential to a model, unless a person kept it from models", async () => {
    const world = await createWorld();
    await withPages(world);
    world.put("evidence-1", EVIDENCE, {
      kind: "ACCOUNTS",
      confidential: false,
      personal: false,
    });
    const forModel = { documentId: "evidence-1", page: 1, forModel: true };

    expect(await grantsPage(world.host, forModel)).toMatchObject({
      text: "Registered 2019",
    });

    // With no settings to be found, the labels alone decide.
    world.settingsOf.clear();
    expect(await grantsPage(world.host, forModel)).not.toBeNull();

    world.put("settings-1", SETTINGS, {
      approvedTopics: [],
      keptFromModels: [{ documentId: "evidence-1" }],
    });
    world.settingsOf.set("evidence-1", ["settings-1"]);
    await expect(grantsPage(world.host, forModel)).rejects.toMatchObject({
      extensions: { reason: "KEPT_FROM_MODELS" },
    });
  });
});

describe("grantsLessons and grantsSources", () => {
  it("gives the lessons of one funder, with the item each is about", async () => {
    const world = await createWorld();
    await seed(world);
    world.put(
      "application-1",
      APPLICATION,
      applicationState({
        stage: "DECIDED",
        result: { funded: false, decidedOn: "2026-07-01T00:00:00.000Z" },
        lessons: [
          {
            id: "lesson-1",
            text: "Name the users in the first paragraph.",
            requirementId: "requirement-1",
          },
        ],
      }),
    );
    world.put(
      "application-2",
      APPLICATION,
      applicationState({
        callId: "call-2",
        lessons: [
          { id: "lesson-2", text: "Ask for less.", criterionId: "criterion-1" },
        ],
      }),
    );
    world.put("application-3", APPLICATION, applicationState());

    const northwind = await grantsLessons(world.host, {
      driveId: DRIVE,
      funder: "northwind foundation",
    });
    expect(northwind).toEqual([
      expect.objectContaining({
        id: "lesson-1",
        applicationId: "application-1",
        callTitle: "Open Tools Round 3",
        funder: "Northwind Foundation",
        requirementNumber: "5.1",
        requirementKind: "ANSWER",
        funded: false,
      }),
    ]);
    expect(await grantsLessons(world.host, { driveId: DRIVE })).toHaveLength(2);

    world.hidden.add(DRIVE);
    await expect(grantsLessons(world.host, { driveId: DRIVE })).rejects.toThrow(
      /Forbidden/,
    );
  });

  it("lists the sources with whether each has failed", async () => {
    const world = await createWorld();
    world.put("source-1", SOURCE, {
      title: "Northwind open calls",
      url: "https://northwind.example/calls",
      reader: "WEB_PAGE",
      gives: "CALLS",
      active: true,
      lastCheckAt: "2027-03-10T06:00:00.000Z",
      lastGoodAt: "2027-03-10T06:00:00.000Z",
      lastGoodCount: 14,
      problem: null,
    });
    world.put("source-2", SOURCE, {
      title: "Harbour Trust",
      gives: "CALLS",
      active: true,
      problem: "EMPTY",
    });
    await world.indexed();

    expect(await grantsSources(world.host, { driveId: DRIVE })).toEqual([
      expect.objectContaining({
        id: "source-2",
        failed: true,
        problem: "EMPTY",
      }),
      expect.objectContaining({
        id: "source-1",
        failed: false,
        lastGoodCount: 14,
      }),
    ]);

    world.hidden.add(DRIVE);
    await expect(grantsSources(world.host, { driveId: DRIVE })).rejects.toThrow(
      /Forbidden/,
    );
  });
});

describe("GrantsSubgraph", () => {
  it("serves six queries, one mutation that only keeps a text, and no type has a score", () => {
    const subgraph = new GrantsSubgraph({} as never);
    const resolvers = subgraph.resolvers as Record<string, object>;

    expect(Object.keys(resolvers.Query)).toEqual([
      "grantsNow",
      "grantsCalls",
      "grantsCall",
      "grantsPage",
      "grantsLessons",
      "grantsSources",
    ]);
    expect(Object.keys(resolvers.Mutation)).toEqual(["grantsKeepText"]);
    const fields: string[] = [];
    visit(subgraph.typeDefs, {
      FieldDefinition(node) {
        fields.push(node.name.value);
      },
    });
    expect(fields).toContain("because");
    expect(fields.filter((name) => /score|chance|probab/i.test(name))).toEqual(
      [],
    );
  });

  it("keeps a text only for who may add a file to that very call", async () => {
    const subgraph = new GrantsSubgraph({} as never);
    const call = GrantCall.utils.createDocument();
    const source = GrantSource.utils.createDocument();
    const documents = new Map(
      [call, source].map((each) => [each.header.id, each]),
    );
    const upload = vi.fn(() => Promise.resolve({ ref: "attachment://v1:a" }));
    const may = vi
      .spyOn(subgraph, "assertCanExecuteOperation")
      .mockImplementation((id) =>
        Promise.resolve({ fetchIdentifier: id } as never),
      );
    vi.spyOn(subgraph, "attachmentsFor").mockReturnValue({ upload } as never);
    const { grantsKeepText } = (
      subgraph.resolvers as Record<
        string,
        Record<string, (...of: unknown[]) => Promise<string>>
      >
    ).Mutation;
    const keep = (
      callId: string,
      text = "Apply by May.",
      name = "Pasted.txt",
    ) =>
      grantsKeepText(
        {},
        { callId, name, text },
        {
          clients: {
            read: { get: (id: string) => Promise.resolve(documents.get(id)) },
          },
        },
      );
    expect(await keep(call.header.id)).toBe("attachment://v1:a");
    expect(may).toHaveBeenCalledWith(
      call.header.id,
      "ADD_CALL_FILE",
      expect.anything(),
    );
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({ documentId: call.header.id }),
    );
    await expect(keep(source.header.id)).rejects.toThrow("isn't a call");
    for (const [text, name] of [
      ["x".repeat(100_001), "Pasted.txt"],
      ["Apply by May.", "x".repeat(201)],
    ])
      await expect(keep(call.header.id, text, name)).rejects.toThrow(
        "too long",
      );
    may.mockRejectedValue(new Error("Forbidden"));
    await expect(keep(call.header.id)).rejects.toThrow("Forbidden");
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("answers the app's Now query, with the workflows' runtime and problems", () => {
    const subgraph = new GrantsSubgraph({} as never);
    const schema = buildASTSchema(subgraph.typeDefs, { assumeValidSDL: true });
    expect(
      validate(schema, parse(GRANTS_NOW_QUERY)).map((error) => error.message),
    ).toEqual([]);
  });
});
