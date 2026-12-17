/**
 * Findings: giving a coded finding an id that stays the same from one run
 * of the checks to the next, and sorting findings to the row, the budget or
 * the application they concern.
 */
export {
  codedFindingId,
  toCheckFindings,
  type CheckFindingInput,
} from "../../kit/rules/finding-id.js";
import type { Finding, Row } from "./types.js";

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
