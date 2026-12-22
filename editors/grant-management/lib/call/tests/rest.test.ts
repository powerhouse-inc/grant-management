import { GrantApplication } from "document-models/grant-application";
import { describe, expect, it } from "vitest";
import {
  aiMayWrite,
  callRule,
  callRuleInput,
  callRuleSetBy,
  isStricter,
  rulingAiRule,
} from "../ai-rule.js";
import {
  applicationFor,
  applicationName,
  applicationsOfCall,
  deleteRefusal,
  peopleWithAddress,
  pickApplication,
  setCallInput,
  startApplication,
} from "../applicant.js";
import { exclusionsFor } from "../exclusions.js";
import {
  leftOutStatus,
  leftOutFiles,
  unreadConfirmNote,
  unreadLeftOut,
} from "../left-out.js";
import { isOnPage, markQuote } from "../page.js";
import { readCallState } from "../read-call.js";
import { WORKFLOWS } from "../../../../../pieces/grants/lib/workflows.js";
import {
  ANSWERED_BY,
  anyRunning,
  blockedBy,
  blockingOf,
  minutesWaited,
  NOTHING_BLOCKS,
  openRequests,
  requestState,
} from "../requests.js";
import type { Blocking, RequestBlock } from "../requests.js";
import type {
  GrantsJobs,
  GrantsJobsProblem,
  GrantsNowItem,
} from "../../grants-types.js";
import { syncCallInput } from "../sync.js";
import {
  fill,
  money,
  ourDay,
  ourMoment,
  plainNumber,
  storedDay,
} from "../text.js";
import type { ApplicationDocument, Stage } from "../types.js";
import {
  aCall,
  condition,
  date,
  GUIDE,
  NOW,
  quote,
  requirement,
} from "./fixtures.js";

describe("the rule on AI", () => {
  it("knows which rule is stricter", () => {
    expect(isStricter("BANNED", "NOT_STATED")).toBe(true);
    expect(isStricter("NOT_STATED", "DISCLOSE")).toBe(true);
    expect(isStricter("DISCLOSE", "ALLOWED")).toBe(true);
    expect(isStricter("ALLOWED", "ALLOWED")).toBe(false);
    expect(isStricter("ALLOWED", "BANNED")).toBe(false);
  });

  it("says who set the call's rule", () => {
    expect(callRuleSetBy(aCall())).toBe("NOBODY");
    const rule = {
      rule: "BANNED" as const,
      source: quote("No generated text."),
    };
    expect(callRuleSetBy(aCall({ aiRule: rule }))).toBe("READING");
    expect(
      callRuleSetBy(aCall({ aiRule: rule, setByPerson: ["title", "aiRule"] })),
    ).toBe("PERSON");
    expect(callRule(aCall())).toBe("NOT_STATED");
  });

  it("lets a funder's ban found by a reading win over the application's rule", () => {
    const ruling = rulingAiRule(
      aCall({ aiRule: { rule: "BANNED", source: null } }),
      { aiRule: "ALLOWED" },
    );
    expect(ruling).toEqual({
      rule: "BANNED",
      call: "BANNED",
      application: "ALLOWED",
      funderBans: true,
      banFoundByReading: true,
      oursLooser: false,
    });
    expect(aiMayWrite(ruling)).toBe(false);
  });

  it("holds to our own rule when it is stricter than the funder's", () => {
    const ruling = rulingAiRule(
      aCall({ aiRule: { rule: "ALLOWED", source: null } }),
      { aiRule: "BANNED" },
    );
    expect(ruling).toMatchObject({
      rule: "BANNED",
      funderBans: false,
      oursLooser: false,
    });
  });

  it("lets a decider allow AI when the funder says nothing, as the jobs do", () => {
    const ruling = rulingAiRule(aCall(), { aiRule: "ALLOWED" });
    expect(ruling).toMatchObject({
      rule: "ALLOWED",
      call: "NOT_STATED",
      oursLooser: false,
    });
    expect(aiMayWrite(ruling)).toBe(true);
  });

  it("follows our rule, and warns when it allows more than the funder's stated rule", () => {
    const disclose = aCall({ aiRule: { rule: "DISCLOSE", source: null } });
    const ruling = rulingAiRule(disclose, { aiRule: "ALLOWED" });
    expect(ruling).toMatchObject({ rule: "ALLOWED", oursLooser: true });
    expect(aiMayWrite(ruling)).toBe(true);
    const allowed = aCall({ aiRule: { rule: "ALLOWED", source: null } });
    expect(aiMayWrite(rulingAiRule(allowed, { aiRule: "NOT_STATED" }))).toBe(
      false,
    );
    expect(rulingAiRule(allowed, null)).toMatchObject({
      rule: "ALLOWED",
      application: null,
      oursLooser: false,
    });
  });
});

