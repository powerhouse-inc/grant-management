/**
 * A coded finding as the Application screen says it: from the strings file
 * when the finding carries its values, so a translation reaches it, and as
 * stored otherwise. Amounts are written in the call's currency.
 */
import {
  findingSentence,
  type FindingParams,
  type FindingWords,
} from "../../kit/rules/finding-text.js";
import { strings } from "../../ui/strings.js";
import { formatDay } from "../dates.js";
import { formatAmount } from "./text.js";

/** The screen's words for findings, with amounts in `currency`. */
export function findingWords(currency?: string | null): FindingWords {
  return {
    ...strings.checks,
    money: (amount) => formatAmount(amount, currency),
    day: formatDay,
  };
}

/** The sentence to show for a finding. */
export function saidFinding(
  finding: { check: string; text: string; params?: FindingParams | null },
  currency?: string | null,
): string {
  return findingSentence(finding, findingWords(currency));
}
