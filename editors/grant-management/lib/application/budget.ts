/**
 * The budget as the screen shows it: the sums and the findings of
 * `checkBudget`, worked out again on every change, each finding at the
 * place it concerns.
 */
import { checkBudget, fundingRateFor } from "../../kit/rules/index.js";
import type { BudgetResult, CodeFinding } from "../../kit/rules/index.js";
import { budgetInput } from "./checks.js";
import type { CompanyFacts } from "./checks.js";
import { budgetPlace } from "./findings.js";
import { strings } from "../../ui/strings.js";
import { fill, parseAmount } from "./text.js";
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

/**
 * The words beside the most we may ask for: the rate it rests on, or why
 * there is none. A rate by company size is the most the funder pays, so it
 * says "up to" (ADR 0031).
 */
export function budgetRateWords(
  call: Pick<CallView, "fundingRate" | "fundingRatesBySize"> | null,
  company: CompanyFacts | null,
): string {
  const t = strings.application;
  const found =
    call === null ? null : fundingRateFor(call, company?.size ?? null);
  switch (found?.kind) {
    case "ONE":
      return fill(t.budgetRate, { rate: found.rate });
    case "BY_SIZE":
      return fill(t.budgetRateUpTo, {
        rate: found.rate,
        size: strings.call.sizeInSentence[found.size],
      });
    case "SIZE_UNKNOWN":
      return t.budgetRateSizeUnknown;
    case "NO_RATE_FOR_SIZE":
      return fill(t.budgetNoRateForSize, {
        size: strings.call.sizeInSentence[found.size],
      });
    default:
      return t.budgetNoRate;
  }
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
