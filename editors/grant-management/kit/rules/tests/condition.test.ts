import { describe, expect, it } from "vitest";
import { excludes } from "../excludes.js";
import { testCondition } from "../test-condition.js";
import type { RuleAward, RuleCondition, RuleFact } from "../types.js";

let next = 0;
const fact = (
  key: RuleFact["key"],
  value: string,
  over: Partial<RuleFact> = {},
): RuleFact => ({
  id: `f-${++next}`,
  key,
  value,
  year: null,
  confirmedBy: null,
  ...over,
});
const condition = (
  test: RuleCondition["test"],
  over: Partial<RuleCondition> = {},
): RuleCondition => ({
  id: `c-${++next}`,
  number: "1",
  appliesTo: "EVERYONE",
  group: null,
  gone: false,
  test,
  ...over,
});

// An invented start-up call: registered from 1 January 2025 to 28 February 2026, micro or small.
const registeredInWindow = condition({
  fact: "REGISTERED_ON",
  op: "BETWEEN",
  values: ["2025-01-01", "2026-02-28"],
  year: null,
});
const microOrSmall = condition({
  fact: "SIZE",
  op: "ONE_OF",
  values: ["MICRO", "SMALL"],
  year: null,
});

describe("a size only a person settles", () => {
  const judge = (...facts: RuleFact[]) =>
    testCondition(microOrSmall, { facts, awards: [] });

  it("waits for a person to confirm a size a model proposed", () => {
    const proposed = fact("SIZE", "SMALL", { madeBy: "MODEL" });
    expect(judge(proposed)).toMatchObject({
      outcome: "NOT_KNOWN",
      why: "UNCONFIRMED",
      missing: "SIZE",
    });
    // A proposal can't rule the company out either.
    expect(judge(fact("SIZE", "LARGE", { madeBy: "MODEL" }))).toMatchObject({
      outcome: "NOT_KNOWN",
      why: "UNCONFIRMED",
    });
    const confirmed = { ...proposed, confirmedBy: "0xabc" };
    expect(judge(confirmed)).toMatchObject({
      outcome: "MET",
      factIds: [confirmed.id],
    });
  });

  it("uses a size a person entered, and leaves a model's beside it out", () => {
    const entered = fact("SIZE", "MEDIUM", { madeBy: "PERSON" });
    const proposed = fact("SIZE", "SMALL", { madeBy: "MODEL" });
    expect(judge(entered, proposed)).toMatchObject({
      outcome: "NOT_MET",
      factIds: [entered.id],
    });
  });

  it("reads who made an older fact from its source, and keeps a fact that says nothing", () => {
    expect(
      judge(fact("SIZE", "SMALL", { source: { kind: "DOCUMENT" } })),
    ).toMatchObject({ outcome: "NOT_KNOWN", why: "UNCONFIRMED" });
    expect(
      judge(fact("SIZE", "SMALL", { source: { kind: "PERSON" } })),
    ).toMatchObject({ outcome: "MET" });
    expect(judge(fact("SIZE", "SMALL", { source: {} }))).toMatchObject({
      outcome: "MET",
    });
    expect(judge(fact("SIZE", "SMALL"))).toMatchObject({ outcome: "MET" });
  });

  it("still judges other facts a model proposed", () => {
    const registered = fact("REGISTERED_ON", "2025-06-01", { madeBy: "MODEL" });
    expect(
      testCondition(registeredInWindow, { facts: [registered], awards: [] }),
    ).toMatchObject({ outcome: "MET", factIds: [registered.id] });
  });
});

