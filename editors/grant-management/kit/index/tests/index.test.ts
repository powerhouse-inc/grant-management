import { describe, expect, it } from "vitest";
import {
  callRow,
  clampLimit,
  earlierDecisions,
  groupsOf,
  lessonsOf,
  isOver,
  listCalls,
  matchesText,
  pickCutOff,
  ruledOut,
  shownFits,
  sourceRow,
  undoOf,
  withoutScores,
  type IndexCallState,
  type ListableCall,
} from "../index.js";
import type { RuleCondition } from "../../rules/types.js";

const NOW = "2027-03-10T09:00:00.000Z";

const date = (id: string, at: string, more: object = {}) => ({
  id,
  kind: "CUT_OFF",
  at,
  timeKnown: true,
  timeZone: "Europe/Vienna",
  gone: false,
  ...more,
});

const sizeTest: RuleCondition = {
  id: "condition-size",
  number: "2.1",
  appliesTo: "EVERYONE",
  gone: false,
  test: { fact: "SIZE", op: "AT_MOST", values: ["SMALL"] },
};
const group = (
  name: string,
  more: Partial<RuleCondition> = {},
): RuleCondition => ({
  id: `condition-${name}`,
  number: "3.4",
  appliesTo: "EVERYONE",
  gone: false,
  group: name,
  ...more,
});
const awardTest: RuleCondition = {
  id: "condition-award",
  number: "2.7",
  appliesTo: "EVERYONE",
  gone: false,
  test: { fact: "EARLIER_AWARD", op: "NONE_OF", values: ["Open Tools"] },
};

const fact = (value: string) => ({ id: "fact-size", key: "SIZE", value });

describe("callRow", () => {
  const state: IndexCallState = {
    title: "Open Tools Round 3",
    status: "OPEN",
    rolling: false,
    aiRule: { rule: "BANNED" },
    dates: [
      date("later", "2027-09-01T15:00:00.000Z"),
      date("gone", "2027-04-01T15:00:00.000Z", { gone: true }),
      date("opens", "2027-01-01T00:00:00.000Z", { kind: "OPENS" }),
      date("sooner", "2027-06-01T15:00:00.000Z"),
    ],
    conditions: [
      { ...sizeTest, text: "Only micro and small companies." },
      group("round-3"),
      { ...sizeTest, id: "gone", gone: true },
      {
        id: "plain",
        number: "2.9",
        appliesTo: "EVERYONE",
        gone: false,
        text: "Must show impact.",
      },
    ],
    reading: "READ",
    version: 3,
  };

  it("keeps the fields a list shows, the deadlines in order and the conditions code can decide", () => {
    const row = callRow(state);

    expect(row).toMatchObject({
      title: "Open Tools Round 3",
      funder: null,
      programme: null,
      url: null,
      summary: null,
      sourceId: null,
      externalId: null,
      amountMin: null,
      amountMax: null,
      currency: null,
      fundingRate: null,
      aiRule: "BANNED",
      version: 3,
    });
    expect(row.cutOffs.map((each) => each.id)).toEqual(["sooner", "later"]);
    expect(row.conditions).toEqual([
      { ...sizeTest, group: null },
      { ...group("round-3"), test: null },
    ]);
    expect(Object.keys(row)).not.toContain("fits");
  });

  it("copies what the call gives, and reads a missing AI rule as not stated", () => {
    expect(
      callRow({
        ...state,
        aiRule: null,
        externalId: "NW-3",
        sourceId: "source-1",
        funder: "Northwind Foundation",
        programme: "Open Tools",
        url: "https://northwind.example/calls/3",
        summary: "Tools.",
        amountMin: 1,
        amountMax: 2,
        currency: "EUR",
        fundingRate: 70,
      }),
    ).toMatchObject({
      aiRule: "NOT_STATED",
      externalId: "NW-3",
      sourceId: "source-1",
      funder: "Northwind Foundation",
      programme: "Open Tools",
      url: "https://northwind.example/calls/3",
      summary: "Tools.",
      amountMin: 1,
      amountMax: 2,
      currency: "EUR",
      fundingRate: 70,
    });
  });

  it("names the groups a call belongs to", () => {
    expect(
      groupsOf([
        group("a"),
        group("a", { id: "again" }),
        group("b", { gone: true }),
        sizeTest,
      ]),
    ).toEqual(["a"]);
  });
});

