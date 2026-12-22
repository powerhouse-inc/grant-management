import { describe, expect, it } from "vitest";
import {
  APPLICATION_TYPE,
  EVIDENCE_TYPE,
  needsPerson,
  NOW_KINDS,
  SETTINGS_TYPE,
  type NowApplication,
  type NowInput,
} from "../index.js";

// A Wednesday morning in Ljubljana.
const NOW = "2027-03-10T09:00:00.000Z";

const empty: NowInput = {
  now: NOW,
  applications: [],
  evidence: [],
  settings: [],
  sources: [],
  calls: [],
};

function application(
  id: string,
  overrides: Partial<NowApplication> = {},
): NowApplication {
  return {
    id,
    callId: "call-1",
    companyId: "company-1",
    stage: "CONSIDERING",
    ...overrides,
  };
}

const day = (date: string) => `${date}T00:00:00.000Z`;
const cutOff = (at: string, timeKnown = true) => ({
  at,
  timeKnown,
  timeZone: "Europe/Vienna",
});
const kinds = (input: Partial<NowInput>) =>
  needsPerson({ ...empty, ...input }).map((item) => item.kind);
const keys = (input: Partial<NowInput>) =>
  needsPerson({ ...empty, ...input }).map((item) => item.key);

describe("needsPerson", () => {
  it("gives nothing when nothing needs a person", () => {
    expect(needsPerson(empty)).toEqual([]);
    expect(
      kinds({
        applications: [
          application("considering"),
          application("decided", { stage: "DECIDED", result: {} }),
          application("no-go", { stage: "NO_GO", decision: { go: false } }),
        ],
        evidence: [{ id: "evidence-1" }],
        settings: [{ id: "settings-1", monthlyLimitEur: 100, spending: [] }],
        sources: [{ id: "source-paused", active: false, problem: "EMPTY" }],
        calls: [{ id: "call-1" }],
        companies: [{ id: "company-1" }],
        undos: [],
      }),
    ).toEqual([]);
  });

  it("orders the kinds as the specification lists them", () => {
    const items = needsPerson({
      ...empty,
      calls: [
        {
          id: "call-1",
          title: "Open Tools Round 3",
          readAskedAt: "2027-03-10T07:00:00.000Z",
        },
        { id: "call-2", reading: "FAILED", readingProblem: "NO_ITEMS" },
      ],
      applications: [
        application("reading-failed", { callId: "call-2" }),
        application("won", { stage: "DECIDED", result: { funded: true } }),
        application("given-back", {
          stage: "DECIDED",
          result: { funded: false },
          keepFilesUntil: null,
          writeBack: {
            sentAt: null,
            failed: { problem: "The vault couldn't be reached.", at: NOW },
          },
        }),
        application("undone"),
        application("suggested", {
          suggestion: { on: day("2027-03-09"), because: "Fits." },
        }),
        application("asked", {
          stage: "PREPARING",
          aiRule: "ALLOWED",
          reviewStopped: { why: "Limit reached", at: NOW },
          draftStopped: { why: "Limit reached", at: NOW },
          rows: [{ state: "ASKED", question: "Who leads the work?" }],
        }),
        application("missed", { stage: "MISSED" }),
        application("proposed", {
          stage: "SUBMITTED",
          submission: {},
          proposedResult: {
            company: "Northwind Labs",
            foundAt: "2027-03-09T08:00:00.000Z",
            rejected: false,
          },
        }),
        application("preparing", {
          stage: "PREPARING",
          cutOff: cutOff("2027-03-15T15:00:00.000Z"),
        }),
        application("overdue", { decideBy: day("2027-03-01") }),
        application("answering", {
          stage: "ANSWERING",
          submission: {},
          requests: [
            { id: "request-1", dueAt: "2027-03-20T12:00:00.000Z", text: "x" },
          ],
        }),
      ],
      evidence: [{ id: "evidence-1", validUntil: day("2027-03-20") }],
      settings: [
        {
          id: "settings-1",
          monthlyLimitEur: 100,
          pendingErasures: [
            {
              documentId: "old",
              name: "Personal file 2",
              why: "Request failed",
              deletedAt: NOW,
            },
          ],
          spending: [{ month: "2027-03", eur: 120 }],
          modelProblem: { why: "KEY_REFUSED", status: 401, at: NOW },
          vaultDriveId: "vault-drive",
        },
      ],
      missingJobs: ["Grants: draft"],
      outdatedJobs: {
        version: "0.0.2",
        names: ["Grants: review"],
        pinned: ["0.0.1"],
      },
      sources: [
        {
          id: "source-1",
          active: true,
          reader: "WEB_PAGE",
          gives: "CALLS",
          problem: "EMPTY",
          lastCheckAt: "2027-03-08T06:00:00.000Z",
        },
      ],
      undos: [
        {
          documentId: "undone",
          documentType: APPLICATION_TYPE,
          actionType: "RETRACT",
          index: 4,
          at: "2027-03-09T10:00:00.000Z",
        },
      ],
    });

    expect(items.map((item) => item.kind)).toEqual([...NOW_KINDS]);
    expect(new Set(items.map((item) => item.key)).size).toBe(items.length);
    for (const item of items) {
      expect(Object.keys(item)).not.toContain("score");
    }
  });

  it("lists a funder's unanswered requests by their due time", () => {
    const [first, second, ...rest] = needsPerson({
      ...empty,
      calls: [{ id: "call-1", title: "Open Tools Round 3" }],
      applications: [
        application("a", {
          stage: "ANSWERING",
          requests: [
            {
              id: "late",
              dueAt: "2027-03-25T12:00:00.000Z",
              timeZone: "Europe/Vienna",
              text: "Send the balance sheet.",
            },
            {
              id: "soon",
              dueAt: "2027-03-12T12:00:00.000Z",
              text: "Send the missing offer.",
            },
            {
              id: "done",
              dueAt: "2027-03-11T12:00:00.000Z",
              text: "Answered.",
              answeredAt: "2027-03-09T12:00:00.000Z",
            },
          ],
        }),
      ],
    });

    expect(rest).toEqual([]);
    expect(first).toMatchObject({
      key: "FUNDER_REQUEST:a:soon",
      applicationId: "a",
      callId: "call-1",
      companyId: "company-1",
      documentType: APPLICATION_TYPE,
      title: "Open Tools Round 3",
      text: "Send the missing offer.",
      dueAt: "2027-03-12T12:00:00.000Z",
      timeZone: null,
      daysLeft: 2,
    });
    expect(second).toMatchObject({ timeZone: "Europe/Vienna", daysLeft: 15 });
  });

  it("keeps an overdue decision apart from one that is only due soon", () => {
    const items = needsPerson({
      ...empty,
      applications: [
        application("due-today", { decideBy: day("2027-03-10") }),
        application("due-soon", { decideBy: day("2027-03-17") }),
        application("due-later", { decideBy: day("2027-03-18") }),
        application("overdue", { decideBy: day("2027-03-09") }),
        application("long-overdue", { decideBy: day("2027-02-01") }),
        application("decided", {
          decideBy: day("2027-03-01"),
          decision: { go: true },
          stage: "PREPARING",
        }),
        // An application without a call or a company still shows.
        application("bare", {
          callId: null,
          companyId: null,
          decideBy: day("2027-03-12"),
        }),
      ],
    });

    expect(items.map((item) => [item.key, item.what, item.daysLeft])).toEqual([
      ["DECISION_OVERDUE:long-overdue", null, -37],
      ["DECISION_OVERDUE:overdue", null, -1],
      ["DEADLINE:due-today:decide", "DECIDE_BY", 0],
      ["DEADLINE:bare:decide", "DECIDE_BY", 2],
      ["DEADLINE:due-soon:decide", "DECIDE_BY", 7],
    ]);
    expect(items[3]).toMatchObject({
      callId: null,
      companyId: null,
      title: null,
    });
  });

  it("shows a reopened application's late decision, even with an old go, and keeps why it was suggested", () => {
    const items = needsPerson({
      ...empty,
      applications: [
        // Reopened before reopening emptied the decision.
        application("reopened", {
          decideBy: day("2027-03-01"),
          decision: { go: true },
          suggestion: { on: day("2027-02-01"), because: "Fits the work." },
        }),
      ],
    });
    expect(items).toEqual([
      expect.objectContaining({
        key: "DECISION_OVERDUE:reopened",
        text: "Fits the work.",
      }),
    ]);
  });

  it("shows a cut-off within two weeks while we prepare, in both zones' terms", () => {
    const items = needsPerson({
      ...empty,
      applications: [
        application("near", {
          stage: "PREPARING",
          cutOff: cutOff("2027-03-24T16:00:00.000Z"),
        }),
        application("far", {
          stage: "PREPARING",
          cutOff: cutOff("2027-03-25T16:00:00.000Z"),
        }),
        application("day-only", {
          stage: "PREPARING",
          cutOff: cutOff("2027-03-12T00:00:00.000Z", false),
        }),
        application("passed", {
          stage: "PREPARING",
          cutOff: cutOff("2027-03-09T16:00:00.000Z"),
        }),
        application("sent", {
          stage: "PREPARING",
          submission: {},
          cutOff: cutOff("2027-03-12T16:00:00.000Z"),
        }),
        application("no-date", { stage: "PREPARING" }),
        application("considering", {
          cutOff: cutOff("2027-03-12T16:00:00.000Z"),
        }),
      ],
    });

    expect(
      items.map((item) => [item.key, item.daysLeft, item.timeKnown]),
    ).toEqual([
      ["DEADLINE:passed:cut-off", -1, true],
      ["DEADLINE:day-only:cut-off", 2, false],
      ["DEADLINE:near:cut-off", 14, true],
    ]);
    expect(items[2]).toMatchObject({
      what: "CUT_OFF",
      dueAt: "2027-03-24T16:00:00.000Z",
      timeZone: "Europe/Vienna",
    });
  });

  it("asks about a proposed result once, and about a missed grant until it is explained", () => {
    const proposed = (rejected: boolean, foundAt: string) => ({
      company: "Northwind Labs",
      foundAt,
      rejected,
    });
    expect(
      keys({
        applications: [
          application("later", {
            stage: "SUBMITTED",
            proposedResult: proposed(false, "2027-03-09T08:00:00.000Z"),
          }),
          application("earlier", {
            stage: "SUBMITTED",
            proposedResult: proposed(false, "2027-03-08T08:00:00.000Z"),
          }),
          application("rejected", {
            stage: "SUBMITTED",
            proposedResult: proposed(true, "2027-03-08T08:00:00.000Z"),
          }),
          application("recorded", {
            stage: "DECIDED",
            proposedResult: proposed(false, "2027-03-08T08:00:00.000Z"),
            result: { funded: true },
            keepFilesUntil: day("2029-03-01"),
          }),
          application("missed-dated", {
            stage: "MISSED",
            cutOff: cutOff("2027-03-01T16:00:00.000Z"),
          }),
          application("missed-undated", { stage: "MISSED" }),
          application("missed-explained", {
            stage: "MISSED",
            missedWhy: "No time.",
          }),
        ],
      }),
    ).toEqual([
      "PROPOSED_RESULT:earlier",
      "PROPOSED_RESULT:later",
      "MISSED_TO_EXPLAIN:missed-dated",
      "MISSED_TO_EXPLAIN:missed-undated",
    ]);
  });

  it("shows evidence that expires within thirty days, and expired evidence only while it is used", () => {
    const items = needsPerson({
      ...empty,
      applications: [
        application("open", {
          stage: "PREPARING",
          rows: [
            { state: "DRAFTED", evidenceIds: ["expired-used"] },
            { state: "OPEN" },
          ],
        }),
        application("closed", {
          stage: "DECIDED",
          rows: [{ state: "CONFIRMED", evidenceIds: ["expired-old"] }],
        }),
      ],
      evidence: [
        { id: "valid", title: "Accounts", validUntil: day("2027-04-10") },
        { id: "soon", title: "Tax certificate", validUntil: day("2027-04-09") },
        { id: "expired-used", title: "Extract", validUntil: day("2027-03-01") },
        { id: "expired-old", validUntil: day("2027-03-01") },
        { id: "undated" },
        {
          id: "personal",
          title: "CV of a named person",
          personal: true,
          validUntil: day("2027-03-12"),
        },
      ],
    });

    expect(
      items.map((item) => [item.key, item.what, item.daysLeft, item.title]),
    ).toEqual([
      ["EVIDENCE_EXPIRING:expired-used", "EXPIRED", -9, "Extract"],
      // The title of a personal file can name a person, so it is left out.
      ["EVIDENCE_EXPIRING:personal", "EXPIRING", 2, null],
      ["EVIDENCE_EXPIRING:soon", "EXPIRING", 30, "Tax certificate"],
    ]);
    expect(items[0]).toMatchObject({
      documentId: "expired-used",
      documentType: EVIDENCE_TYPE,
      timeKnown: false,
    });
  });

  it("gives one item per application for its questions, the nearest deadline first", () => {
    const asked = (question: string | null, id?: string) => ({
      id,
      state: "ASKED",
      question,
    });
    const request = (rowIds: string[], answeredAt: string | null = null) => ({
      id: `request-${rowIds.join("-")}`,
      dueAt: "2027-05-01T12:00:00.000Z",
      text: "Send more.",
      answeredAt,
      rowIds,
    });
    const items = needsPerson({
      ...empty,
      applications: [
        application("undated", {
          stage: "PREPARING",
          rows: [asked("Who signs?")],
        }),
        application("dated", {
          stage: "ANSWERING",
          cutOff: cutOff("2027-06-01T15:00:00.000Z"),
          requests: [
            request(["row-1", "row-2", "row-3"]),
            request(["row-4"], "2027-03-01T12:00:00.000Z"),
          ],
          rows: [
            { id: "row-0", state: "OPEN" },
            asked("Who leads the work?", "row-1"),
            asked("How many users?", "row-2"),
            asked(null, "row-3"),
            // Its request is answered, so the screen can't change it.
            asked("Which partner?", "row-4"),
            // No request names it.
            asked("Which year?", "row-5"),
          ],
        }),
        // Submitted: no row can change until the funder asks.
        application("submitted", {
          stage: "SUBMITTED",
          rows: [asked("Too late", "row-1")],
        }),
        // Considering: drafting hasn't started, so the screen can't answer it.
        application("considering", { rows: [asked("Early", "row-1")] }),
        application("closed", { stage: "WITHDRAWN", rows: [asked("Old")] }),
      ],
    });

    const questions = items.filter((item) => item.kind === "QUESTION");
    expect(questions.map((item) => [item.key, item.text, item.count])).toEqual([
      ["QUESTION:dated", "Who leads the work?", 2],
      ["QUESTION:undated", "Who signs?", 1],
    ]);
  });

  it("orders suggestions by fit without ever returning the score", () => {
    const suggested = (id: string, callId: string, on: string) =>
      application(id, {
        callId,
        suggestion: { on: day(on), because: `Because ${id}.` },
      });
    const items = needsPerson({
      ...empty,
      calls: [
        { id: "call-low", fits: [{ companyId: "company-1", score: 40 }] },
        {
          id: "call-high",
          fits: [
            { companyId: "company-other", score: 99 },
            { companyId: "company-1", score: 80 },
          ],
        },
        { id: "call-unranked" },
      ],
      applications: [
        suggested("low", "call-low", "2027-03-09"),
        suggested("unranked-new", "call-unranked", "2027-03-09"),
        suggested("unranked-old", "call-unranked", "2027-03-08"),
        suggested("high", "call-high", "2027-03-01"),
        application("turned-down", {
          stage: "NO_GO",
          suggestion: { on: day("2027-03-01"), because: "x" },
          decision: { go: false },
        }),
        {
          ...suggested("overdue", "call-high", "2027-02-01"),
          decideBy: day("2027-03-01"),
        },
        {
          ...suggested("due", "call-low", "2027-03-05"),
          decideBy: day("2027-03-12"),
        },
      ],
    });

    expect(items.map((item) => item.key)).toEqual([
      "DECISION_OVERDUE:overdue",
      "SUGGESTION:high",
      "SUGGESTION:due",
      "SUGGESTION:low",
      "SUGGESTION:unranked-old",
      "SUGGESTION:unranked-new",
    ]);
    expect(items[2]).toMatchObject({
      text: "Because due.",
      dueAt: day("2027-03-12"),
      timeKnown: false,
      daysLeft: 2,
    });
    expect(items[1]).toMatchObject({ dueAt: null, timeKnown: null });
    expect(JSON.stringify(items)).not.toMatch(
      /score|"(40|80|99)"|:(40|80|99)[,}]/,
    );
  });

  it("shows a failed source, an empty one included, the longest broken first", () => {
    const items = needsPerson({
      ...empty,
      sources: [
        {
          id: "recent",
          title: "Harbour Trust",
          active: true,
          reader: "WEB_PAGE",
          problem: "EMPTY",
          lastGoodAt: "2027-03-08T06:00:00.000Z",
          lastCheckAt: NOW,
        },
        {
          id: "never",
          active: true,
          reader: "EU_PORTAL",
          problem: "UNREACHABLE",
          lastCheckAt: NOW,
        },
        {
          id: "long",
          active: true,
          reader: "WEB_PAGE",
          problem: "FAR_FEWER",
          lastGoodAt: "2027-02-01T06:00:00.000Z",
          lastCheckAt: NOW,
        },
        { id: "fine", active: true, reader: "WEB_PAGE", lastCheckAt: NOW },
        { id: "paused", active: false, reader: "WEB_PAGE", problem: "EMPTY" },
      ],
    });

    expect(items.map((item) => [item.key, item.what, item.title])).toEqual([
      ["SOURCE_FAILED:never", "UNREACHABLE", null],
      ["SOURCE_FAILED:long", "FAR_FEWER", null],
      ["SOURCE_FAILED:recent", "EMPTY", "Harbour Trust"],
    ]);
  });

  it("says that Watch hasn't run when no source was checked for 26 hours", () => {
    const source = (lastCheckAt: string | null) => ({
      id: `source-${lastCheckAt}`,
      active: true,
      reader: "WEB_PAGE",
      gives: "CALLS",
      lastCheckAt,
    });

    expect(kinds({ sources: [source("2027-03-09T07:00:00.000Z")] })).toEqual(
      [],
    );
    const [late] = needsPerson({
      ...empty,
      sources: [
        source("2027-03-08T06:00:00.000Z"),
        source("2027-03-09T06:59:59.000Z"),
        source(null),
      ],
    });
    expect(late).toMatchObject({
      key: "WATCH_NOT_RUN:watch",
      at: "2027-03-09T06:59:59.000Z",
    });
    expect(needsPerson({ ...empty, sources: [source(null)] })).toEqual([
      expect.objectContaining({ kind: "WATCH_NOT_RUN", at: null }),
    ]);
    // A source a person fills by hand has no reader, so Watch owes it nothing.
    expect(kinds({ sources: [{ id: "by-hand", active: true }] })).toEqual([]);
  });

  it("doesn't let a winners' source hide that Watch hasn't run", () => {
    const winners = {
      id: "winners",
      active: true,
      reader: "CORDIS",
      gives: "WINNERS",
      // Results reads it every day.
      lastCheckAt: "2027-03-10T06:00:00.000Z",
    };
    const calls = {
      id: "calls",
      active: true,
      reader: "WEB_PAGE",
      gives: "CALLS",
      lastCheckAt: "2027-03-08T06:00:00.000Z",
    };
    expect(needsPerson({ ...empty, sources: [winners, calls] })).toEqual([
      expect.objectContaining({
        kind: "WATCH_NOT_RUN",
        at: "2027-03-08T06:00:00.000Z",
      }),
    ]);
    // With only a winners' source, Watch has nothing to check.
    expect(kinds({ sources: [winners] })).toEqual([]);
    expect(kinds({ sources: [{ ...winners, lastCheckAt: null }] })).toEqual([]);
  });

  it("says when this month's AI spending has reached the limit", () => {
    const settings = (eur: number, month = "2027-03") => ({
      id: "settings-1",
      monthlyLimitEur: 100,
      spending: [{ month, eur }],
    });

    expect(kinds({ settings: [settings(99.99)] })).toEqual([]);
    expect(kinds({ settings: [settings(500, "2027-02")] })).toEqual([]);
    expect(needsPerson({ ...empty, settings: [settings(100)] })).toEqual([
      expect.objectContaining({
        kind: "AI_LIMIT_REACHED",
        what: "2027-03",
        documentId: "settings-1",
        documentType: SETTINGS_TYPE,
      }),
    ]);
    // Spending still belongs to March UTC even in April in Ljubljana.
    expect(
      kinds({
        now: "2027-03-31T22:30:00.000Z",
        settings: [settings(100, "2027-03")],
      }),
    ).toEqual(["AI_LIMIT_REACHED"]);
  });

  it("reports a request older than an hour as not finished", () => {
    const old = "2027-03-10T07:59:59.000Z";
    const fresh = "2027-03-10T08:00:00.000Z";
    const items = needsPerson({
      ...empty,
      applications: [
        application("a", {
          refreshAskedAt: old,
          matchRequestedAt: old,
          draftAskedAt: fresh,
          reviewAskedAt: "2027-03-10T06:00:00.000Z",
        }),
        application("b", { draftAskedAt: old }),
      ],
      evidence: [
        { id: "evidence-1", title: "Extract", readAskedAt: old },
        { id: "evidence-2", readAskedAt: fresh },
      ],
      calls: [
        {
          id: "call-1",
          title: "Open Tools Round 3",
          readAskedAt: old,
          fetchAskedAt: old,
        },
      ],
      companies: [
        { id: "company-1", factsAskedAt: old },
        { id: "company-2", factsAskedAt: null },
      ],
    });

    expect(items.map((item) => [item.key, item.what])).toEqual([
      ["REQUEST_NOT_FINISHED:a:REVIEW", "REVIEW"],
      ["REQUEST_NOT_FINISHED:a:MATCH", "MATCH"],
      ["REQUEST_NOT_FINISHED:a:REFRESH", "REFRESH"],
      ["REQUEST_NOT_FINISHED:b:DRAFT", "DRAFT"],
      ["REQUEST_NOT_FINISHED:call-1:FETCH", "FETCH"],
      ["REQUEST_NOT_FINISHED:call-1:READING", "READING"],
      ["REQUEST_NOT_FINISHED:company-1:FACTS", "FACTS"],
      ["REQUEST_NOT_FINISHED:evidence-1:FILE_READING", "FILE_READING"],
    ]);
    expect(items[0]).toMatchObject({
      at: "2027-03-10T06:00:00.000Z",
      title: "Open Tools Round 3",
    });
    expect(items[4]).toMatchObject({ callId: "call-1", documentId: "call-1" });
    expect(items[6]).toMatchObject({ companyId: "company-1" });
  });

  it("reports every undo of the last thirty days, the newest first, with who signed it", () => {
    const items = needsPerson({
      ...empty,
      calls: [{ id: "call-1", title: "Open Tools Round 3" }],
      applications: [application("application-1", { stage: "PREPARING" })],
      undos: [
        {
          documentId: "application-1",
          documentType: APPLICATION_TYPE,
          actionType: "RETRACT",
          index: 12,
          at: "2027-03-01T10:00:00.000Z",
          by: "0x2222222222222222222222222222222222222222",
        },
        {
          documentId: "application-1",
          documentType: APPLICATION_TYPE,
          actionType: "RETRACT",
          index: 14,
          at: "2027-03-09T10:00:00.000Z",
        },
        {
          documentId: "settings-1",
          documentType: SETTINGS_TYPE,
          actionType: "UNDO",
          index: 3,
          at: "2027-03-05T10:00:00.000Z",
        },
        {
          documentId: "application-gone",
          documentType: APPLICATION_TYPE,
          actionType: "REDO",
          index: 1,
          at: "2027-03-02T10:00:00.000Z",
        },
        {
          documentId: "evidence-1",
          documentType: EVIDENCE_TYPE,
          actionType: "RETRACT",
          index: 2,
          at: "2027-02-01T10:00:00.000Z",
        },
      ],
    });

    expect(items.map((item) => [item.key, item.what, item.by])).toEqual([
      ["UNDO:application-1:14", "RETRACT", null],
      ["UNDO:settings-1:3", "UNDO", null],
      ["UNDO:application-gone:1", "REDO", null],
      [
        "UNDO:application-1:12",
        "RETRACT",
        "0x2222222222222222222222222222222222222222",
      ],
    ]);
    expect(items[0]).toMatchObject({
      title: "Open Tools Round 3",
      applicationId: "application-1",
      callId: "call-1",
    });
    expect(items[2]).toMatchObject({ applicationId: null, title: null });
  });

  it("counts days in the zone it is given", () => {
    const input = {
      ...empty,
      // Already the 11th in Auckland, still the 10th in Ljubljana.
      now: "2027-03-10T12:00:00.000Z",
      applications: [application("a", { decideBy: day("2027-03-10") })],
    };
    expect(needsPerson(input)[0].kind).toBe("DEADLINE");
    expect(needsPerson({ ...input, ourZone: "Pacific/Auckland" })[0].kind).toBe(
      "DECISION_OVERDUE",
    );
  });
});