describe("the funder's rule as a person sets it", () => {
  const withFile = aCall({
    files: [
      {
        id: GUIDE,
        name: "Guide",
        url: null,
        copy: null,
        copiedAt: null,
        pages: null,
        problem: null,
      },
    ],
    aiRule: { rule: "DISCLOSE", source: quote("Say where AI helped.", 6) },
  });
  const form = {
    rule: "DISCLOSE" as const,
    fileId: GUIDE,
    page: "6",
    words: "Say where AI helped.",
  };

  it("sends nothing when the rule and its words are as the call has them", () => {
    expect(callRuleInput(withFile, form)).toEqual({ ok: true, value: null });
    expect(
      callRuleInput(aCall(), { ...form, rule: "NOT_STATED", words: "" }),
    ).toEqual({ ok: true, value: null });
  });

  it("sends the rule and its words when either changed", () => {
    expect(callRuleInput(withFile, { ...form, rule: "BANNED" })).toEqual({
      ok: true,
      value: {
        rule: "BANNED",
        source: { fileId: GUIDE, page: 6, words: "Say where AI helped." },
      },
    });
    expect(callRuleInput(withFile, { ...form, page: "", words: " " })).toEqual({
      ok: true,
      value: { rule: "DISCLOSE" },
    });
  });

  it("refuses words it would have to drop, and a page that is no page", () => {
    expect(callRuleInput(aCall(), { ...form, fileId: "" })).toEqual({
      ok: false,
      problem: "NO_FILE",
    });
    expect(callRuleInput(withFile, { ...form, page: "0" })).toEqual({
      ok: false,
      problem: "PAGE",
    });
  });
});

