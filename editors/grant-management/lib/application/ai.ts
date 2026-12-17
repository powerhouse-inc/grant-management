/**
 * What the AI rule means on the screen. The application's own rule governs
 * its reducers. The call's own rule is read as well, because a funder's ban
 * closes what a decider opened: `askModel` refuses then, so the screen
 * doesn't offer it.
 */
import type { AiRuleKind, ApplicationState, CallView } from "./types.js";

/** The rule to show: the funder's ban when there is one, else the application's rule. */
export function shownAiRule(
  state: Pick<ApplicationState, "aiRule">,
  call: CallView | null,
): AiRuleKind {
  return call?.aiRule?.rule === "BANNED" ? "BANNED" : state.aiRule;
}

/** True when drafting and review may be offered at all. */
export function aiOffered(
  state: Pick<ApplicationState, "aiRule">,
  call: CallView | null,
): boolean {
  const rule = shownAiRule(state, call);
  return rule === "ALLOWED" || rule === "DISCLOSE";
}

/** True when the call bans AI and the application has not taken the ban over yet. */
export function banNotCopied(
  state: Pick<ApplicationState, "aiRule">,
  call: CallView | null,
): boolean {
  return call?.aiRule?.rule === "BANNED" && state.aiRule !== "BANNED";
}

/** True when any text or judgement of a model is left in the application. */
export function hasAiText(
  state: Pick<ApplicationState, "rows" | "judgements">,
): boolean {
  return (
    state.rows.some((row) =>
      row.statements.some((each) => each.madeBy === "MODEL"),
    ) || state.judgements.some((each) => each.madeBy === "MODEL")
  );
}
