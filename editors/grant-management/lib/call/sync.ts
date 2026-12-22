/**
 * What `syncCall` is told: the call as it stands now, in the few fields the
 * application's reducer reads. A reducer can't read another document, so
 * the screen carries the call's version, deadline and items over.
 */
import { changedSince } from "../../kit/rules/changed-since.js";
import { aimedCutOff, defaultDecideBy } from "./cut-off.js";
import type { ApplicationState, CallState, CutOff } from "./types.js";

export type SyncCallInput = {
  callVersion: number;
  cutOff?: CutOff;
  decideBy?: string;
  requirements: {
    id: string;
    rowId: string;
    mandatory: boolean;
    gone: boolean;
    changedIn: number;
  }[];
  conditions: { id: string; gone: boolean; changedIn: number }[];
};

/**
 * @param newId gives the id of a row the reducer adds when a requirement has none
 */
export function syncCallInput(
  call: Pick<CallState, "version" | "dates" | "requirements" | "conditions">,
  application: Pick<
    ApplicationState,
    "cutOff" | "callVersion" | "rows" | "judgements"
  >,
  context: { now: string; newId: () => string },
): SyncCallInput {
  const cutOff = aimedCutOff(call, application.cutOff, context.now);
  // The reducer ignores this day when a person chose one.
  const decideBy = defaultDecideBy(cutOff, context.now);
  return {
    callVersion: call.version,
    ...(cutOff === null ? {} : { cutOff }),
    ...(decideBy === null ? {} : { decideBy }),
    requirements: call.requirements.map((requirement) => ({
      id: requirement.id,
      rowId: context.newId(),
      mandatory: requirement.mandatory,
      gone: requirement.gone,
      changedIn: changedSince(application, requirement.changedIn),
    })),
    conditions: call.conditions.map((condition) => ({
      id: condition.id,
      gone: condition.gone,
      changedIn: changedSince(application, condition.changedIn),
    })),
  };
}