describe("requests", () => {
  it("counts a request as slow after five minutes and not finished after an hour", () => {
    expect(requestState(null, NOW)).toBe("NONE");
    expect(requestState("not a time", NOW)).toBe("NONE");
    expect(requestState("2027-03-01T08:55:00.000Z", NOW)).toBe("RUNNING");
    expect(requestState("2027-03-01T08:54:59.000Z", NOW)).toBe("SLOW");
    expect(requestState("2027-03-01T08:00:00.000Z", NOW)).toBe("SLOW");
    expect(requestState("2027-03-01T07:59:59.000Z", NOW)).toBe("NOT_FINISHED");
    expect(minutesWaited("2027-03-01T08:30:00.000Z", NOW)).toBe(30);
    expect(minutesWaited("2027-03-01T08:59:50.000Z", NOW)).toBe(1);
  });

  it("says what stops a kind of request: its missing workflow, or a refused model where one is needed", () => {
    const refused = {
      key: "settings",
      kind: "AI_NOT_WORKING",
      what: "KEY_REFUSED",
    } as GrantsNowItem;
    const missing = {
      key: "jobs",
      kind: "JOBS_NOT_SET_UP",
      count: 2,
      text: "Grants: read call, when asked\nGrants: review",
    } as GrantsNowItem;
    const only = (...items: GrantsNowItem[]): Blocking => ({
      items,
      problems: [],
      runtime: "RUNNING",
    });
    const item = (block: RequestBlock | null) =>
      block?.kind === "ITEM" ? block.item : block;
    expect(blockedBy("READING", NOTHING_BLOCKS)).toBeNull();
    expect(item(blockedBy("READING", only(refused)))).toBe(refused);
    expect(item(blockedBy("MATCH", only(refused)))).toBe(refused);
    expect(item(blockedBy("DRAFT", only(refused)))).toBe(refused);
    expect(item(blockedBy("REVIEW", only(refused)))).toBe(refused);
    // The checks run by code without a model, and a fetch is the processor's.
    expect(blockedBy("REFRESH", only(refused))).toBeNull();
    expect(blockedBy("FETCH", only(refused, missing))).toBeNull();
    // A missing workflow comes first, and only for the kinds it answers.
    expect(item(blockedBy("READING", only(refused, missing)))).toBe(missing);
    expect(item(blockedBy("REVIEW", only(missing)))).toBe(missing);
    expect(blockedBy("DRAFT", only(missing))).toBeNull();
    expect(blockedBy("REFRESH", only(missing))).toBeNull();
  });

  it("says what else stops a request: no workflows here, a troubled workflow, the AI limit", () => {
    const limit = { key: "limit", kind: "AI_LIMIT_REACHED" } as GrantsNowItem;
    const refused = { key: "ai", kind: "AI_NOT_WORKING" } as GrantsNowItem;
    const trouble = (
      kind: GrantsJobsProblem["kind"],
      ...workflows: string[]
    ): GrantsJobsProblem => ({ kind, workflows, detail: null });
    const deleted = trouble(
      "CONNECTION_MISSING",
      "Grants: read call, when asked",
    );
    const off: Blocking = { ...NOTHING_BLOCKS, runtime: "OFF" };
    // No workflow runs on this server, so nothing that needs one is answered.
    expect(blockedBy("READING", off)).toStrictEqual({ kind: "RUNTIME_OFF" });
    expect(blockedBy("REFRESH", off)).toStrictEqual({ kind: "RUNTIME_OFF" });
    expect(blockedBy("FETCH", off)).toBeNull();
    // A trouble stops the request only when it is the workflow that answers it.
    const troubled: Blocking = {
      items: [refused],
      problems: [deleted, trouble("RUNS_FAILING", "Grants: draft")],
      runtime: "RUNNING",
    };
    expect(blockedBy("READING", troubled)).toStrictEqual({
      kind: "JOB",
      problem: deleted,
    });
    expect(blockedBy("DRAFT", troubled)).toMatchObject({
      kind: "JOB",
      problem: { kind: "RUNS_FAILING" },
    });
    expect(blockedBy("REVIEW", troubled)).toStrictEqual({
      kind: "ITEM",
      item: refused,
    });
    const onArrival: Blocking = {
      ...NOTHING_BLOCKS,
      problems: [
        trouble("CONNECTION_MISSING", "Grants: read call, when a file arrives"),
      ],
    };
    expect(blockedBy("READING", onArrival)).toBeNull();
    // A refused model is named before the limit; the limit stops only model work.
    const both: Blocking = { ...NOTHING_BLOCKS, items: [limit, refused] };
    expect(blockedBy("READING", both)).toStrictEqual({
      kind: "ITEM",
      item: refused,
    });
    const capped: Blocking = { ...NOTHING_BLOCKS, items: [limit] };
    expect(blockedBy("REVIEW", capped)).toStrictEqual({
      kind: "ITEM",
      item: limit,
    });
    expect(blockedBy("REFRESH", capped)).toBeNull();
  });

  it("takes from the Now query only what stops requests", () => {
    const items = [
      { key: "a", kind: "AI_LIMIT_REACHED" },
      { key: "b", kind: "SOURCE_FAILED" },
      { key: "c", kind: "JOBS_NOT_SET_UP" },
      { key: "d", kind: "AI_NOT_WORKING" },
    ] as GrantsNowItem[];
    const problems: GrantsJobsProblem[] = [
      { kind: "DUPLICATE", workflows: ["Grants: watch"], detail: "watch" },
      { kind: "TRIGGER_FAILED", workflows: ["Grants: review"], detail: null },
    ];
    expect(blockingOf(undefined)).toBe(NOTHING_BLOCKS);
    expect(
      blockingOf({
        now: NOW,
        items,
        jobs: { runtime: "OFF", problems } as GrantsJobs,
      }),
    ).toStrictEqual({
      items: [items[0], items[2], items[3]],
      problems: [problems[1]],
      runtime: "OFF",
    });
    // A server older than ADR 0036 says neither.
    expect(
      blockingOf({ now: NOW, items: [], jobs: {} as GrantsJobs }),
    ).toStrictEqual({ items: [], problems: [], runtime: "UNKNOWN" });
  });

  it("names workflows that the planned set has", () => {
    const planned = new Set(WORKFLOWS.map((workflow) => workflow.name));
    for (const name of Object.values(ANSWERED_BY)) {
      if (name !== null) expect(planned).toContain(name);
    }
  });

  it("lists every request of the call and the application that has no answer", () => {
    const call = aCall({
      readAskedAt: "2027-03-01T08:30:00.000Z",
      fetchAskedAt: "2027-03-01T06:00:00.000Z",
      fetchWaitsFor: ["file-guide", "file-unknown"],
    });
    const requests = openRequests(
      call,
      {
        matchRequestedAt: "2027-03-01T08:50:00.000Z",
        refreshAskedAt: "2027-03-01T08:55:00.000Z",
        draftAskedAt: null,
        reviewAskedAt: "2027-02-28T08:55:00.000Z",
      },
      NOW,
    );
    expect(requests.map((each) => [each.kind, each.state])).toEqual([
      ["READING", "SLOW"],
      ["FETCH", "NOT_FINISHED"],
      ["MATCH", "SLOW"],
      ["REFRESH", "RUNNING"],
      ["REVIEW", "NOT_FINISHED"],
    ]);
    expect(requests[1]?.waitsFor).toEqual([
      "Guide for applicants",
      "file-unknown",
    ]);
    expect(anyRunning(requests)).toBe(true);
    expect(anyRunning(requests.filter((each) => each.kind === "FETCH"))).toBe(
      false,
    );
    expect(openRequests(null, null, NOW)).toEqual([]);
  });
});

