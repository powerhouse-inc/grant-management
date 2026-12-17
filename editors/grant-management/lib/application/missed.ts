/**
 * A missed application: what it still needs from a person, and the later
 * deadlines it can be reopened with. The reducer reopens it only with a
 * deadline later than the one it missed; these functions offer only those.
 */
import { decideByDefault } from "../../kit/rules/decide-by-default.js";
import type { ApplicationState, CallCutOff, CallView } from "./types.js";

/** The call's deadlines after the one the application missed. All of them when it missed none. */
export function laterCutOffs(
  call: Pick<CallView, "cutOffs"> | null,
  missed: Pick<CallCutOff, "at"> | null | undefined,
): CallCutOff[] {
  const all = call?.cutOffs ?? [];
  if (missed == null) return all;
  const missedAt = Date.parse(missed.at);
  return all.filter((each) => Date.parse(each.at) > missedAt);
}

/** The day to decide by for a deadline when nobody chose one, as midnight UTC. Null without a deadline. */
export function reopenDecideBy(
  cutOff: CallCutOff | null | undefined,
  now: string,
): string | null {
  return decideByDefault(cutOff, { now });
}

/** True when a missed application still waits for a person to say why. */
export function missedNeedsReason(
  state: Pick<ApplicationState, "stage" | "missedWhy">,
): boolean {
  return state.stage === "MISSED" && state.missedWhy == null;
}
