/**
 * The two rules on AI the Call screen shows: the funder's, kept on the
 * call, and ours, kept on the application. The stricter one holds. A ban
 * the funder wrote down can't be opened from the application.
 */
import type { AiRuleKind, ApplicationState, CallState } from "./types.js";

/** From the least strict to the strictest. */
const BY_STRICTNESS: readonly AiRuleKind[] = [
  "ALLOWED",
  "DISCLOSE",
  "NOT_STATED",
  "BANNED",
];

export function isStricter(rule: AiRuleKind, than: AiRuleKind): boolean {
  return BY_STRICTNESS.indexOf(rule) > BY_STRICTNESS.indexOf(than);
}

/** The funder's rule as the call holds it. A call that says nothing is "not stated". */
export function callRule(call: Pick<CallState, "aiRule">): AiRuleKind {
  return call.aiRule?.rule ?? "NOT_STATED";
}

/**
 * Who set the call's rule: a person, a reading of the call, or nobody yet.
 * A ban that a reading finds replaces a person's weaker rule and is then
 * the reading's.
 */
export function callRuleSetBy(
  call: Pick<CallState, "aiRule" | "setByPerson">,
): "PERSON" | "READING" | "NOBODY" {
  if (call.aiRule == null) return "NOBODY";
  return call.setByPerson.includes("aiRule") ? "PERSON" : "READING";
}

export type RulingAiRule = {
  /** The rule that holds: the stricter of the two. */
  rule: AiRuleKind;
  call: AiRuleKind;
  application: AiRuleKind | null;
  /** True when the funder bans AI. No rule on the application opens that. */
  funderBans: boolean;
  /** True when a reading of the call found the ban, and no person set it. */
  banFoundByReading: boolean;
  /** True when the application allows more than the call does, so the call's rule is the one that holds. */
  callHoldsBack: boolean;
};

export function rulingAiRule(
  call: Pick<CallState, "aiRule" | "setByPerson">,
  application: Pick<ApplicationState, "aiRule"> | null,
): RulingAiRule {
  const ofCall = callRule(call);
  const ofApplication = application?.aiRule ?? null;
  const funderBans = ofCall === "BANNED";
  const rule =
    ofApplication !== null && isStricter(ofApplication, ofCall)
      ? ofApplication
      : ofCall;
  return {
    rule,
    call: ofCall,
    application: ofApplication,
    funderBans,
    banFoundByReading: funderBans && callRuleSetBy(call) === "READING",
    callHoldsBack: ofApplication !== null && isStricter(ofCall, ofApplication),
  };
}

/** Drafting and review need "allowed" or "must be disclosed" on both sides. */
export function aiMayWrite(ruling: RulingAiRule): boolean {
  return ruling.rule === "ALLOWED" || ruling.rule === "DISCLOSE";
}