describe("syncCallInput", () => {
  it("carries the call's version, deadline, default day and items", () => {
    let ids = 0;
    const call = aCall({
      version: 4,
      dates: [date("d1")],
      conditions: [condition("1", { changedIn: 3 })],
      requirements: [requirement("1", { mandatory: false, changedIn: 4 })],
    });
    expect(
      syncCallInput(
        call,
        { cutOff: null, callVersion: 4, rows: [], judgements: [] },
        {
          now: NOW,
          newId: () => `row-${++ids}`,
        },
      ),
    ).toEqual({
      callVersion: 4,
      cutOff: {
        dateId: "d1",
        at: "2027-05-14T15:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Vienna",
      },
      decideBy: "2027-04-23T00:00:00.000Z",
      requirements: [
        {
          id: "requirement-1",
          rowId: "row-1",
          mandatory: false,
          gone: false,
          changedIn: 4,
        },
      ],
      conditions: [{ id: "condition-1", gone: false, changedIn: 3 }],
    });
  });

  it("marks nothing as changed when the application had no items yet", () => {
    const input = syncCallInput(
      aCall({ version: 5, requirements: [requirement("1", { changedIn: 5 })] }),
      { cutOff: null, callVersion: 2, rows: [], judgements: [] },
      { now: NOW, newId: () => "row" },
    );
    expect(input.requirements[0].changedIn).toBe(2);
  });

  it("names no deadline and no day for a call without one", () => {
    const input = syncCallInput(
      aCall(),
      { cutOff: null, callVersion: 0, rows: [], judgements: [] },
      {
        now: NOW,
        newId: () => "row",
      },
    );
    expect(input).toEqual({ callVersion: 1, requirements: [], conditions: [] });
  });
});

