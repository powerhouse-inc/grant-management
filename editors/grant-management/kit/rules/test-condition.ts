/**
 * Decides a condition from the company's facts and awards when the condition
 * carries a test. It answers met, not met, or which fact is missing. It never
 * guesses: a missing fact, facts that disagree, and a test it can't run are
 * all "not known".
 */
import type {
  RuleAward,
  RuleCondition,
  RuleFact,
  RuleFactTest,
  TestedFact,
} from "./types.js";

export type ConditionResult =
  | { outcome: "MET" | "NOT_MET"; factIds: string[]; awardIds: string[] }
  | {
      outcome: "NOT_KNOWN";
      missing: TestedFact;
      year: number | null;
      why: "MISSING" | "CONFLICTING" | "BAD_TEST" | "UNCONFIRMED";
    };

const SIZES = ["MICRO", "SMALL", "MEDIUM", "LARGE"];
const NUMBERS: readonly TestedFact[] = [
  "EMPLOYEES",
  "TURNOVER",
  "BALANCE_SHEET_TOTAL",
  "SHARE_CAPITAL",
  "RESEARCH_STAFF",
];
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const NUMBER = /^\d+(\.\d+)?$/;

const text = (value: string) => value.trim().toLowerCase();

/** A value as something that can be ordered, or null when this fact has no order or the value doesn't parse. */
function ordered(fact: TestedFact, value: string): number | string | null {
  const trimmed = value.trim();
  if (NUMBERS.includes(fact))
    return NUMBER.test(trimmed) ? Number(trimmed) : null;
  if (fact === "REGISTERED_ON") return DAY.test(trimmed) ? trimmed : null;
  if (fact === "SIZE") {
    const index = SIZES.indexOf(trimmed.toUpperCase());
    return index === -1 ? null : index;
  }
  return null;
}

/** True, false, or null when the test can't be run on this value. */
function compare(test: RuleFactTest, value: string): boolean | null {
  if (test.op === "ONE_OF" || test.op === "NONE_OF") {
    if (test.values.length === 0) return null;
    const listed = test.values.some((each) => text(each) === text(value));
    return test.op === "ONE_OF" ? listed : !listed;
  }
  const have = ordered(test.fact, value);
  const bounds = test.values.map((each) => ordered(test.fact, each));
  const wanted = test.op === "BETWEEN" ? 2 : 1;
  if (
    have === null ||
    bounds.length !== wanted ||
    bounds.some((bound) => bound === null)
  ) {
    return null;
  }
  const [low, high] = bounds as (number | string)[];
  if (test.op === "AT_LEAST") return have >= low;
  if (test.op === "AT_MOST") return have <= low;
  return have >= low && have <= high;
}

/** The facts to judge from: the year asked for, or the latest on file; confirmed ones first. */
function pick(test: RuleFactTest, facts: RuleFact[]): RuleFact[] {
  const ofKey = facts.filter((fact) => fact.key === test.fact);
  const year =
    test.year ??
    ofKey.reduce<number | null>((latest, fact) => {
      const each = fact.year ?? null;
      return each !== null && (latest === null || each > latest)
        ? each
        : latest;
    }, null);
  const ofYear = ofKey.filter((fact) => (fact.year ?? null) === year);
  const confirmed = ofYear.filter((fact) => fact.confirmedBy != null);
  return confirmed.length > 0 ? confirmed : ofYear;
}

/**
 * Facts only a person may settle. A company's size decides which calls it
 * may enter and at what rate, and the specification has a person enter it
 * with its source (§4.1). A model may propose one from a declaration, but
 * the check waits until a person confirms it.
 */
const PERSON_SETTLES: ReadonlySet<string> = new Set(["SIZE"]);

/**
 * Who made a fact: its `madeBy`, or for an older fact its source's kind.
 * Null when it says neither, and the fact is then judged as before.
 */
export function makerOf(fact: RuleFact): "PERSON" | "MODEL" | null {
  if (fact.madeBy != null) return fact.madeBy;
  const kind = fact.source?.kind;
  if (kind == null) return null;
  return kind === "PERSON" ? "PERSON" : "MODEL";
}

export function testCondition(
  condition: Pick<RuleCondition, "test">,
  company: { facts: RuleFact[]; awards: RuleAward[] },
): ConditionResult | null {
  const test = condition.test;
  if (test == null) return null;
  const unknown = (
    why: "MISSING" | "CONFLICTING" | "BAD_TEST" | "UNCONFIRMED",
  ): ConditionResult => ({
    outcome: "NOT_KNOWN",
    missing: test.fact,
    year: test.year ?? null,
    why,
  });

  if (test.fact === "EARLIER_AWARD") {
    if (
      (test.op !== "ONE_OF" && test.op !== "NONE_OF") ||
      test.values.length === 0
    ) {
      return unknown("BAD_TEST");
    }
    const wanted = test.values.map(text);
    const awards = company.awards.filter((award) =>
      wanted.includes(text(award.programme)),
    );
    const met = test.op === "ONE_OF" ? awards.length > 0 : awards.length === 0;
    return {
      outcome: met ? "MET" : "NOT_MET",
      factIds: [],
      awardIds: awards.map((award) => award.id),
    };
  }

  const found = pick(test, company.facts);
  if (found.length === 0) return unknown("MISSING");
  const facts = PERSON_SETTLES.has(test.fact)
    ? found.filter(
        (fact) => fact.confirmedBy != null || makerOf(fact) !== "MODEL",
      )
    : found;
  if (facts.length === 0) return unknown("UNCONFIRMED");
  if (new Set(facts.map((fact) => text(fact.value))).size > 1)
    return unknown("CONFLICTING");
  const met = compare(test, facts[0].value);
  if (met === null) return unknown("BAD_TEST");
  return {
    outcome: met ? "MET" : "NOT_MET",
    factIds: facts.map((fact) => fact.id),
    awardIds: [],
  };
}
