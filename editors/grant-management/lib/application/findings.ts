/**
 * Findings: giving a coded finding an id that stays the same from one run
 * of the checks to the next, sorting findings to the row, the budget or
 * the application they concern, and finding the part of the call a
 * blocking one rests on.
 */
export {
  codedFindingId,
  toCheckFindings,
  type CheckFindingInput,
} from "../../kit/rules/finding-id.js";
import { requirementFocus, type CallFocus } from "../routes.js";
import type { ApplicationState, CallView, Finding, Row } from "./types.js";

/** Where a budget finding is shown: beside the amount requested, or over the whole budget. */
export type BudgetPlace = "REQUESTED" | "BUDGET";

const ABOUT_THE_REQUEST = new Set([
  "budget.no-request",
  "budget.over-eligible",
  "budget.over-rate",
  "budget.over-max",
  "budget.below-min",
]);

export function budgetPlace(check: string): BudgetPlace {
  return ABOUT_THE_REQUEST.has(check) ? "REQUESTED" : "BUDGET";
}

export const isBudgetCheck = (check: string) => check.startsWith("budget.");
export const isFormCheck = (check: string) => check.startsWith("form.");

type Placed = Pick<Finding, "check" | "rowId">;

export type FindingGroups<T extends Placed> = {
  /** Findings about one row, by the row's id. */
  byRow: Map<string, T[]>;
  /** Findings about the budget and the amount requested. */
  budget: T[];
  /** Findings about the application as a whole, or about a row that no longer exists. */
  general: T[];
};

/** Sorts findings to the row, the budget or the application they concern. */
export function groupFindings<T extends Placed>(
  findings: readonly T[],
  rows: readonly Pick<Row, "id">[],
): FindingGroups<T> {
  const rowIds = new Set(rows.map((row) => row.id));
  const groups: FindingGroups<T> = {
    byRow: new Map(),
    budget: [],
    general: [],
  };
  for (const finding of findings) {
    if (isBudgetCheck(finding.check)) {
      groups.budget.push(finding);
    } else if (finding.rowId != null && rowIds.has(finding.rowId)) {
      const list = groups.byRow.get(finding.rowId) ?? [];
      list.push(finding);
      groups.byRow.set(finding.rowId, list);
    } else {
      groups.general.push(finding);
    }
  }
  return groups;
}

/** The findings that stop the package to submit. A blocking finding is never closed by hand. */
export function blockers<T extends Pick<Finding, "blocks">>(
  findings: readonly T[],
): T[] {
  return findings.filter((each) => each.blocks);
}

/** How many findings still need a person: open, whether they block or not. */
export function openCount(findings: readonly Pick<Finding, "state">[]): number {
  return findings.filter((each) => each.state === "OPEN").length;
}

/**
 * The part of the call a coded finding rests on: a requirement of the call,
 * the funder's rule on AI, or the call's details (its amounts and funding
 * rate).
 */
export type CallSource =
  | { kind: "REQUIREMENT"; requirementId: string; number: string }
  | { kind: "AI_RULE" }
  | { kind: "DETAILS" };

/** Checks that test a row against what its requirement says: whether it is mandatory, its limit, copies, age or formats. */
const FROM_REQUIREMENT = new Set([
  "row.missing",
  "row.over-limit",
  "row.too-few-copies",
  "row.same-supplier",
  "evidence.too-old",
  "evidence.wrong-format",
]);
const FROM_AI_RULE = new Set(["ai.banned-text", "ai.banned-judgement"]);
const FROM_DETAILS = new Set([
  "budget.over-rate",
  "budget.over-max",
  "budget.below-min",
]);

/**
 * Where on the call an open blocking finding of the checks comes from, so
 * a person who finds the call wrong can correct it there. Only a new run of
 * the checks closes a blocker. Null when the fault is ours alone, such as a
 * file that is gone, expired or signed by someone else, or a budget that
 * doesn't add up; and for an item the application added itself, or one the
 * call no longer has.
 */
export function callSourceOf(
  finding: Pick<Finding, "from" | "check" | "blocks" | "state" | "rowId">,
  rows: readonly Pick<Row, "id" | "askedById">[],
  call: Pick<CallView, "requirements"> | null,
): CallSource | null {
  if (finding.from !== "CODE" || !finding.blocks || finding.state !== "OPEN") {
    return null;
  }
  if (FROM_AI_RULE.has(finding.check)) return { kind: "AI_RULE" };
  if (FROM_DETAILS.has(finding.check)) return { kind: "DETAILS" };
  const unsigned = finding.check === "evidence.unsigned";
  if (!FROM_REQUIREMENT.has(finding.check) && !unsigned) return null;
  const row = rows.find((each) => each.id === finding.rowId);
  const requirement = call?.requirements.find(
    (each) => each.id === row?.askedById,
  );
  if (requirement === undefined || requirement.gone) return null;
  // The call asks for a signature only through a declaration. Any other file is signed for its own kind.
  if (unsigned && requirement.kind !== "DECLARATION") return null;
  return {
    kind: "REQUIREMENT",
    requirementId: requirement.id,
    number: requirement.number,
  };
}

/** Where the Call screen opens for a finding's source. */
export function callFocusOf(source: CallSource): CallFocus {
  switch (source.kind) {
    case "REQUIREMENT":
      return requirementFocus(source.requirementId);
    case "AI_RULE":
      return "ai-rule";
    case "DETAILS":
      return "details";
  }
}

export type StandingLine = {
  key: string;
  name: string;
  standing: "MISSING" | "WEAK" | "NOT_JUDGED" | "STRONG";
  because: string | null;
  quote: string | null;
};

/** The order a person works in: what is missing first, what is strong last. */
const STANDING_ORDER: StandingLine["standing"][] = [
  "MISSING",
  "WEAK",
  "NOT_JUDGED",
  "STRONG",
];

/**
 * How the package stood on each criterion at the last review, the weakest
 * first. A criterion of the call the review gave no sound answer on is
 * listed as not judged, so none goes unseen. Empty before a review.
 */
export function standingsOf(
  reviewed: ApplicationState["criteriaReviewed"],
  call: Pick<CallView, "criteria"> | null,
): StandingLine[] {
  if (reviewed == null) return [];
  const judged = reviewed.map((each, index) => ({
    key: each.criterionId ?? `said-${index}`,
    name: each.name,
    standing: each.standing,
    because: each.because,
    quote: each.quote ?? null,
  }));
  const open = (call?.criteria ?? [])
    .filter(
      (each) =>
        !each.gone && !reviewed.some((one) => one.criterionId === each.id),
    )
    .map((each) => ({
      key: each.id,
      name: each.name,
      standing: "NOT_JUDGED" as const,
      because: null,
      quote: null,
    }));
  return [...judged, ...open].toSorted(
    (a, b) =>
      STANDING_ORDER.indexOf(a.standing) - STANDING_ORDER.indexOf(b.standing),
  );
}
