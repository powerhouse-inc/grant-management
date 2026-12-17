/**
 * Why a call is ruled out for a company, in plain words: which condition,
 * which other call of the same group, or which past award.
 */
import { strings } from "../../ui/strings.js";
import type { GrantsRuledOut } from "../grants-types.js";

export type ReasonContext = {
  companyName(companyId: string): string | null;
  /** The title of another call we know about. */
  callTitle(callId: string): string | null;
  /** A past award of the company, as "project (programme)". */
  awardLabel(companyId: string, awardId: string): string | null;
};

const fill = (text: string, values: Record<string, string>): string =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

/** One reason as a sentence. */
export function reasonText(
  reason: GrantsRuledOut,
  context: ReasonContext,
): string {
  const text = strings.calls.reasons;
  const company =
    context.companyName(reason.companyId) ?? strings.calls.unnamedCompany;

  if (reason.kind === "FAILED_CONDITION") {
    return reason.conditionNumber
      ? fill(text.failedCondition, {
          company,
          number: reason.conditionNumber,
        })
      : fill(text.failedConditionUnnumbered, { company });
  }

  if (reason.kind === "SAME_GROUP") {
    const other =
      (reason.otherCallId && context.callTitle(reason.otherCallId)) ||
      text.anotherCall;
    return reason.group
      ? fill(text.sameGroup, { company, other, group: reason.group })
      : fill(text.sameGroupUnnamed, { company, other });
  }

  const awards = reason.awardIds
    .map((id) => context.awardLabel(reason.companyId, id))
    .filter((label): label is string => label !== null);
  const base =
    awards.length > 0
      ? fill(text.pastAward, { company, awards: awards.join("; ") })
      : fill(text.pastAwardUnnamed, { company });
  return reason.conditionNumber
    ? fill(text.pastAwardWithCondition, {
        reason: base,
        see: fill(text.pastAwardCondition, { number: reason.conditionNumber }),
      })
    : base;
}

/** Every reason of a call, as sentences, without repeats. */
export function reasonTexts(
  reasons: readonly GrantsRuledOut[],
  context: ReasonContext,
): string[] {
  return [...new Set(reasons.map((reason) => reasonText(reason, context)))];
}