describe("the applicant", () => {
  const { actions, reducer, utils } = GrantApplication;
  const people = [
    {
      name: "Mira Kovač",
      address: " 0x00000000000000000000000000000000000000a1 ",
      mayDecide: true,
    },
    { name: "Jan Novak", address: null, mayDecide: false },
  ];

  function application(
    id: string,
    callId: string,
    companyId: string,
    createdAt: string,
  ): ApplicationDocument {
    const created = utils.createDocument();
    const tied = reducer(
      created,
      actions.setCall({
        callId,
        companyId,
        role: "ALONE",
        people: peopleWithAddress(people),
      }),
    );
    return {
      ...tied,
      header: { ...tied.header, id, createdAtUtcIso: createdAt },
    };
  }

  const applications = [
    application("a-old", "call-1", "company-1", "2027-01-01T00:00:00.000Z"),
    application("a-new", "call-1", "company-2", "2027-02-01T00:00:00.000Z"),
    application("a-other", "call-2", "company-1", "2027-03-01T00:00:00.000Z"),
  ];

  it("copies only the people whose signature can be matched", () => {
    expect(peopleWithAddress(people)).toEqual([
      {
        address: "0x00000000000000000000000000000000000000a1",
        name: "Mira Kovač",
        mayDecide: true,
      },
    ]);
  });

  it("finds the applications of a call, the newest first", () => {
    expect(
      applicationsOfCall(applications, "call-1").map((each) => each.header.id),
    ).toEqual(["a-new", "a-old"]);
  });

  it("refuses to delete a call while an application points to it", () => {
    expect(deleteRefusal(applications, "call-1")).toBe(
      "2 applications to this call are still being considered or were turned down. Delete them first with “Delete the application”, one at a time, so none loses its call.",
    );
    expect(deleteRefusal(applications, "call-2")).toBe(
      "An application to this call is still being considered or was turned down. Delete it first with “Delete the application”, so it doesn't lose its call.",
    );
    expect(deleteRefusal(applications, "call-3")).toBeNull();
  });

  it("keeps a call whose application has started, and never says to withdraw", () => {
    const inStage = (
      each: ApplicationDocument,
      stage: Stage,
    ): ApplicationDocument => ({
      ...each,
      state: { ...each.state, global: { ...each.state.global, stage } },
    });
    const [older, newer] = applications;
    const started = [inStage(older, "WITHDRAWN"), newer];
    expect(deleteRefusal(started, "call-1")).toBe(
      "An application to this call has a history that matters, so the call stays with it. Only an application still being considered, or turned down, can be deleted.",
    );
    const bothStarted = [
      inStage(older, "PREPARING"),
      inStage(newer, "SUBMITTED"),
    ];
    expect(deleteRefusal(bothStarted, "call-1")).toContain(
      "2 applications to this call have a history that matters",
    );
    const turnedDown = [inStage(older, "NO_GO"), newer];
    expect(deleteRefusal(turnedDown, "call-1")).toContain("Delete them first");
    for (const each of [started, bothStarted, turnedDown]) {
      expect(deleteRefusal(each, "call-1")).not.toMatch(/withdraw/i);
    }
  });

  it("finds the application of a call and a company", () => {
    expect(applicationFor(applications, "call-1", "company-1")?.header.id).toBe(
      "a-old",
    );
    expect(applicationFor(applications, "call-2", "company-2")).toBeUndefined();
  });

  it("opens on the application asked for, else on the newest of the call", () => {
    expect(pickApplication(applications, "call-1", "a-old")?.header.id).toBe(
      "a-old",
    );
    expect(pickApplication(applications, "call-1", null)?.header.id).toBe(
      "a-new",
    );
    expect(pickApplication(applications, "call-1", "a-other")?.header.id).toBe(
      "a-new",
    );
    expect(pickApplication(applications, "call-9", null)).toBeUndefined();
  });

  it("builds what setCall is told, with the next deadline and the default day", () => {
    expect(
      setCallInput({
        callId: "call-1",
        call: aCall({ dates: [date("d1")] }),
        companyId: "company-1",
        role: "LEAD",
        people,
        now: NOW,
      }),
    ).toMatchObject({
      callId: "call-1",
      companyId: "company-1",
      role: "LEAD",
      people: [{ name: "Mira Kovač" }],
      cutOff: { dateId: "d1" },
      decideBy: "2027-04-23T00:00:00.000Z",
    });
    const noDeadline = setCallInput({
      callId: "call-1",
      call: aCall(),
      companyId: "company-1",
      role: "ALONE",
      people,
      now: NOW,
    });
    expect(Object.keys(noDeadline)).not.toContain("cutOff");
    expect(Object.keys(noDeadline)).not.toContain("decideBy");
  });

  it("names the new document after the call and the company", () => {
    expect(applicationName(aCall(), "Tidewater Labs")).toBe(
      "Open Tools Round 3 · Tidewater Labs",
    );
    expect(applicationName(aCall({ title: " " }), "Tidewater Labs")).toBe(
      "Call without a title · Tidewater Labs",
    );
  });

  describe("startApplication", () => {
    const input = {
      name: "Open Tools Round 3 · Tidewater Labs",
      setCall: {
        callId: "call-1",
        companyId: "company-1",
        role: "ALONE" as const,
        people: peopleWithAddress(people),
      },
    };

    it("creates the document, then ties it to the call", async () => {
      const done: string[] = [];
      const result = await startApplication(
        {
          createApplication: (name) => {
            done.push(`create ${name}`);
            return Promise.resolve({ ok: true, id: "a-1" });
          },
          setCall: (id, given) => {
            done.push(`setCall ${id} ${given.callId}`);
            return Promise.resolve(null);
          },
        },
        input,
      );
      expect(result).toEqual({ ok: true, applicationId: "a-1" });
      expect(done).toEqual([
        "create Open Tools Round 3 · Tidewater Labs",
        "setCall a-1 call-1",
      ]);
    });

    it("stops when the document can't be created", async () => {
      let tied = false;
      const result = await startApplication(
        {
          createApplication: () =>
            Promise.resolve({ ok: false, message: "No connection." }),
          setCall: () => {
            tied = true;
            return Promise.resolve(null);
          },
        },
        input,
      );
      expect(result).toEqual({
        ok: false,
        message: "No connection.",
        applicationId: null,
      });
      expect(tied).toBe(false);
    });

    it("says which document exists when setCall is refused", async () => {
      const result = await startApplication(
        {
          createApplication: () => Promise.resolve({ ok: true, id: "a-1" }),
          setCall: () => Promise.resolve("Nobody may decide."),
        },
        input,
      );
      expect(result).toEqual({
        ok: false,
        message: "Nobody may decide.",
        applicationId: "a-1",
      });
    });
  });
});