describe("pickCutOff", () => {
  const cutOffs = [
    {
      id: "past",
      at: "2027-03-01T15:00:00.000Z",
      timeKnown: true,
      timeZone: "Europe/Vienna",
    },
    {
      id: "next",
      at: "2027-03-20T15:00:00.000Z",
      timeKnown: true,
      timeZone: "Europe/Vienna",
    },
    {
      id: "after",
      at: "2027-09-01T15:00:00.000Z",
      timeKnown: true,
      timeZone: "Europe/Vienna",
    },
  ];

  it("picks the next deadline that hasn't passed", () => {
    expect(pickCutOff(cutOffs, { now: NOW })).toMatchObject({
      cutOff: { id: "next" },
      daysLeft: 10,
      passed: false,
    });
  });

  it("falls back to the last one when all have passed, and to nothing without any", () => {
    expect(pickCutOff(cutOffs.slice(0, 1), { now: NOW })).toMatchObject({
      cutOff: { id: "past" },
      passed: true,
    });
    expect(pickCutOff([], { now: NOW })).toBeNull();
  });
});

describe("ruledOut", () => {
  const company = (
    size: string,
    awards: { id: string; programme: string; project: string }[] = [],
  ) => ({
    facts: [fact(size)],
    awards,
  });

  it("rules a call out for a condition the company fails", () => {
    expect(
      ruledOut({
        call: { id: "call-1", conditions: [sizeTest] },
        company: company("LARGE"),
        others: [],
      }),
    ).toEqual([
      {
        kind: "FAILED_CONDITION",
        ref: "condition-size",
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

  it("rules nothing out for a condition that is met, not known, gone, or only for partners", () => {
    const call = (conditions: RuleCondition[]) => ({
      id: "call-1",
      conditions,
    });
    expect(
      ruledOut({
        call: call([sizeTest]),
        company: company("SMALL"),
        others: [],
      }),
    ).toEqual([]);
    expect(
      ruledOut({
        call: call([sizeTest]),
        company: { facts: [], awards: [] },
        others: [],
      }),
    ).toEqual([]);
    expect(
      ruledOut({
        call: call([
          { ...sizeTest, gone: true },
          { ...sizeTest, appliesTo: "PARTNER" },
          group("round-3"),
        ]),
        company: company("LARGE"),
        others: [],
      }),
    ).toEqual([]);
    // As a partner, the partner's condition counts.
    expect(
      ruledOut({
        call: call([{ ...sizeTest, appliesTo: "PARTNER" }]),
        company: company("LARGE"),
        others: [],
        role: "PARTNER",
      }),
    ).toHaveLength(1);
  });

  it("rules a call out for another application in the same group, and for a past award", () => {
    expect(
      ruledOut({
        call: { id: "call-b", conditions: [group("round-3"), awardTest] },
        company: company("SMALL", [
          { id: "award-1", programme: "Open Tools", project: "Ledger kit" },
        ]),
        others: [
          {
            applicationId: "application-1",
            callId: "call-a",
            groups: ["round-3"],
            stage: "SUBMITTED",
          },
          {
            applicationId: "application-2",
            callId: "call-c",
            groups: ["round-3"],
            stage: "CONSIDERING",
          },
        ],
      }),
    ).toEqual([
      expect.objectContaining({
        kind: "SAME_GROUP",
        ref: "round-3:application-1",
        group: "round-3",
        otherCallId: "call-a",
        otherApplicationId: "application-1",
      }),
      expect.objectContaining({
        kind: "PAST_AWARD",
        ref: "condition-award",
        conditionNumber: "2.7",
        awardIds: ["award-1"],
      }),
    ]);
  });
});

describe("listCalls", () => {
  const call = (
    id: string,
    more: Partial<ListableCall> = {},
  ): ListableCall => ({
    id,
    title: id,
    status: "OPEN",
    rolling: false,
    cutOffs: [],
    ...more,
  });
  const at = (iso: string) => [
    { id: "d", at: iso, timeKnown: true, timeZone: "Europe/Vienna" },
  ];
  const none = {
    now: NOW,
    ruledOutFor: new Map<string, Set<string>>(),
    companies: 1,
  };
  const ids = (listed: { call: ListableCall }[]) =>
    listed.map((each) => each.call.id);

  it("lists open calls by deadline, then those open all year, then those without a date", () => {
    const listed = listCalls(
      [
        call("undated-b"),
        call("rolling", {
          rolling: true,
          cutOffs: at("2027-01-01T00:00:00.000Z"),
        }),
        call("june", { cutOffs: at("2027-06-01T15:00:00.000Z") }),
        call("undated-a"),
        call("april", {
          status: "UPCOMING",
          cutOffs: at("2027-04-01T15:00:00.000Z"),
        }),
        call("over", { cutOffs: at("2027-03-01T15:00:00.000Z") }),
        call("closed", {
          status: "CLOSED",
          cutOffs: at("2027-06-01T15:00:00.000Z"),
        }),
        call("cancelled", { status: "CANCELLED" }),
        call("same-day-b", {
          title: "Same",
          cutOffs: at("2027-05-01T15:00:00.000Z"),
        }),
        call("same-day-a", {
          title: "Same",
          cutOffs: at("2027-05-01T15:00:00.000Z"),
        }),
        call("untitled", {
          title: null,
          cutOffs: at("2027-05-01T15:00:00.000Z"),
        }),
      ],
      none,
    );

    expect(ids(listed)).toEqual([
      "april",
      "untitled",
      "same-day-a",
      "same-day-b",
      "june",
      "rolling",
      "undated-a",
      "undated-b",
    ]);
    expect(listed[0]).toMatchObject({
      daysLeft: 22,
      cutOff: { at: "2027-04-01T15:00:00.000Z" },
    });
    expect(listed[5]).toMatchObject({ daysLeft: null, cutOff: null });
  });

  it("shows ruled-out calls on their own, and keeps a call open while one company can apply", () => {
    const calls = [call("free"), call("half"), call("all")];
    const ruledOutFor = new Map([
      ["half", new Set(["company-1"])],
      ["all", new Set(["company-1", "company-2"])],
    ]);

    expect(
      ids(listCalls(calls, { now: NOW, ruledOutFor, companies: 2 })),
    ).toEqual(["free", "half"]);
    expect(
      ids(
        listCalls(calls, {
          now: NOW,
          show: "RULED_OUT",
          ruledOutFor,
          companies: 2,
        }),
      ),
    ).toEqual(["all", "half"]);
  });

  it("lists the calls that are over on their own, the most recently closed first", () => {
    const calls = [
      call("open", { cutOffs: at("2027-06-01T15:00:00.000Z") }),
      call("passed-feb", { cutOffs: at("2027-02-01T15:00:00.000Z") }),
      call("passed-jan", { cutOffs: at("2027-01-01T15:00:00.000Z") }),
      call("closed", { status: "CLOSED" }),
      call("cancelled", {
        status: "CANCELLED",
        cutOffs: at("2027-06-01T15:00:00.000Z"),
      }),
      call("rolling", {
        rolling: true,
        cutOffs: at("2027-01-01T00:00:00.000Z"),
      }),
    ];
    const listed = listCalls(calls, { ...none, show: "CLOSED" });
    expect(ids(listed)).toEqual([
      "cancelled",
      "passed-feb",
      "passed-jan",
      "closed",
    ]);
    expect(listed[1]).toMatchObject({
      cutOff: { at: "2027-02-01T15:00:00.000Z" },
    });
    expect(listed[1]?.daysLeft).toBeLessThan(0);
    expect(isOver({ status: "OPEN", rolling: true }, true)).toBe(false);
    expect(isOver({ status: "CLOSED", rolling: true }, false)).toBe(true);
  });

  it("keeps a ruled-out call findable with its reason after it is over", () => {
    const calls = [
      call("passed", { cutOffs: at("2027-02-01T15:00:00.000Z") }),
      call("closed", { status: "CLOSED" }),
      call("coming", { cutOffs: at("2027-06-01T15:00:00.000Z") }),
    ];
    const ruledOutFor = new Map(
      ["passed", "closed", "coming"].map((id) => [id, new Set(["company-1"])]),
    );
    expect(
      ids(
        listCalls(calls, {
          now: NOW,
          show: "RULED_OUT",
          ruledOutFor,
          companies: 1,
        }),
      ),
    ).toEqual(["coming", "passed", "closed"]);
  });

  it("finds by every word, in the title, funder, programme or summary", () => {
    const tools = call("tools", {
      title: "Open Tools Round 3",
      funder: "Northwind Foundation",
      programme: "Open Tools",
      summary: "Money for open source.",
    });
    expect(matchesText(tools, "  northwind   SOURCE ")).toBe(true);
    expect(matchesText(tools, "northwind harbour")).toBe(false);
    expect(matchesText(tools, null)).toBe(true);
    expect(matchesText(call("bare", { title: null }), "x")).toBe(false);
    expect(
      ids(listCalls([tools, call("other")], { ...none, text: "tools" })),
    ).toEqual(["tools"]);
  });

  it("returns fifty calls unless asked, and never more than two hundred", () => {
    const many = Array.from({ length: 230 }, (_, index) =>
      call(`call-${String(index).padStart(3, "0")}`),
    );
    expect(listCalls(many, none)).toHaveLength(50);
    expect(listCalls(many, { ...none, limit: 500 })).toHaveLength(200);
    expect(listCalls(many, { ...none, limit: 3 })).toHaveLength(3);
    expect(clampLimit(0)).toBe(1);
    expect(clampLimit(-5)).toBe(1);
    expect(clampLimit(2.9)).toBe(2);
    expect(clampLimit(Number.NaN)).toBe(50);
    expect(clampLimit(null)).toBe(50);
  });
});

describe("undoOf", () => {
  it("recognises a retraction and who signed it", () => {
    expect(
      undoOf({
        type: "RETRACT",
        input: { target: "action-7" },
        context: {
          signer: {
            user: { address: "0x2222222222222222222222222222222222222222" },
          },
        },
      }),
    ).toEqual({
      actionType: "RETRACT",
      target: "action-7",
      by: "0x2222222222222222222222222222222222222222",
    });
  });

  it("recognises the older undo and redo, signed or not", () => {
    expect(undoOf({ type: "UNDO", input: { count: 1 } })).toEqual({
      actionType: "UNDO",
      target: null,
      by: null,
    });
    expect(
      undoOf({
        type: "REDO",
        input: null,
        context: { signer: { user: { address: "" } } },
      }),
    ).toEqual({ actionType: "REDO", target: null, by: null });
  });

  it("ignores every other operation", () => {
    expect(undoOf({ type: "DECIDE", input: { go: true } })).toBeNull();
  });
});

describe("sourceRow", () => {
  it("shows an active source with a problem as failed, an empty one included", () => {
    expect(
      sourceRow({
        title: "Northwind open calls",
        url: "https://northwind.example/calls",
        reader: "WEB_PAGE",
        gives: "CALLS",
        active: true,
        lastCheckAt: "2027-03-10T06:00:00.000Z",
        lastGoodAt: "2027-03-09T06:00:00.000Z",
        lastGoodCount: 14,
        problem: "EMPTY",
      }),
    ).toEqual({
      title: "Northwind open calls",
      url: "https://northwind.example/calls",
      reader: "WEB_PAGE",
      gives: "CALLS",
      active: true,
      lastCheckAt: "2027-03-10T06:00:00.000Z",
      lastGoodAt: "2027-03-09T06:00:00.000Z",
      lastGoodCount: 14,
      problem: "EMPTY",
      failed: true,
    });
  });

  it("doesn't show a paused source or a working one as failed", () => {
    expect(
      sourceRow({ gives: "CALLS", active: false, problem: "EMPTY" }).failed,
    ).toBe(false);
    expect(sourceRow({ gives: "WINNERS", active: true })).toEqual({
      title: null,
      url: null,
      reader: null,
      gives: "WINNERS",
      active: true,
      lastCheckAt: null,
      lastGoodAt: null,
      lastGoodCount: null,
      problem: null,
      failed: false,
    });
  });
});

describe("earlierDecisions", () => {
  const calls = [
    { id: "call-2", title: "Open Tools Round 2", programme: "Open Tools" },
    { id: "call-3", programme: " open tools " },
    { id: "call-x", title: "Small Makers", programme: "Small Makers" },
    { id: "call-none", title: "No programme" },
  ];

  it("gives our decisions, missed deadlines and results on the programme, the newest first", () => {
    const found = earlierDecisions({
      programme: "Open Tools",
      calls,
      applications: [
        {
          id: "a-result",
          callId: "call-2",
          companyId: "company-1",
          stage: "DECIDED",
          decision: {
            go: true,
            reason: "A match.",
            at: "2026-02-01T10:00:00.000Z",
          },
          submission: { at: "2026-04-01T10:00:00.000Z" },
          result: {
            funded: false,
            reason: "BELOW_THRESHOLD",
            decidedOn: "2026-07-01T00:00:00.000Z",
          },
        },
        {
          id: "a-no-go",
          callId: "call-3",
          stage: "NO_GO",
          decision: {
            go: false,
            reason: "No time.",
            at: "2027-01-10T10:00:00.000Z",
          },
        },
        {
          id: "a-missed",
          callId: "call-3",
          stage: "MISSED",
          missedWhy: "Forgot.",
        },
        { id: "a-missed-too", callId: "call-3", stage: "MISSED" },
        {
          id: "a-result-only",
          callId: "call-2",
          stage: "DECIDED",
          result: { funded: true, decidedOn: "2026-07-01T00:00:00.000Z" },
        },
        { id: "a-considering", callId: "call-3", stage: "CONSIDERING" },
        {
          id: "a-other",
          callId: "call-x",
          stage: "NO_GO",
          decision: { go: false, reason: "x", at: "2027-01-01T00:00:00.000Z" },
        },
        {
          id: "a-unknown-call",
          callId: "call-gone",
          stage: "NO_GO",
          decision: { go: false, reason: "x", at: "2027-01-01T00:00:00.000Z" },
        },
        {
          id: "a-no-call",
          stage: "NO_GO",
          decision: { go: false, reason: "x", at: "2027-01-01T00:00:00.000Z" },
        },
      ],
    });

    expect(found.map((each) => each.applicationId)).toEqual([
      "a-no-go",
      "a-result",
      "a-result-only",
      "a-missed",
      "a-missed-too",
    ]);
    expect(found[1]).toEqual({
      applicationId: "a-result",
      callId: "call-2",
      callTitle: "Open Tools Round 2",
      companyId: "company-1",
      stage: "DECIDED",
      go: true,
      reason: "A match.",
      decidedAt: "2026-02-01T10:00:00.000Z",
      missedWhy: null,
      submittedAt: "2026-04-01T10:00:00.000Z",
      funded: false,
      resultReason: "BELOW_THRESHOLD",
      resultOn: "2026-07-01T00:00:00.000Z",
    });
    expect(found[0]).toMatchObject({
      callTitle: null,
      companyId: null,
      funded: null,
    });
    expect(found[3]).toMatchObject({ missedWhy: "Forgot.", go: null });
  });

  it("gives a call without a programme its own decisions only", () => {
    const applications = [
      {
        id: "a",
        callId: "call-none",
        stage: "NO_GO",
        decision: { go: false, reason: "Too small for us.", at: NOW },
      },
      {
        id: "b",
        callId: "call-x",
        stage: "NO_GO",
        decision: { go: false, reason: "Another call.", at: NOW },
      },
    ];
    expect(
      earlierDecisions({
        callId: "call-none",
        programme: null,
        calls,
        applications,
      }),
    ).toMatchObject([{ applicationId: "a", reason: "Too small for us." }]);
    expect(earlierDecisions({ programme: null, calls, applications })).toEqual(
      [],
    );
  });
});

describe("lessonsOf", () => {
  const calls = [
    {
      id: "call-1",
      title: "Open Tools Round 2",
      funder: "Northwind Foundation",
      programme: "Open Tools",
      requirements: [
        {
          id: "requirement-1",
          number: "5.1",
          text: "Describe the plan.",
          kind: "ANSWER",
        },
      ],
      criteria: [{ id: "criterion-1", number: "A", name: "Impact" }],
    },
    { id: "call-2", funder: "Harbour Trust" },
  ];
  const applications = [
    {
      id: "a-1",
      callId: "call-1",
      stage: "DECIDED",
      result: { funded: false, decidedOn: "2026-07-01T00:00:00.000Z" },
      lessons: [
        {
          id: "lesson-b",
          text: "Name the users first.",
          requirementId: "requirement-1",
        },
        {
          id: "lesson-a",
          text: "Show the numbers.",
          criterionId: "criterion-1",
        },
      ],
    },
    {
      id: "a-2",
      callId: "call-2",
      stage: "DECIDED",
      result: { funded: true, decidedOn: "2027-01-01T00:00:00.000Z" },
      lessons: [
        {
          id: "lesson-c",
          text: "Ask early.",
          requirementId: "requirement-unknown",
        },
      ],
    },
    {
      id: "a-3",
      callId: "call-gone",
      stage: "PREPARING",
      lessons: [{ id: "lesson-d", text: "No call." }],
    },
    {
      id: "a-4",
      stage: "PREPARING",
      lessons: [{ id: "lesson-e", text: "No call id." }],
    },
    { id: "a-5", callId: "call-1", stage: "PREPARING" },
  ];

  it("gives every lesson with the item it is about, the newest result first", () => {
    const found = lessonsOf({ applications, calls });

    expect(found.map((each) => each.id)).toEqual([
      "lesson-c",
      "lesson-a",
      "lesson-b",
      "lesson-d",
      "lesson-e",
    ]);
    expect(found[2]).toEqual({
      id: "lesson-b",
      text: "Name the users first.",
      applicationId: "a-1",
      callId: "call-1",
      callTitle: "Open Tools Round 2",
      funder: "Northwind Foundation",
      programme: "Open Tools",
      requirementId: "requirement-1",
      requirementNumber: "5.1",
      requirementText: "Describe the plan.",
      requirementKind: "ANSWER",
      criterionId: null,
      criterionNumber: null,
      criterionName: null,
      funded: false,
      decidedOn: "2026-07-01T00:00:00.000Z",
    });
    expect(found[1]).toMatchObject({
      criterionNumber: "A",
      criterionName: "Impact",
    });
    expect(found[0]).toMatchObject({
      requirementNumber: null,
      callTitle: null,
      programme: null,
    });
    expect(found[3]).toMatchObject({
      callId: "call-gone",
      funder: null,
      funded: null,
    });
    expect(found[4]).toMatchObject({ callId: null });
  });

  it("keeps to one funder when asked", () => {
    expect(
      lessonsOf({ funder: " harbour trust ", applications, calls }).map(
        (each) => each.id,
      ),
    ).toEqual(["lesson-c"]);
    expect(lessonsOf({ funder: "Nobody", applications, calls })).toEqual([]);
    expect(lessonsOf({ funder: "  ", applications, calls })).toHaveLength(5);
  });
});

describe("shownFits and withoutScores", () => {
  const fits = [
    {
      companyId: "company-1",
      fits: true,
      score: 91,
      because: "Open source tooling.",
      callVersion: 2,
    },
  ];

  it("takes the score out of every fit", () => {
    expect(shownFits(fits)).toEqual([
      {
        companyId: "company-1",
        fits: true,
        because: "Open source tooling.",
        callVersion: 2,
      },
    ]);
    expect(shownFits(null)).toEqual([]);
    const shown = withoutScores({ title: "Open Tools Round 3", fits });
    expect(shown.title).toBe("Open Tools Round 3");
    expect(JSON.stringify(shown)).not.toMatch(/score|91/);
    const bare: { title: string; fits?: unknown } = { title: "No fits" };
    expect(withoutScores(bare).fits).toEqual([]);
  });
});
