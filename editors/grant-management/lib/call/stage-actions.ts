/**
 * What a person may do on the Call screen, by the application's stage and
 * by who they are. It mirrors the reducers, so the screen can say why a
 * control is off. The reducers still decide: a refusal is always shown.
 */
import type { AllowedPerson, Stage } from "./types.js";

export type CallScreenAction =
  | "SET_APPLICANT"
  | "SET_DECIDE_BY"
  | "REQUEST_REFRESH"
  | "SYNC_CALL"
  | "JUDGE"
  | "CONFIRM_READING"
  | "DECIDE_GO"
  | "DECIDE_NO_GO"
  | "EXPLAIN_MISSED"
  | "REOPEN_MISSED"
  | "BAN_AI"
  | "SET_AI_RULE"
  | "DELETE_APPLICATION";

/** Who the signed-in person is to this application. */
export type Who = { signedIn: boolean; listed: boolean; mayDecide: boolean };

export type WhyNot = "STAGE" | "SIGN_IN" | "NOT_LISTED" | "DECIDER";
export type Allowed = { ok: true } | { ok: false; why: WhyNot };

type Needs = "ANYONE" | "PERSON" | "DECIDER";
type Rule = { needs: Needs; stages: readonly Stage[] | "ANY" };

/**
 * The reducers take a judgement and a reading check in every stage. The
 * screen offers them only while a go can still be decided or is being
 * prepared, because nothing reads them afterwards.
 */
const WHILE_A_GO_IS_OPEN: readonly Stage[] = [
  "CONSIDERING",
  "PREPARING",
  "NO_GO",
];

const RULES: Record<CallScreenAction, Rule> = {
  SET_APPLICANT: { needs: "PERSON", stages: ["CONSIDERING", "PREPARING"] },
  SET_DECIDE_BY: { needs: "PERSON", stages: ["CONSIDERING", "PREPARING"] },
  REQUEST_REFRESH: {
    needs: "PERSON",
    stages: ["CONSIDERING", "PREPARING", "SUBMITTED", "ANSWERING"],
  },
  SYNC_CALL: {
    needs: "ANYONE",
    stages: ["CONSIDERING", "PREPARING", "NO_GO"],
  },
  JUDGE: { needs: "PERSON", stages: WHILE_A_GO_IS_OPEN },
  CONFIRM_READING: { needs: "PERSON", stages: WHILE_A_GO_IS_OPEN },
  DECIDE_GO: { needs: "DECIDER", stages: ["CONSIDERING", "NO_GO"] },
  DECIDE_NO_GO: { needs: "DECIDER", stages: ["CONSIDERING", "PREPARING"] },
  EXPLAIN_MISSED: { needs: "PERSON", stages: ["MISSED"] },
  REOPEN_MISSED: { needs: "PERSON", stages: ["MISSED"] },
  // Anyone can tighten the rule to banned. Any other rule is a decider's.
  BAN_AI: { needs: "ANYONE", stages: "ANY" },
  SET_AI_RULE: { needs: "DECIDER", stages: "ANY" },
  // Deleting is the drive's, not a reducer's. The Application screen's rule:
  // only before the work starts, and only by a decider. A considering or
  // turned-down application opens here, so here is where it is deleted.
  DELETE_APPLICATION: { needs: "DECIDER", stages: ["CONSIDERING", "NO_GO"] },
};

/** Who an address is on a people list. Addresses compare without case. */
export function whoIs(
  people: readonly Pick<AllowedPerson, "address" | "mayDecide">[],
  address: string | null | undefined,
): Who {
  if (!address) return { signedIn: false, listed: false, mayDecide: false };
  const wanted = address.toLowerCase();
  const person = people.find((each) => each.address.toLowerCase() === wanted);
  return {
    signedIn: true,
    listed: person !== undefined,
    mayDecide: person?.mayDecide === true,
  };
}

/**
 * Whether the action can run now. The stage is checked first: when the
 * stage forbids it, signing in would not help.
 */
export function mayDo(
  action: CallScreenAction,
  stage: Stage,
  who: Who,
): Allowed {
  const rule = RULES[action];
  if (rule.stages !== "ANY" && !rule.stages.includes(stage)) {
    return { ok: false, why: "STAGE" };
  }
  if (rule.needs === "ANYONE") return { ok: true };
  if (!who.signedIn) return { ok: false, why: "SIGN_IN" };
  if (!who.listed) return { ok: false, why: "NOT_LISTED" };
  if (rule.needs === "DECIDER" && !who.mayDecide) {
    return { ok: false, why: "DECIDER" };
  }
  return { ok: true };
}

/** Whether an application in this stage can still be deleted, by a person who may decide. */
export function deletableStage(stage: Stage): boolean {
  return mayDo("DELETE_APPLICATION", stage, {
    signedIn: true,
    listed: true,
    mayDecide: true,
  }).ok;
}

/** Every action of the screen, for one stage and one person. */
export function actionsFor(
  stage: Stage,
  who: Who,
): Record<CallScreenAction, Allowed> {
  const actions = Object.keys(RULES) as CallScreenAction[];
  return Object.fromEntries(
    actions.map((action) => [action, mayDo(action, stage, who)]),
  ) as Record<CallScreenAction, Allowed>;
}
