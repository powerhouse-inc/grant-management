/**
 * The Call screen walks a person through three steps, one open at a time:
 * check the call, check that we can apply, decide. A step is done when its
 * work is recorded; the first step not done is the current one. Feedback: a
 * person is led step by step, not shown everything at once.
 */
export type CallStepId = "CHECK" | "RULES" | "DECIDE";
export type CallStepState = "DONE" | "CURRENT" | "LATER";

export const CALL_STEPS: readonly CallStepId[] = ["CHECK", "RULES", "DECIDE"];

export type CallProgress = {
  /** A person confirmed the current reading. */
  confirmed: boolean;
  /** Conditions that apply and nobody has judged. */
  notJudged: number;
  /** Conditions judged "not known": a company fact is missing, so a person still has work. */
  notKnown: number;
  /** Conditions that apply. None at all is a reason to look, not a pass. */
  applies: number;
  /** The application has left Considering: Go, No-go or missed. */
  decided: boolean;
};

/** How each step stands, and which one is current (null when all are done). */
export function callSteps(progress: CallProgress): {
  states: Record<CallStepId, CallStepState>;
  current: CallStepId | null;
} {
  const done: Record<CallStepId, boolean> = {
    CHECK: progress.confirmed,
    RULES:
      progress.confirmed &&
      progress.applies > 0 &&
      progress.notJudged === 0 &&
      progress.notKnown === 0,
    DECIDE: progress.decided,
  };
  // A decision taken ends the walk, whatever was left before it.
  const current = progress.decided
    ? null
    : (CALL_STEPS.find((id) => !done[id]) ?? null);
  const states = {} as Record<CallStepId, CallStepState>;
  for (const id of CALL_STEPS) {
    states[id] =
      id === current
        ? "CURRENT"
        : done[id] || progress.decided
          ? "DONE"
          : "LATER";
  }
  return { states, current };
}
