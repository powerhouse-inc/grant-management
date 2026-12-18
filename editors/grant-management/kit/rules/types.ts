/**
 * The shapes the rules read. They name only the fields a rule needs, so the
 * state of a document model fits them as it is, and so does a row of the
 * index. Nothing here imports a document model, a reactor or an AI client.
 */

export type RuleRole = "ALONE" | "LEAD" | "PARTNER";

export type RuleStage =
  | "CONSIDERING"
  | "NO_GO"
  | "MISSED"
  | "PREPARING"
  | "SUBMITTED"
  | "ANSWERING"
  | "DECIDED"
  | "WITHDRAWN";

export type TestedFact =
  | "COUNTRY"
  | "REGION"
  | "LEGAL_FORM"
  | "REGISTERED_ON"
  | "MAIN_ACTIVITY"
  | "SIZE"
  | "EMPLOYEES"
  | "TURNOVER"
  | "BALANCE_SHEET_TOTAL"
  | "SHARE_CAPITAL"
  | "RESEARCH_STAFF"
  | "EARLIER_AWARD";

export type TestOp = "ONE_OF" | "NONE_OF" | "AT_LEAST" | "AT_MOST" | "BETWEEN";

export type RuleFactTest = {
  fact: TestedFact;
  year?: number | null;
  op: TestOp;
  values: string[];
};

export type RuleFact = {
  id: string;
  key: string;
  value: string;
  year?: number | null;
  confirmedBy?: string | null;
  /** Who made it. Older facts say it through their source's kind instead. */
  madeBy?: "PERSON" | "MODEL" | null;
  source?: { kind?: string | null } | null;
};

export type RuleAward = {
  id: string;
  programme: string;
  project: string;
  /** The day it was awarded, as midnight UTC. */
  awardedOn?: string | null;
};

export type RuleCondition = {
  id: string;
  number: string;
  appliesTo: "EVERYONE" | "LEAD" | "PARTNER";
  group?: string | null;
  gone: boolean;
  test?: RuleFactTest | null;
};

export type RuleCutOff = { at: string; timeKnown?: boolean; timeZone?: string };

/** A day as the `Date` scalar stores it: midnight UTC. */
export function asDay(day: string): string {
  return `${day.slice(0, 10)}T00:00:00.000Z`;
}

/** Whether a condition applies to us in this role. Applying alone, we are our own lead. */
export function appliesToRole(
  appliesTo: RuleCondition["appliesTo"],
  role: RuleRole,
): boolean {
  if (appliesTo === "EVERYONE") return true;
  return appliesTo === "PARTNER" ? role === "PARTNER" : role !== "PARTNER";
}