describe("exclusionsFor", () => {
  const call = aCall({
    conditions: [
      condition("1", { group: "pilot-2027" }),
      condition("2", {
        test: {
          fact: "EARLIER_AWARD",
          op: "NONE_OF",
          values: ["Open Tools"],
          year: null,
        },
      }),
    ],
  });
  const company = {
    facts: [],
    awards: [{ id: "award-1", programme: "Open Tools", project: "Tide maps" }],
  };
  const ruledOut = [
    {
      callId: "call-1",
      companyId: "company-1",
      kind: "SAME_GROUP" as const,
      conditionId: null,
      conditionNumber: null,
      group: "pilot-2027",
      otherCallId: "call-2",
      otherApplicationId: "a-other",
      awardIds: [],
      factIds: [],
    },
  ];
  const ask = (changes: {
    companyId?: string;
    stage?: Stage;
    awards?: typeof company.awards;
  }) =>
    exclusionsFor({
      callId: "call-1",
      call,
      company: { ...company, awards: changes.awards ?? company.awards },
      role: "ALONE",
      ruledOut,
      companyId: changes.companyId ?? "company-1",
      stageOf: () => changes.stage,
    });

  it("says we already apply to a call of the same group, and to which", () => {
    const [group] = ask({});
    expect(group).toMatchObject({
      kind: "SAME_GROUP",
      applicationId: "a-other",
    });
    expect(group.text).toContain("pilot-2027");
  });

  it("names the past award a condition forbids", () => {
    const award = ask({}).find((each) => each.kind === "PAST_AWARD");
    expect(award?.conditionId).toBe("condition-2");
    expect(award?.text).toBe(
      "Condition 2 rules out a company that won this before: Open Tools (Tide maps).",
    );
  });

  it("drops the group exclusion once the other application is no longer applying", () => {
    expect(ask({ stage: "WITHDRAWN" }).map((each) => each.kind)).toEqual([
      "PAST_AWARD",
    ]);
    expect(ask({ stage: "NO_GO", awards: [] })).toEqual([]);
  });

  it("looks only at the rows of the company we apply as", () => {
    expect(ask({ companyId: "company-2", awards: [] })).toEqual([]);
  });
});

