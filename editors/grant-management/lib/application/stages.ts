/**
 * What an application's stage means for the screen: the steps across the
 * top with their dates, and what a person may do now. The reducers decide in
 * the end. These functions mirror their rules so the screen can say why a
 * control is off before the person tries it.
 */
import { dayHere, toMidnightUtc } from "../dates.js";
import { receivedDay } from "./after.js";
import type { AllowedPerson, ApplicationState, Row, Stage } from "./types.js";

export type StageStep = {
  stage: Stage;
  /** When the application reached the stage. Null when it has not, or the day isn't recorded. */
  at: string | null;
  /** The day a coming stage is due: the decide-by date, or the deadline. */
  due: string | null;
};

/** The day a step's time falls on: a stored day as it is, a moment as the day where we are. */
export const stepDay = dayHere;

const CLOSED: readonly Stage[] = ["NO_GO", "MISSED", "WITHDRAWN", "DECIDED"];

/** True once the application has ended: no-go, missed, withdrawn or decided. */
export function isClosed(stage: Stage): boolean {
  return CLOSED.includes(stage);
}

type StepState = Pick<
  ApplicationState,
  | "stage"
  | "suggestion"
  | "decision"
  | "decideBy"
  | "cutOff"
  | "submission"
  | "requests"
  | "result"
  | "closedOn"
>;

/**
 * The steps across the top of the screen. An application that ended early
 * shows the steps it took and then the one it ended on. Answering a request
 * is a step only when the funder has sent one.
 */
export function stageSteps(
  state: StepState,
  createdAt: string | null,
): StageStep[] {
  // A considering application has no standing go: reopening a missed one empties it,
  // and one reopened before that rule still holds the old go, which no longer counts.
  const went = state.decision?.go === true && state.stage !== "CONSIDERING";
  const considering: StageStep = {
    stage: "CONSIDERING",
    at: state.suggestion?.on ?? createdAt,
    due: null,
  };
  if (state.stage === "NO_GO") {
    return [
      considering,
      {
        stage: "NO_GO",
        at: state.decision?.at ?? state.closedOn ?? null,
        due: null,
      },
    ];
  }

  const preparing: StageStep = {
    stage: "PREPARING",
    at: went ? (state.decision?.at ?? null) : null,
    due: went ? null : (state.decideBy ?? null),
  };
  if (state.stage === "MISSED") {
    const steps = went ? [considering, preparing] : [considering];
    return [
      ...steps,
      { stage: "MISSED", at: state.closedOn ?? null, due: null },
    ];
  }

  const submitted: StageStep = {
    stage: "SUBMITTED",
    at: state.submission?.at ?? null,
    due: state.submission == null ? (state.cutOff?.at ?? null) : null,
  };
  const steps = [considering, preparing, submitted];
  if (state.requests.length > 0 || state.stage === "ANSWERING") {
    // The day the first request came, as a stored day: the day where the funder is.
    const first = state.requests
      .map((each) => receivedDay(each))
      .filter((day) => day !== "")
      .sort()
      .at(0);
    steps.push({
      stage: "ANSWERING",
      at: first === undefined ? null : toMidnightUtc(first),
      due: null,
    });
  }
  if (state.stage === "WITHDRAWN") {
    const reached = steps.filter((each) => each.at !== null);
    return [
      ...reached,
      { stage: "WITHDRAWN", at: state.closedOn ?? null, due: null },
    ];
  }
  steps.push({
    stage: "DECIDED",
    at: state.result?.decidedOn ?? null,
    due: null,
  });
  return steps;
}

/** Who the signed-in person is to this application. */
export type Actor = "SIGNED_OUT" | "NOT_LISTED" | "PERSON" | "DECIDER";

export function actorOf(
  people: readonly AllowedPerson[],
  address: string | null | undefined,
): Actor {
  if (!address) return "SIGNED_OUT";
  const signer = address.toLowerCase();
  const person = people.find((each) => each.address.toLowerCase() === signer);
  if (person === undefined) return "NOT_LISTED";
  return person.mayDecide ? "DECIDER" : "PERSON";
}

/** The names of the people who may decide, for "ask one of them". */
export function deciderNames(people: readonly AllowedPerson[]): string[] {
  return people.filter((each) => each.mayDecide).map((each) => each.name);
}

/** The ids of the rows named in a request that is not answered yet. */
export function openRequestRowIds(
  state: Pick<ApplicationState, "requests">,
): Set<string> {
  return new Set(
    state.requests
      .filter((request) => request.answeredAt == null)
      .flatMap((request) => request.rowIds),
  );
}