it("drops a confirmed erasure and a dated contract need, then reports a retried review that is late", () => {
  const settings = {
    id: "settings-1",
    monthlyLimitEur: 100,
    spending: [],
    pendingErasures: [
      {
        documentId: "personal-file-1",
        deletedAt: NOW,
        why: "Request failed",
        name: "Personal file 2",
      },
    ],
  };
  const funded = application("funded", {
    stage: "DECIDED",
    result: { funded: true },
  });
  const stopped = application("reviewed", {
    stage: "PREPARING",
    aiRule: "DISCLOSE",
    reviewStopped: {
      why: "Monthly AI limit reached",
      at: "2027-03-10T08:15:00.000Z",
    },
  });
  const halfDrafted = {
    stage: "PREPARING",
    aiRule: "ALLOWED",
    draftStopped: { why: "2 items left", at: "2027-03-10T08:15:00.000Z" },
  } as const;
  const drafts = needsPerson({
    ...empty,
    applications: [
      application("half", halfDrafted),
      application("sent", { ...halfDrafted, stage: "SUBMITTED" }),
      application("banned", { ...halfDrafted, aiRule: "BANNED" }),
    ],
    settings: [settings],
  }).filter((each) => each.kind === "DRAFT_STOPPED");
  // Only while its items can still be drafted.
  expect(drafts).toMatchObject([
    { applicationId: "half", text: "2 items left" },
  ]);

  const before = needsPerson({
    ...empty,
    applications: [funded, stopped],
    settings: [settings],
  });
  expect(before).toMatchObject([
    {
      key: "ERASURE_NEEDED:personal-file-1",
      kind: "ERASURE_NEEDED",
      documentId: "settings-1",
      documentType: SETTINGS_TYPE,
      applicationId: null,
      what: null,
      text: "Request failed",
    },
    {
      key: "CONTRACT_DATE_NEEDED:funded",
      kind: "CONTRACT_DATE_NEEDED",
      documentId: "funded",
      documentType: APPLICATION_TYPE,
      applicationId: "funded",
      what: null,
      text: null,
    },
    {
      key: "REVIEW_STOPPED:reviewed",
      kind: "REVIEW_STOPPED",
      documentId: "reviewed",
      documentType: APPLICATION_TYPE,
      applicationId: "reviewed",
      what: null,
      text: "Monthly AI limit reached",
    },
  ]);
  expect(before[0]).toMatchObject({
    at: NOW,
    title: "Personal file 2",
  });
  expect(before[2]).toMatchObject({
    at: "2027-03-10T08:15:00.000Z",
  });

  const retryAt = "2027-03-10T08:30:00.000Z";
  const handled = {
    ...empty,
    applications: [
      { ...funded, keepFilesUntil: day("2029-03-01") },
      { ...stopped, reviewStopped: null, reviewAskedAt: retryAt },
    ],
    settings: [{ ...settings, pendingErasures: [] }],
  };
  expect(needsPerson(handled)).toEqual([]);
  // Once no review can be asked for, a stopped review leaves the list.
  for (const aiRule of ["BANNED", "NOT_STATED"]) {
    expect(
      needsPerson({ ...empty, applications: [{ ...stopped, aiRule }] }),
    ).toEqual([]);
  }
  expect(
    needsPerson({
      ...empty,
      applications: [{ ...stopped, stage: "DECIDED" }],
    }),
  ).toEqual([]);

  const late = needsPerson({
    ...handled,
    now: "2027-03-10T09:30:01.000Z",
  });
  expect(late).toHaveLength(1);
  expect(late[0]).toMatchObject({
    key: "REQUEST_NOT_FINISHED:reviewed:REVIEW",
    kind: "REQUEST_NOT_FINISHED",
    what: "REVIEW",
    documentId: "reviewed",
    documentType: APPLICATION_TYPE,
    applicationId: "reviewed",
    callId: "call-1",
    companyId: "company-1",
    at: retryAt,
  });
});

