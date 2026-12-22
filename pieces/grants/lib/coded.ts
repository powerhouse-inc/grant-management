/**
 * What code says about a condition that carries a plain test: met, not met
 * or not known, with the facts it rests on. Refresh stores it and the match
 * check takes it as decided, so both say the same (ADR 0053).
 */
import { testCondition } from "../../../editors/grant-management/kit/rules/test-condition.js";
import type { CallState, CompanyState } from "./documents.js";

type Condition = CallState["conditions"][number];

export type CodedAnswer = {
  outcome: "MET" | "NOT_MET" | "NOT_KNOWN";
  why: string;
  /** The facts and awards the answer rests on. */
  rests: (CompanyState["facts"][number] | CompanyState["awards"][number])[];
};

/** What a test asks for, in words. */
function wanted(test: NonNullable<Condition["test"]>): string {
  const [first, second] = test.values;
  switch (test.op) {
    case "ONE_OF":
      return `one of: ${test.values.join(", ")}`;
    case "NONE_OF":
      return `none of: ${test.values.join(", ")}`;
    case "AT_LEAST":
      return `at least ${first}`;
    case "AT_MOST":
      return `at most ${first}`;
    case "BETWEEN":
      return `from ${first} to ${second}`;
  }
}

/** Code's answer to a condition, or null when the condition carries no test. */
export function codedAnswer(
  condition: Condition,
  company: CompanyState,
): CodedAnswer | null {
  const test = condition.test ?? null;
  const result = testCondition(condition, company);
  if (test === null || result === null) return null;
  const name = `${test.fact}${test.year == null ? "" : ` for ${test.year}`}`;
  if (result.outcome === "NOT_KNOWN") {
    const maybe = company.awards.filter((award) =>
      (result.awardIds ?? []).includes(award.id),
    );
    const why = {
      MISSING: `The company has no fact for ${name}.`,
      CONFLICTING: `The company's facts for ${name} disagree.`,
      BAD_TEST: `The condition's test can't be run on ${name}.`,
      UNCONFIRMED: `A model proposed the company's ${name}, and a person hasn't confirmed it yet.`,
      UNSURE_MATCH: `The company has an award from ${maybe.map((award) => award.programme).join(", ")}, and code can't tell whether it is the programme the call means.`,
    }[result.why];
    return { outcome: "NOT_KNOWN", why, rests: maybe };
  }
  const facts = company.facts.filter((fact) =>
    result.factIds.includes(fact.id),
  );
  const awards = company.awards.filter((award) =>
    result.awardIds.includes(award.id),
  );
  const have =
    test.fact !== "EARLIER_AWARD"
      ? `The company's ${name} is ${facts[0]?.value}.`
      : awards.length > 0
        ? `The company has an award from ${awards.map((award) => award.programme).join(", ")}.`
        : "The company has no such award.";
  return {
    outcome: result.outcome,
    why: `${have} The call asks for ${wanted(test)}.`,
    rests: [...facts, ...awards],
  };
}