/** Why something is off, as a code the screen has words for. Null when it is on. */
export type Off =
  | "STAGE"
  | "ROW_NOT_IN_REQUEST"
  | "NOT_PARTNER"
  | "NO_BRIEF"
  | "BRIEF_NOT_CONFIRMED"
  | "AI_RULE"
  | "NO_SUBMIT_PACKAGE"
  | "REQUEST_RECORDED"
  | "NOT_FUNDED"
  | "DECIDER_ONLY"
  | "SIGN_IN"
  | "NOT_LISTED"
  | null;

export type RuleState = Pick<
  ApplicationState,
  | "stage"
  | "role"
  | "aiRule"
  | "brief"
  | "requests"
  | "packages"
  | "result"
  | "people"
>;

const inStage = (state: RuleState, stages: readonly Stage[]): Off =>
  stages.includes(state.stage) ? null : "STAGE";

/** An action for anyone on the application's list is off for a visitor who isn't signed in or isn't listed. */
export const forPerson = (actor: Actor): Off =>
  actor === "SIGNED_OUT"
    ? "SIGN_IN"
    : actor === "NOT_LISTED"
      ? "NOT_LISTED"
      : null;

/** A decider-only action is off for a visitor who isn't signed in, and for anyone who may not decide. */
const forDecider = (actor: Actor): Off =>
  actor === "SIGNED_OUT"
    ? "SIGN_IN"
    : actor === "PERSON" || actor === "NOT_LISTED"
      ? "DECIDER_ONLY"
      : null;

/** True when a row can change now: any row while preparing, a row of an open request while answering. */
export function rowCanChange(state: RuleState, row: Pick<Row, "id">): Off {
  if (state.stage === "PREPARING") return null;
  if (state.stage !== "ANSWERING") return "STAGE";
  return openRequestRowIds(state).has(row.id) ? null : "ROW_NOT_IN_REQUEST";
}

/** What the stage, the role and the AI rule allow. Each entry is null when allowed. */
export function allowed(state: RuleState, actor: Actor) {
  const aiOn = state.aiRule === "ALLOWED" || state.aiRule === "DISCLOSE";
  const submitPackage = state.packages.some(
    (each) => each.purpose === "SUBMIT",
  );
  const person = forPerson(actor);
  return {
    /** Anything only a person on the application's list may do: writing a row, a finding, a lesson. */
    person,
    editBrief: inStage(state, ["CONSIDERING", "PREPARING"]) ?? person,
    confirmBrief:
      (state.brief == null ? ("NO_BRIEF" as const) : null) ?? person,
    editBudget: inStage(state, ["PREPARING"]) ?? person,
    addLeadItem:
      (state.role !== "PARTNER"
        ? ("NOT_PARTNER" as const)
        : inStage(state, ["PREPARING"])) ?? person,
    addFunderItem: inStage(state, ["SUBMITTED", "ANSWERING"]) ?? person,
    requestDraft:
      inStage(state, ["PREPARING", "ANSWERING"]) ??
      (aiOn ? null : ("AI_RULE" as const)) ??
      (state.brief?.confirmedBy == null
        ? ("BRIEF_NOT_CONFIRMED" as const)
        : null) ??
      person,
    requestReview: (aiOn ? null : ("AI_RULE" as const)) ?? person,
    explainMissed: inStage(state, ["MISSED"]) ?? person,
    reopenMissed: inStage(state, ["MISSED"]) ?? person,
    /** Deleting is the platform's, not a reducer's: the screen offers it only before anything that matters happened. */
    deleteApplication:
      inStage(state, ["CONSIDERING", "NO_GO"]) ?? forDecider(actor),
    markSubmitted:
      inStage(state, ["PREPARING", "MISSED"]) ??
      forDecider(actor) ??
      (submitPackage ? null : ("NO_SUBMIT_PACKAGE" as const)),
    undoSubmission:
      inStage(state, ["SUBMITTED", "ANSWERING"]) ??
      (state.requests.length > 0 ? ("REQUEST_RECORDED" as const) : null) ??
      forDecider(actor),
    withdraw:
      inStage(state, ["PREPARING", "SUBMITTED", "ANSWERING"]) ??
      forDecider(actor),
    recordRequest: inStage(state, ["SUBMITTED", "ANSWERING"]) ?? person,
    recordResult:
      inStage(state, ["SUBMITTED", "ANSWERING"]) ?? forDecider(actor),
    undoResult: inStage(state, ["DECIDED"]) ?? forDecider(actor),
    keepFilesUntil:
      (state.result?.funded ? null : ("NOT_FUNDED" as const)) ?? person,
  } satisfies Record<string, Off>;
}

export type Allowed = ReturnType<typeof allowed>;