describe("readCallState", () => {
  it("is null for an answer that is not a call", () => {
    expect(readCallState(null)).toBeNull();
    expect(readCallState("call")).toBeNull();
    expect(readCallState([])).toBeNull();
  });

  it("fills every list, so the screen never meets a missing one", () => {
    const call = readCallState({});
    expect(call).toMatchObject({
      title: null,
      status: "UPCOMING",
      reading: "NOT_READ",
      version: 0,
      aiRule: null,
      dates: [],
      files: [],
      conditions: [],
      requirements: [],
      criteria: [],
      fits: [],
      changes: [],
      setByPerson: [],
    });
  });

  it("never lets a fit score through", () => {
    const call = readCallState({
      fits: [
        {
          companyId: "company-1",
          fits: true,
          score: 87,
          because: "Same field.",
          callVersion: 2,
        },
        { fits: true, score: 12 },
      ],
    });
    expect(call?.fits).toEqual([
      {
        companyId: "company-1",
        fits: true,
        because: "Same field.",
        callVersion: 2,
        english: false,
        refined: null,
        profile: null,
      },
    ]);
    expect(JSON.stringify(call)).not.toContain("score");
  });

  it("drops an item without an id and keeps the rest as sent", () => {
    const call = readCallState({
      aiRule: {
        rule: "DISCLOSE",
        source: { fileId: "f", page: 3, words: "Say so." },
      },
      dates: [
        {
          id: "d1",
          kind: "CUT_OFF",
          at: NOW,
          timeKnown: true,
          timeZone: "Europe/Vienna",
        },
        { kind: "OPENS" },
      ],
      conditions: [
        { number: "1" },
        {
          id: "c1",
          number: "1",
          text: "Registered",
          appliesTo: "LEAD",
          checkedBy: "DOCUMENT",
          test: { fact: "COUNTRY", op: "ONE_OF", values: ["SI"] },
          source: { fileId: "f", words: "Must be registered." },
          changedIn: 2,
        },
      ],
      requirements: [
        {
          id: "r1",
          number: "1",
          text: "CV",
          kind: "DOCUMENT",
          mandatory: true,
          formats: ["PDF"],
          limitUnit: "PAGES",
          limit: 2,
        },
      ],
      criteria: [{ id: "k1", number: "A", name: "Impact", maxPoints: 30 }],
      changes: [{ id: "h1", at: NOW, what: "Opened." }],
      pastAwards: [
        {
          id: "p1",
          company: "Harbour Works",
          url: "https://northwind.example/awards",
          amount: 50000,
        },
      ],
    });
    expect(call?.aiRule).toEqual({
      rule: "DISCLOSE",
      source: { fileId: "f", page: 3, words: "Say so." },
    });
    expect(call?.dates).toHaveLength(1);
    expect(call?.conditions).toHaveLength(1);
    expect(call?.conditions[0]).toMatchObject({
      appliesTo: "LEAD",
      checkedBy: "DOCUMENT",
      test: { fact: "COUNTRY", op: "ONE_OF", values: ["SI"], year: null },
      source: { fileId: "f", page: null, words: "Must be registered." },
      corrected: false,
      gone: false,
      changedIn: 2,
    });
    expect(call?.requirements[0]).toMatchObject({
      limit: 2,
      limitUnit: "PAGES",
    });
    expect(call?.criteria[0]).toMatchObject({ name: "Impact", maxPoints: 30 });
    expect(call?.changes[0]).toMatchObject({ what: "Opened.", before: null });
    expect(call?.pastAwards[0]).toMatchObject({ company: "Harbour Works" });
  });

  it("keeps a test of every fact a condition may test, and drops an unknown one", () => {
    const tested = (fact: string) =>
      readCallState({
        conditions: [
          {
            id: "c1",
            number: "1",
            text: "Small enough",
            test: { fact, op: "AT_MOST", values: ["43000000"] },
          },
        ],
      })?.conditions[0]?.test?.fact ?? null;
    expect(tested("BALANCE_SHEET_TOTAL")).toBe("BALANCE_SHEET_TOTAL");
    expect(tested("PROFIT")).toBeNull();
  });

  it("shows an item whose quote is missing as having no words", () => {
    const call = readCallState({
      conditions: [{ id: "c1", number: "1", text: "Registered" }],
    });
    expect(call?.conditions[0]?.source).toEqual({
      fileId: "",
      page: null,
      words: "",
    });
  });
});

describe("words", () => {
  it("fills a sentence and leaves an unknown name as it is", () => {
    expect(
      fill("{name} {number}: {missing}", { name: "Condition", number: 4 }),
    ).toBe("Condition 4: {missing}");
  });

  it("writes a moment as the day and time where we are", () => {
    expect(ourDay("2027-03-01T23:30:00.000Z")).toBe("2 Mar 2027");
    expect(ourMoment("2027-03-01T23:30:00.000Z")).toBe("2 Mar 2027, 00:30");
    expect(ourDay(null)).toBe("");
    expect(ourMoment("never")).toBe("");
  });

  it("never moves a stored day to another zone", () => {
    expect(storedDay("2027-11-01T00:00:00.000Z")).toBe("1 Nov 2027");
  });

  it("writes an amount with its currency, euros by default", () => {
    expect(money(70000, "EUR")).toBe("€70,000");
    expect(money(70000.5, "EUR")).toBe("€70,000.50");
    // A call without a currency is never shown in euros.
    expect(money(70000.5, null)).toBe("70,000.50 (currency not given)");
    expect(plainNumber(1500)).toBe("1,500");
    expect(money(1200, "chf")).toContain("CHF");
    expect(money(1200, "not a code")).toBe("1,200 NOT A CODE");
  });
});

describe("a page of a file", () => {
  const page =
    "4.2 Eligibility\nApplicants must be registered\n  in the region for two years.";

  it("marks the quoted words whatever white space lies between them", () => {
    expect(markQuote(page, "registered in the region")).toEqual({
      before: "4.2 Eligibility\nApplicants must be ",
      marked: "registered\n  in the region",
      after: " for two years.",
    });
  });

  it("marks nothing when the words are not there, or there are none", () => {
    expect(markQuote(page, "registered abroad")).toBeNull();
    expect(markQuote(page, "  ")).toBeNull();
  });

  it("takes words with signs a pattern would misread", () => {
    expect(markQuote("Costs (max. 70%) are paid.", "(max. 70%)")?.marked).toBe(
      "(max. 70%)",
    );
  });

  it("says whether the words are on the page by the reading job's rule", () => {
    expect(isOnPage(page, "registered in the region")).toBe(true);
    expect(isOnPage(page, "registered abroad")).toBe(false);
  });
});

