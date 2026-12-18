/**
 * Where the Call screen opens when a link names a part of it, such as a
 * blocking finding that sends a person to correct the call: the step that
 * holds the part, and the element to bring into view.
 */
import { focusedRequirement, type CallFocus } from "../routes.js";
import type { CallStepId } from "./steps.js";

/** The decision panel. */
export const DECISION_ANCHOR = "gm-call-decision";
/** The funder's rule on AI, folded until opened. */
export const AI_RULE_ANCHOR = "gm-call-ai-rule";
/** The button that opens the call's details, its amounts and funding rate among them. */
export const DETAILS_ANCHOR = "gm-call-correct-details";

/** The card of one requirement. */
export function requirementAnchor(requirementId: string): string {
  return `gm-call-requirement-${requirementId}`;
}

/** The step that holds the part a focus names. */
export function stepOfFocus(focus: CallFocus): CallStepId {
  if (focus === "decision") return "DECIDE";
  if (focus === "details") return "CHECK";
  return "RULES";
}

/** The id of the element a focus brings into view. */
export function anchorOfFocus(focus: CallFocus): string {
  const requirementId = focusedRequirement(focus);
  if (requirementId !== null) return requirementAnchor(requirementId);
  if (focus === "decision") return DECISION_ANCHOR;
  return focus === "details" ? DETAILS_ANCHOR : AI_RULE_ANCHOR;
}