describe("testCondition", () => {
  it.each([
    ["2024-12-31", "NOT_MET"],
    ["2025-01-01", "MET"],
    ["2026-02-28", "MET"],
    ["2026-03-01", "NOT_MET"],
  ])(
    "judges a company registered on %s as %s for the start-up window",
    (day, outcome) => {
      const registered = fact("REGISTERED_ON", day);
      const result = testCondition(registeredInWindow, {
        facts: [registered],
        awards: [],
      });
      expect(result).toMatchObject({ outcome, factIds: [registered.id] });
    },
  );

  it("names the missing fact instead of guessing", () => {
    expect(
      testCondition(registeredInWindow, {
        facts: [fact("SIZE", "SMALL")],
        awards: [],
      }),
    ).toStrictEqual({
      outcome: "NOT_KNOWN",
      missing: "REGISTERED_ON",
      year: null,
      why: "MISSING",
    });
  });

  it("never says not known when the fact is on file", () => {
    const facts = [fact("SIZE", "SMALL"), fact("REGISTERED_ON", "2025-06-01")];
    expect(testCondition(microOrSmall, { facts, awards: [] })?.outcome).toBe(
      "MET",
    );
    expect(
      testCondition(registeredInWindow, { facts, awards: [] })?.outcome,
    ).toBe("MET");
    expect(
      testCondition(microOrSmall, {
        facts: [fact("SIZE", "MEDIUM")],
        awards: [],
      })?.outcome,
    ).toBe("NOT_MET");
  });

  it("returns nothing for a condition code can't decide", () => {
    expect(
      testCondition(condition(null), { facts: [], awards: [] }),
    ).toBeNull();
  });

  it("prefers the confirmed value, and says not known when unconfirmed values disagree", () => {
    const disagree = [fact("SIZE", "SMALL"), fact("SIZE", "LARGE")];
    expect(
      testCondition(microOrSmall, { facts: disagree, awards: [] }),
    ).toMatchObject({
      outcome: "NOT_KNOWN",
      why: "CONFLICTING",
    });
    const confirmed = fact("SIZE", "LARGE", { confirmedBy: "0xabc" });
    expect(
      testCondition(microOrSmall, {
        facts: [fact("SIZE", "SMALL"), confirmed],
        awards: [],
      }),
    ).toMatchObject({
      outcome: "NOT_MET",
      factIds: [confirmed.id],
    });
    const agree = [fact("SIZE", "SMALL"), fact("SIZE", "SMALL")];
    expect(
      testCondition(microOrSmall, { facts: agree, awards: [] })?.outcome,
    ).toBe("MET");
  });

  it("uses the year the test names, or else the latest year on file", () => {
    const facts = [
      fact("TURNOVER", "900000", { year: 2024 }),
      fact("TURNOVER", "2500000", { year: 2025 }),
    ];
    const under2m = (year: number | null) =>
      condition({ fact: "TURNOVER", op: "AT_MOST", values: ["2000000"], year });
    expect(testCondition(under2m(2024), { facts, awards: [] })?.outcome).toBe(
      "MET",
    );
    expect(testCondition(under2m(2025), { facts, awards: [] })?.outcome).toBe(
      "NOT_MET",
    );
    expect(testCondition(under2m(null), { facts, awards: [] })?.outcome).toBe(
      "NOT_MET",
    );
    expect(testCondition(under2m(2023), { facts, awards: [] })).toMatchObject({
      outcome: "NOT_KNOWN",
      missing: "TURNOVER",
      year: 2023,
    });
  });

  it("tests the balance sheet total as a number, by year", () => {
    const facts = [
      fact("BALANCE_SHEET_TOTAL", "41000000", { year: 2024 }),
      fact("BALANCE_SHEET_TOTAL", "44000000", { year: 2025 }),
    ];
    const underSmeLimit = (year: number | null) =>
      condition({
        fact: "BALANCE_SHEET_TOTAL",
        op: "AT_MOST",
        values: ["43000000"],
        year,
      });
    expect(
      testCondition(underSmeLimit(2024), { facts, awards: [] })?.outcome,
    ).toBe("MET");
    expect(
      testCondition(underSmeLimit(null), { facts, awards: [] })?.outcome,
    ).toBe("NOT_MET");
    expect(
      testCondition(underSmeLimit(2025), {
        facts: [fact("TURNOVER", "1000", { year: 2025 })],
        awards: [],
      }),
    ).toMatchObject({ outcome: "NOT_KNOWN", missing: "BALANCE_SHEET_TOTAL" });
  });

  it("compares numbers, sizes and text the way each fact needs", () => {
    const facts = [
      fact("EMPLOYEES", "9.5", { year: 2025 }),
      fact("SIZE", "SMALL"),
      fact("COUNTRY", "SI"),
      fact("LEGAL_FORM", "d.o.o."),
    ];
    const run = (test: RuleCondition["test"]) =>
      testCondition(condition(test), { facts, awards: [] })?.outcome;
    expect(
      run({ fact: "EMPLOYEES", op: "AT_LEAST", values: ["10"], year: null }),
    ).toBe("NOT_MET");
    expect(
      run({
        fact: "EMPLOYEES",
        op: "BETWEEN",
        values: ["1", "9.5"],
        year: null,
      }),
    ).toBe("MET");
    expect(
      run({ fact: "SIZE", op: "AT_MOST", values: ["MEDIUM"], year: null }),
    ).toBe("MET");
    expect(
      run({ fact: "SIZE", op: "AT_LEAST", values: ["MEDIUM"], year: null }),
    ).toBe("NOT_MET");
    expect(
      run({ fact: "COUNTRY", op: "NONE_OF", values: ["AT", "si"], year: null }),
    ).toBe("NOT_MET");
    expect(
      run({
        fact: "LEGAL_FORM",
        op: "ONE_OF",
        values: [" D.O.O. "],
        year: null,
      }),
    ).toBe("MET");
  });

  it("says not known for a test it can't run, rather than passing it", () => {
    const facts = [
      fact("COUNTRY", "SI"),
      fact("EMPLOYEES", "many", { year: 2025 }),
    ];
    const run = (test: RuleCondition["test"]) =>
      testCondition(condition(test), { facts, awards: [] });
    expect(
      run({ fact: "COUNTRY", op: "AT_LEAST", values: ["SI"], year: null }),
    ).toMatchObject({ why: "BAD_TEST" });
    expect(
      run({ fact: "EMPLOYEES", op: "BETWEEN", values: ["1"], year: null }),
    ).toMatchObject({ why: "BAD_TEST" });
    expect(
      run({ fact: "EMPLOYEES", op: "AT_MOST", values: ["50"], year: null }),
    ).toMatchObject({ why: "BAD_TEST" });
    expect(
      run({ fact: "COUNTRY", op: "ONE_OF", values: [], year: null }),
    ).toMatchObject({ why: "BAD_TEST" });
  });

  it("says not known for a day or a size it can't read", () => {
    const run = (test: RuleCondition["test"], facts: RuleFact[]) =>
      testCondition(condition(test), { facts, awards: [] });
    const window = {
      fact: "REGISTERED_ON" as const,
      op: "AT_LEAST" as const,
      values: ["2025-01-01"],
      year: null,
    };
    expect(run(window, [fact("REGISTERED_ON", "last spring")])).toMatchObject({
      why: "BAD_TEST",
    });
    expect(run(window, [fact("REGISTERED_ON", "2025-01-01")])?.outcome).toBe(
      "MET",
    );
    const size = {
      fact: "SIZE" as const,
      op: "AT_MOST" as const,
      values: ["SMALL"],
      year: null,
    };
    expect(run(size, [fact("SIZE", "TINY")])).toMatchObject({
      why: "BAD_TEST",
    });
    expect(
      run({ ...size, year: undefined }, [
        fact("SIZE", "micro", { year: undefined, confirmedBy: undefined }),
      ])?.outcome,
    ).toBe("MET");
  });

  it("tests an earlier award against the company's awards", () => {
    const award: RuleAward = {
      id: "a-1",
      programme: "Example Start-up Fund 2025",
      project: "Pilot",
    };
    const noEarlierWin = condition({
      fact: "EARLIER_AWARD",
      op: "NONE_OF",
      values: ["example start-up fund 2025"],
      year: null,
    });
    expect(
      testCondition(noEarlierWin, { facts: [], awards: [] }),
    ).toMatchObject({ outcome: "MET", awardIds: [] });
    expect(
      testCondition(noEarlierWin, { facts: [], awards: [award] }),
    ).toMatchObject({
      outcome: "NOT_MET",
      awardIds: ["a-1"],
    });
    const needsEarlierWin = condition({ ...noEarlierWin.test!, op: "ONE_OF" });
    expect(
      testCondition(needsEarlierWin, { facts: [], awards: [award] })?.outcome,
    ).toBe("MET");
    expect(
      testCondition(condition({ ...noEarlierWin.test!, op: "AT_LEAST" }), {
        facts: [],
        awards: [],
      }),
    ).toMatchObject({
      why: "BAD_TEST",
    });
  });

  describe("matching an earlier award's programme", () => {
    const noWinOf = (values: string[], year: number | null = null) =>
      condition({ fact: "EARLIER_AWARD", op: "NONE_OF", values, year });
    const won = (programme: string, awardedOn?: string | null): RuleAward => ({
      id: "a-1",
      programme,
      project: "Pilot",
      awardedOn,
    });
    const judge = (test: RuleCondition, award: RuleAward) =>
      testCondition(test, { facts: [], awards: [award] });

    it("doesn't count case, accents or punctuation", () => {
      expect(
        judge(
          noWinOf(["Example Start-up Fund 2025"]),
          won("EXAMPLE START UP FUND, 2025"),
        ),
      ).toMatchObject({ outcome: "NOT_MET", awardIds: ["a-1"] });
      expect(
        judge(noWinOf(["Fundación Ejemplo"]), won("fundacion ejemplo")),
      ).toMatchObject({ outcome: "NOT_MET" });
    });

    it("takes a year in one name as the year the award was made", () => {
      expect(
        judge(
          noWinOf(["Example Start-up Fund 2025"]),
          won("Example Start-up Fund", "2025-06-01T00:00:00.000Z"),
        ),
      ).toMatchObject({ outcome: "NOT_MET", awardIds: ["a-1"] });
    });

    it("doesn't count an award from another year than the one asked for", () => {
      expect(
        judge(
          noWinOf(["Example Start-up Fund"], 2025),
          won("Example Start-up Fund", "2024-06-01T00:00:00.000Z"),
        ),
      ).toMatchObject({ outcome: "MET", awardIds: [] });
      expect(
        judge(
          noWinOf(["Example Start-up Fund"], 2025),
          won("Example Start-up Fund", "2025-06-01T00:00:00.000Z"),
        ),
      ).toMatchObject({ outcome: "NOT_MET" });
      expect(
        judge(
          noWinOf(["Example Start-up Fund 2025"]),
          won("Example Start-up Fund 2024"),
        ),
      ).toMatchObject({ outcome: "MET" });
    });

    it("asks a person when one name holds the other, instead of calling it met", () => {
      expect(
        judge(noWinOf(["Example Fund"]), won("Example Fund for Start-ups")),
      ).toMatchObject({
        outcome: "NOT_KNOWN",
        why: "UNSURE_MATCH",
        awardIds: ["a-1"],
      });
      expect(
        judge(
          noWinOf(["Example Start-up Fund"], 2025),
          won("Example Start-up Fund"),
        ),
      ).toMatchObject({ outcome: "NOT_KNOWN", why: "UNSURE_MATCH" });
      const call = {
        id: "call-a",
        conditions: [noWinOf(["Example Fund"])],
      };
      expect(
        excludes({
          call,
          company: { facts: [], awards: [won("Example Fund for Start-ups")] },
          others: [],
        }),
      ).toStrictEqual([]);
    });

    it("keeps a sure match when another award only may match", () => {
      const result = testCondition(noWinOf(["Example Fund"]), {
        facts: [],
        awards: [
          won("Example Fund for Start-ups"),
          { ...won("Example Fund"), id: "a-2" },
        ],
      });
      expect(result).toMatchObject({ outcome: "NOT_MET", awardIds: ["a-2"] });
    });

    it("tells a different programme apart", () => {
      expect(judge(noWinOf(["P2"]), won("P2R"))).toMatchObject({
        outcome: "MET",
      });
    });
  });
});

