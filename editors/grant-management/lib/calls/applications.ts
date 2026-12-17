/**
 * The list of a company drive's applications: grouped by stage, with the
 * next thing each one needs. It names needs by code; the screen has the
 * words.
 */

export type ListStage =
  | "CONSIDERING"
  | "NO_GO"
  | "MISSED"
  | "PREPARING"
  | "SUBMITTED"
  | "ANSWERING"
  | "DECIDED"
  | "WITHDRAWN";

/** The fields of an application's state that the list reads. */
export type ListedApplication = {
  id: string;
  callId?: string | null;
  companyId?: string | null;
  role?: "ALONE" | "LEAD" | "PARTNER";
  stage: ListStage;
  suggestion?: { on: string; because: string } | null;
  decideBy?: string | null;
  cutOff?: {
    at: string;
    timeKnown: boolean;
    timeZone: string;
  } | null;
  readingCheck?: { callVersion: number } | null;
  callVersion?: number;
  decision?: { go: boolean; reason: string } | null;
  missedWhy?: string | null;
  brief?: { confirmedBy?: string | null } | null;
  rows?: { state: string; mandatory: boolean }[];
  findings?: { blocks: boolean; state: string }[];
  packages?: { purpose: string; outdated: boolean }[];
  submission?: { at: string } | null;
  requests?: { dueAt: string; answeredAt?: string | null }[];
  proposedResult?: { rejected: boolean } | null;
  result?: { funded: boolean } | null;
  keepFilesUntil?: string | null;
};

/** The stages that still need work come first, the closed ones last. */
export const STAGE_ORDER: readonly ListStage[] = [
  "ANSWERING",
  "PREPARING",
  "CONSIDERING",
  "SUBMITTED",
  "DECIDED",
  "MISSED",
  "NO_GO",
  "WITHDRAWN",
];

/** The stages in which an application is still worked on. */
export const OPEN_STAGES: readonly ListStage[] = [
  "CONSIDERING",
  "PREPARING",
  "SUBMITTED",
  "ANSWERING",
];

export type NeedCode =
  | "CHECK_READING"
  | "DECIDE"
  | "EXPLAIN_MISSED"
  | "CONFIRM_BRIEF"
  | "ANSWER_QUESTIONS"
  | "CONFIRM_ROWS"
  | "FIX_FINDINGS"
  | "BUILD_PACKAGE"
  | "SUBMIT"
  | "ANSWER_REQUEST"
  | "CHECK_RESULT"
  | "WAIT_FOR_FUNDER"
  | "SET_KEEP_FILES"
  | "NOTHING";

/** The next thing an application needs, and how many of them when it counts. */
export type Need = { code: NeedCode; count: number | null };

const need = (code: NeedCode, count: number | null = null): Need => ({
  code,
  count,
});

export function nextNeed(application: ListedApplication): Need {
  const rows = application.rows ?? [];
  switch (application.stage) {
    case "CONSIDERING": {
      const checked =
        application.readingCheck != null &&
        application.readingCheck.callVersion === application.callVersion;
      return need(checked ? "DECIDE" : "CHECK_READING");
    }
    case "MISSED":
      return need(application.missedWhy == null ? "EXPLAIN_MISSED" : "NOTHING");
    case "PREPARING": {
      if (application.brief?.confirmedBy == null) return need("CONFIRM_BRIEF");
      const asked = rows.filter((row) => row.state === "ASKED").length;
      if (asked > 0) return need("ANSWER_QUESTIONS", asked);
      const unconfirmed = rows.filter(
        (row) =>
          row.mandatory &&
          row.state !== "CONFIRMED" &&
          row.state !== "NOT_NEEDED",
      ).length;
      if (unconfirmed > 0) return need("CONFIRM_ROWS", unconfirmed);
      const blockers = (application.findings ?? []).filter(
        (finding) => finding.blocks && finding.state === "OPEN",
      ).length;
      if (blockers > 0) return need("FIX_FINDINGS", blockers);
      const ready = (application.packages ?? []).some(
        (each) => each.purpose === "SUBMIT" && !each.outdated,
      );
      return need(ready ? "SUBMIT" : "BUILD_PACKAGE");
    }
    case "ANSWERING": {
      const open = (application.requests ?? []).filter(
        (request) => request.answeredAt == null,
      ).length;
      return need("ANSWER_REQUEST", open);
    }
    case "SUBMITTED": {
      const proposed = application.proposedResult;
      return need(
        proposed != null && !proposed.rejected && application.result == null
          ? "CHECK_RESULT"
          : "WAIT_FOR_FUNDER",
      );
    }
    case "DECIDED":
      // After a win the grant contract says how long files are kept, as the Application screen and Now ask.
      return need(
        application.result?.funded === true && !application.keepFilesUntil
          ? "SET_KEEP_FILES"
          : "NOTHING",
      );
    default:
      return need("NOTHING");
  }
}

/** When an application's next date is: a request's, the decision's or the call's. Null when it has none. */
export function nextDate(application: ListedApplication): string | null {
  if (application.stage === "ANSWERING") {
    const due = (application.requests ?? [])
      .filter((request) => request.answeredAt == null)
      .map((request) => request.dueAt)
      .sort();
    return due.at(0) ?? null;
  }
  if (application.stage === "CONSIDERING") {
    return application.decideBy ?? application.cutOff?.at ?? null;
  }
  if (application.stage === "PREPARING") return application.cutOff?.at ?? null;
  return null;
}

export type StageGroup<Application> = {
  stage: ListStage;
  applications: Application[];
};

/**
 * Applications by stage, in the order of `STAGE_ORDER`, without empty groups.
 * Within a stage, the nearest date comes first and an application without a
 * date comes last.
 */
export function groupByStage<Application extends ListedApplication>(
  applications: readonly Application[],
): StageGroup<Application>[] {
  const last = "9999";
  return STAGE_ORDER.map((stage) => ({
    stage,
    applications: applications
      .filter((each) => each.stage === stage)
      .sort(
        (a, b) =>
          (nextDate(a) ?? last).localeCompare(nextDate(b) ?? last) ||
          a.id.localeCompare(b.id),
      ),
  })).filter((group) => group.applications.length > 0);
}

/** How many applications are still worked on: what the navigation shows beside Applications. */
export function countOpen(applications: readonly ListedApplication[]): number {
  return applications.filter((each) => OPEN_STAGES.includes(each.stage)).length;
}

/**
 * The application to open with a call: the one for the company in view when
 * there is one, else an open one, else any. Null when the drive has none.
 */
export function applicationForCall<Application extends ListedApplication>(
  applications: readonly Application[],
  callId: string,
  companyId: string | null,
): Application | null {
  const ofCall = applications.filter((each) => each.callId === callId);
  return (
    ofCall.find((each) => companyId !== null && each.companyId === companyId) ??
    ofCall.find((each) => OPEN_STAGES.includes(each.stage)) ??
    ofCall.at(0) ??
    null
  );
}
