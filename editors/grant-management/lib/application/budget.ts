/**
 * The budget as the screen shows it: the sums and the findings of
 * `checkBudget`, worked out again on every change, each finding at the
 * place it concerns.
 */
import { checkBudget } from "../../kit/rules/index.js";
import type { BudgetResult, CodeFinding } from "../../kit/rules/index.js";
import { budgetInput } from "./checks.js";
import type { CompanyFacts } from "./checks.js";
import { budgetPlace } from "./findings.js";
import { parseAmount } from "./text.js";
import type { ApplicationState, CallView } from "./types.js";

export type LiveBudget = {
  sums: BudgetResult;
  /** Findings about the amount requested, shown beside it. */
  aboutRequest: CodeFinding[];
  /** Findings about the budget as a whole. */
  aboutBudget: CodeFinding[];
};

export function liveBudget(
  state: Pick<ApplicationState, "budget" | "requested" | "brief">,
  call: CallView | null,
  company: CompanyFacts | null,
): LiveBudget {
  const sums = checkBudget(budgetInput(state, call, company));
  return {
    sums,
    aboutRequest: sums.findings.filter(
      (each) => budgetPlace(each.check) === "REQUESTED",
    ),
    aboutBudget: sums.findings.filter(
      (each) => budgetPlace(each.check) === "BUDGET",
    ),
  };
}

export type LineForm = {
  category: string;
  description: string;
  amount: string;
  eligible: boolean;
};

export type LineProblem = "CATEGORY" | "AMOUNT";

/** A budget line as `setBudgetLine` takes it, without its id. */
export function lineInput(
  form: LineForm,
):
  | { ok: true; value: Omit<LineForm, "amount"> & { amount: number } }
  | { ok: false; problem: LineProblem } {
  if (form.category.trim() === "") return { ok: false, problem: "CATEGORY" };
  const amount = parseAmount(form.amount);
  if (amount === null) return { ok: false, problem: "AMOUNT" };
  return {
    ok: true,
    value: {
      category: form.category.trim(),
      description: form.description.trim(),
      amount,
      eligible: form.eligible,
    },
  };
}

/**
 * What a typed field shows once the stored value changed elsewhere: the new
 * stored value, unless the person had already typed something different.
 */
export function followStored(
  field: string,
  storedBefore: string,
  storedNow: string,
): string {
  return field.trim() === storedBefore.trim() ? storedNow : field;
}