describe("excludes", () => {
  const company = { facts: [], awards: [] as RuleAward[] };

  it("rules out a call when we already apply to another call of the same group", () => {
    const call = {
      id: "call-a",
      conditions: [
        condition(null, { group: "start-up-2026" }),
        condition(null, { group: "old", gone: true }),
      ],
    };
    const others = [
      {
        applicationId: "app-1",
        callId: "call-b",
        groups: ["start-up-2026"],
        stage: "PREPARING" as const,
      },
      {
        applicationId: "app-2",
        callId: "call-c",
        groups: ["start-up-2026"],
        stage: "NO_GO" as const,
      },
      {
        applicationId: "app-3",
        callId: "call-d",
        groups: ["old"],
        stage: "SUBMITTED" as const,
      },
      {
        applicationId: "app-4",
        callId: "call-a",
        groups: ["start-up-2026"],
        stage: "PREPARING" as const,
      },
    ];
    expect(excludes({ call, company, others })).toStrictEqual([
      {
        kind: "SAME_GROUP",
        group: "start-up-2026",
        applicationId: "app-1",
        callId: "call-b",
      },
    ]);
  });

  it("rules out a call because of a past award", () => {
    const noEarlierWin = condition({
      fact: "EARLIER_AWARD",
      op: "NONE_OF",
      values: ["Example Start-up Fund 2025"],
      year: null,
    });
    const award = {
      id: "a-1",
      programme: "Example Start-up Fund 2025",
      project: "Pilot",
    };
    const call = { id: "call-a", conditions: [noEarlierWin, microOrSmall] };
    expect(
      excludes({ call, company: { facts: [], awards: [award] }, others: [] }),
    ).toStrictEqual([
      { kind: "PAST_AWARD", conditionId: noEarlierWin.id, awardIds: ["a-1"] },
    ]);
    expect(excludes({ call, company, others: [] })).toStrictEqual([]);
  });

  it("applies a partner's condition to a partner only", () => {
    const partnerOnly = condition(
      {
        fact: "EARLIER_AWARD",
        op: "NONE_OF",
        values: ["Example Start-up Fund 2025"],
        year: null,
      },
      { appliesTo: "PARTNER" },
    );
    const awarded = {
      facts: [],
      awards: [
        {
          id: "a-1",
          programme: "Example Start-up Fund 2025",
          project: "Pilot",
        },
      ],
    };
    const call = { id: "call-a", conditions: [partnerOnly] };
    expect(
      excludes({ call, company: awarded, others: [], role: "PARTNER" }),
    ).toHaveLength(1);
    expect(
      excludes({ call, company: awarded, others: [], role: "LEAD" }),
    ).toStrictEqual([]);
  });

  it("ignores a condition that doesn't apply to our role", () => {
    const leadOnly = condition(
      {
        fact: "EARLIER_AWARD",
        op: "NONE_OF",
        values: ["Example Start-up Fund 2025"],
        year: null,
      },
      { appliesTo: "LEAD" },
    );
    const award = {
      id: "a-1",
      programme: "Example Start-up Fund 2025",
      project: "Pilot",
    };
    const call = { id: "call-a", conditions: [leadOnly] };
    const awarded = { facts: [], awards: [award] };
    expect(
      excludes({ call, company: awarded, others: [], role: "PARTNER" }),
    ).toStrictEqual([]);
    expect(
      excludes({ call, company: awarded, others: [], role: "LEAD" }),
    ).toHaveLength(1);
    expect(
      excludes({ call, company: awarded, others: [], role: "ALONE" }),
    ).toHaveLength(1);
  });
});