describe("needsPerson: a reading of a call that failed", () => {
  const failed = {
    id: "call-1",
    title: "Zeleni Pristan 2027",
    reading: "FAILED",
    readingProblem: "BAD_ANSWER",
  };

  it("asks a person to look at the call, with why, while an open application uses it", () => {
    const items = needsPerson({
      ...empty,
      applications: [application("considering")],
      calls: [failed],
    });
    expect(items).toMatchObject([
      {
        key: "READING_FAILED:call-1",
        kind: "READING_FAILED",
        what: "BAD_ANSWER",
        callId: "call-1",
        documentId: "call-1",
        documentType: "grant-management/call",
        title: "Zeleni Pristan 2027",
      },
    ]);
  });

  it("says nothing of why when the call doesn't say", () => {
    const items = needsPerson({
      ...empty,
      applications: [application("preparing", { stage: "PREPARING" })],
      calls: [{ ...failed, readingProblem: null }],
    });
    expect(items).toMatchObject([{ kind: "READING_FAILED", what: null }]);
  });

  it("is gone once a new reading is asked for, and for a read call", () => {
    expect(
      kinds({
        applications: [application("considering")],
        calls: [{ ...failed, readAskedAt: "2027-03-10T08:30:00.000Z" }],
      }),
    ).toEqual([]);
    expect(
      kinds({
        applications: [application("considering")],
        calls: [{ ...failed, reading: "READ" }],
      }),
    ).toEqual([]);
  });

  it("leaves out a call that only closed applications use", () => {
    expect(
      kinds({
        applications: [
          application("no-go", { stage: "NO_GO", decision: { go: false } }),
        ],
        calls: [failed],
      }),
    ).toEqual([]);
  });

  it("comes after a stopped review and before suggestions", () => {
    expect(NOW_KINDS.indexOf("READING_FAILED")).toBe(
      NOW_KINDS.indexOf("DRAFT_STOPPED") + 1,
    );
    expect(NOW_KINDS.indexOf("READING_FAILED")).toBeLessThan(
      NOW_KINDS.indexOf("SUGGESTION"),
    );
  });
});

