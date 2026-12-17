/**
 * Checks a budget: its sums, the call's limits, the funding rate and our own
 * share. Amounts are added in cents, so a sum never gains or loses a cent to
 * rounding. A funding rate is a percentage: 70 means the funder pays 70% of
 * the eligible costs.
 */
import type { RuleAward } from "./types.js";

export type CodeFinding = {
  /** Which check found it, such as `budget.over-rate`. Stable, so a finding can be matched to its fix. */
  check: string;
  /** True when the fault would get the application rejected. It stops the final package. */
  blocks: boolean;
  rowId: string | null;
  text: string;
};

export type BudgetLine = {
  id: string;
  amount: number;
  eligible: boolean;
  category?: string;
  description?: string;
};

export type BudgetResult = {
  total: number;
  eligible: number;
  /** The most the funder would pay, from the funding rate. Null when the call gives no rate. */
  maxRequest: number | null;
  /** What we pay ourselves. Worked out here, never stored. Null until an amount is requested. */
  ownShare: number | null;
  findings: CodeFinding[];
};

const cents = (amount: number) => Math.round(amount * 100);
const euros = (amount: number) => amount / 100;
const money = (amount: number) => euros(amount).toFixed(2);
const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

export function checkBudget(input: {
  lines: BudgetLine[];
  requested: number | null | undefined;
  call: {
    amountMin?: number | null;
    amountMax?: number | null;
    fundingRate?: number | null;
  };
  projectName?: string | null;
  awards?: RuleAward[];
}): BudgetResult {
  const total = input.lines.reduce((sum, line) => sum + cents(line.amount), 0);
  const eligible = input.lines.reduce(
    (sum, line) => sum + (line.eligible ? cents(line.amount) : 0),
    0,
  );
  const rate = input.call.fundingRate ?? null;
  const maxRequest =
    rate === null ? null : Math.floor((eligible * rate) / 100 + 1e-6);
  const findings: CodeFinding[] = [];
  const blocker = (check: string, text: string) =>
    findings.push({ check, blocks: true, rowId: null, text });

  if (input.requested == null) {
    if (input.lines.length > 0)
      blocker(
        "budget.no-request",
        "The budget has lines but no amount requested.",
      );
    return {
      total: euros(total),
      eligible: euros(eligible),
      maxRequest: maxRequest === null ? null : euros(maxRequest),
      ownShare: null,
      findings,
    };
  }

  const requested = cents(input.requested);
  if (requested > eligible) {
    blocker(
      "budget.over-eligible",
      `The request of ${money(requested)} is more than the eligible costs of ${money(eligible)}.`,
    );
  } else if (maxRequest !== null && requested > maxRequest) {
    blocker(
      "budget.over-rate",
      `The request of ${money(requested)} is over ${rate}% of the eligible costs, which is ${money(maxRequest)}.`,
    );
  }
  if (input.call.amountMax != null && requested > cents(input.call.amountMax)) {
    blocker(
      "budget.over-max",
      `The request of ${money(requested)} is over the call's maximum of ${money(cents(input.call.amountMax))}.`,
    );
  }
  if (input.call.amountMin != null && requested < cents(input.call.amountMin)) {
    blocker(
      "budget.below-min",
      `The request of ${money(requested)} is under the call's minimum of ${money(cents(input.call.amountMin))}.`,
    );
  }
  const project = input.projectName ?? "";
  for (const award of input.awards ?? []) {
    if (project.trim() !== "" && same(award.project, project)) {
      findings.push({
        check: "budget.similar-award",
        blocks: false,
        rowId: null,
        text: `${award.programme} already funded "${award.project}". Check that this budget asks for different work.`,
      });
    }
  }
  return {
    total: euros(total),
    eligible: euros(eligible),
    maxRequest: maxRequest === null ? null : euros(maxRequest),
    ownShare: euros(total - requested),
    findings,
  };
}