describe("what the last reading left out", () => {
  it("reads why a reading failed and what it left out, and nothing from a call read before either was kept", () => {
    const call = readCallState({
      reading: "FAILED",
      readingProblem: "BAD_ANSWER",
      files: [
        { id: GUIDE, name: "Navodila za prijavitelje", pages: 40 },
        { id: "file-contract", name: "Vzorec pogodbe", pages: 48 },
      ],
      leftOut: [
        { fileId: GUIDE, pagesRead: 30 },
        { fileId: "file-contract", pagesRead: 0 },
        { fileId: "file-gone", pagesRead: 0 },
        { fileId: 7 },
      ],
    });
    expect(call?.readingProblem).toBe("BAD_ANSWER");
    expect(call?.leftOut).toHaveLength(3);
    expect(call === null ? [] : leftOutFiles(call)).toEqual([
      {
        fileId: GUIDE,
        name: "Navodila za prijavitelje",
        pagesRead: 30,
        readBy: null,
        noText: false,
      },
      {
        fileId: "file-contract",
        name: "Vzorec pogodbe",
        pagesRead: 0,
        readBy: null,
        noText: false,
      },
    ]);
    const older = aCall();
    expect(older.leftOut).toBeNull();
    expect(older.readingProblem).toBeNull();
    expect(older.filesReadByHand).toBeNull();
    expect(leftOutFiles(older)).toEqual([]);
  });

  it("says how much of each file was read, one page or many, and who checked it", () => {
    const line = (
      pagesRead: number,
      readBy: { by: string; at: string } | null = null,
    ) => ({
      fileId: GUIDE,
      name: "Navodila",
      pagesRead,
      readBy,
      noText: false,
    });
    const nameOf = (address: string) => (address === "0xa1" ? "Ana" : address);
    const dayOf = () => "2 Mar 2027";
    expect(leftOutStatus(line(0), nameOf, dayOf)).toBe("Not read");
    expect(leftOutStatus(line(1), nameOf, dayOf)).toBe(
      "Only the first page was read",
    );
    expect(leftOutStatus(line(5), nameOf, dayOf)).toBe(
      "Only the first 5 pages were read",
    );
    expect(
      leftOutStatus(
        line(5, { by: "0xa1", at: "2027-03-02T09:00:00.000Z" }),
        nameOf,
        dayOf,
      ),
    ).toBe("Checked by Ana, 2 Mar 2027");
    expect(unreadConfirmNote(0)).toBeNull();
    expect(unreadConfirmNote(1)).toBe(
      "1 file wasn't read in full and nobody has checked it. You can still confirm the reading.",
    );
    expect(unreadConfirmNote(3)).toContain("3 files weren't read in full");
  });

  it("says who read a left-out file by hand, and leaves nothing unread once every file is read", () => {
    const files = [
      { id: GUIDE, name: "Navodila za prijavitelje", pages: 40 },
      { id: "file-contract", name: "Vzorec pogodbe", pages: 48 },
    ];
    const leftOut = [
      { fileId: GUIDE, pagesRead: 30 },
      { fileId: "file-contract", pagesRead: 0 },
    ];
    const mark = {
      fileId: "file-contract",
      by: "0xa1",
      at: "2027-03-02T09:00:00.000Z",
    };
    const partly = readCallState({
      files,
      leftOut,
      filesReadByHand: [mark, { fileId: 7 }, { fileId: GUIDE, by: "0xb2" }],
    });
    expect(partly?.filesReadByHand).toEqual([mark]);
    expect(partly === null ? [] : leftOutFiles(partly)).toMatchObject([
      { fileId: GUIDE, readBy: null },
      { fileId: "file-contract", readBy: { by: "0xa1", at: mark.at } },
    ]);
    expect(
      partly === null ? [] : unreadLeftOut(partly).map((line) => line.fileId),
    ).toEqual([GUIDE]);
    const all = readCallState({
      files,
      leftOut,
      filesReadByHand: [mark, { ...mark, fileId: GUIDE }],
    });
    expect(all === null ? [] : unreadLeftOut(all)).toEqual([]);
    expect(all === null ? [] : leftOutFiles(all)).toHaveLength(2);
  });
});