it("reports a late request only while its application is open", () => {
  // A draft asked for, whose job crashed; the application closed since.
  const late = { draftAskedAt: "2027-03-01T06:00:00.000Z" };
  expect(
    keys({
      applications: [application("open", { ...late, stage: "PREPARING" })],
    }),
  ).toEqual(["REQUEST_NOT_FINISHED:open:DRAFT"]);
  for (const stage of ["NO_GO", "MISSED", "WITHDRAWN", "DECIDED"] as const) {
    expect(
      kinds({
        applications: [
          application("closed", {
            ...late,
            refreshAskedAt: late.draftAskedAt,
            reviewAskedAt: late.draftAskedAt,
            stage,
            missedWhy: "Too late.",
          }),
        ],
      }),
    ).toEqual([]);
  }
});

describe("needsPerson: a write-back to the vault", () => {
  const vault = {
    id: "settings-1",
    monthlyLimitEur: 100,
    spending: [],
    vaultDriveId: "vault-drive",
  };
  const asked = "2027-03-10T07:30:00.000Z";
  const decided = (overrides: Partial<NowApplication> = {}) =>
    application("decided", {
      stage: "DECIDED",
      result: { funded: false },
      writeBack: { sentAt: null, failed: null },
      writeBackAskedAt: asked,
      ...overrides,
    });

  it("reports a send that didn't finish within the hour, though the application is closed", () => {
    expect(keys({ applications: [decided()], settings: [vault] })).toEqual([
      "REQUEST_NOT_FINISHED:decided:WRITE_BACK",
    ]);
    expect(
      keys({
        applications: [
          decided({ writeBackAskedAt: "2027-03-10T08:30:00.000Z" }),
        ],
        settings: [vault],
      }),
    ).toEqual([]);
  });

  it("reports a failed send until a person approves again", () => {
    const failed = decided({
      writeBack: {
        sentAt: null,
        failed: { problem: "The vault couldn't be reached.", at: asked },
      },
      writeBackAskedAt: null,
    });
    const items = needsPerson({
      ...empty,
      applications: [failed],
      settings: [vault],
    });
    expect(items).toMatchObject([
      {
        key: "WRITE_BACK_FAILED:decided",
        kind: "WRITE_BACK_FAILED",
        applicationId: "decided",
        text: "The vault couldn't be reached.",
        at: asked,
      },
    ]);
    // Approved again: the new send waits, and the failure goes.
    expect(
      keys({
        applications: [
          { ...failed, writeBackAskedAt: "2027-03-10T08:50:00.000Z" },
        ],
        settings: [vault],
      }),
    ).toEqual([]);
  });

  it("says nothing once sent, or when the drive has no vault", () => {
    const sent = decided({
      writeBack: { sentAt: "2027-03-10T07:31:00.000Z", failed: null },
      writeBackAskedAt: null,
    });
    expect(keys({ applications: [sent], settings: [vault] })).toEqual([]);
    expect(
      keys({
        applications: [decided()],
        settings: [{ ...vault, vaultDriveId: null }],
      }),
    ).toEqual([]);
    expect(keys({ applications: [decided()] })).toEqual([]);
  });

  it("comes after a failed reading and before suggestions", () => {
    expect(NOW_KINDS.indexOf("WRITE_BACK_FAILED")).toBe(
      NOW_KINDS.indexOf("READING_FAILED") + 1,
    );
  });
});
