/**
 * What the `grants` subgraph answers, as the screens read it, and the text of
 * each query. The types mirror `subgraphs/grants/schema.ts`: change both
 * together. A date-time arrives as an ISO string.
 *
 * No type here carries a fit score. The order of a list is all a screen gets.
 */

export type GrantsNowKind =
  | "FUNDER_REQUEST"
  | "DECISION_OVERDUE"
  | "DEADLINE"
  | "PROPOSED_RESULT"
  | "MISSED_TO_EXPLAIN"
  | "EVIDENCE_EXPIRING"
  | "QUESTION"
  | "ERASURE_NEEDED"
  | "CONTRACT_DATE_NEEDED"
  | "REVIEW_STOPPED"
  | "DRAFT_STOPPED"
  | "WRITE_BACK_FAILED"
  | "READING_FAILED"
  | "SUGGESTION"
  | "SOURCE_FAILED"
  | "WATCH_NOT_RUN"
  | "AI_LIMIT_REACHED"
  | "AI_NOT_WORKING"
  | "JOBS_NOT_SET_UP"
  | "JOBS_OUT_OF_DATE"
  | "REQUEST_NOT_FINISHED"
  | "UNDO";

/** One thing that needs a person. */
export type GrantsNowItem = {
  key: string;
  kind: GrantsNowKind;
  what: string | null;
  documentId: string | null;
  documentType: string | null;
  applicationId: string | null;
  callId: string | null;
  companyId: string | null;
  title: string | null;
  text: string | null;
  dueAt: string | null;
  timeKnown: boolean | null;
  timeZone: string | null;
  daysLeft: number | null;
  at: string | null;
  by: string | null;
  count: number | null;
};

export type GrantsJobs = {
  known: boolean;
  planned: number;
  running: number;
  studios: Array<{ slug: string | null; name: string }>;
  /** Connections the workflows use whose check hasn't passed. */
  needs: GrantsJobsNeed[];
  /**
   * Whether this server runs workflows at all; OFF means no job starts.
   * A server older than ADR 0036 doesn't say.
   */
  runtime?: "RUNNING" | "OFF" | "UNKNOWN";
  /** What stops or troubles the workflows, worst first. A server older than ADR 0036 doesn't say. */
  problems?: GrantsJobsProblem[];
};

/** A connection that still needs something filled in, and what its check said. */
export type GrantsJobsNeed = { name: string; problem: string | null };

/** Something that stops or troubles grant workflows, and which ones, by name. */
export type GrantsJobsProblem = {
  kind:
    | "TRIGGER_FAILED"
    | "ACCESS_DENIED"
    | "CONNECTION_MISSING"
    | "RUNS_FAILING"
    | "DUPLICATE"
    | "PLAN_OUTDATED";
  workflows: string[];
  /** What the server said, a deleted connection's id, or the jobs two workflows share. */
  detail: string | null;
};

export type GrantsNow = {
  now: string;
  jobs: GrantsJobs;
  items: GrantsNowItem[];
};

export type GrantsCallsShow = "OPEN" | "RULED_OUT" | "CLOSED";

export type GrantsRuledOutKind =
  "FAILED_CONDITION" | "SAME_GROUP" | "PAST_AWARD";

/** Why a company can't apply to a call. */
export type GrantsRuledOut = {
  callId: string;
  companyId: string;
  kind: GrantsRuledOutKind;
  conditionId: string | null;
  conditionNumber: string | null;
  group: string | null;
  otherCallId: string | null;
  otherApplicationId: string | null;
  awardIds: string[];
  factIds: string[];
};

/** A call as the lists show it. */
export type GrantsCallRow = {
  id: string;
  title: string | null;
  funder: string | null;
  programme: string | null;
  url: string | null;
  summary: string | null;
  status: string;
  rolling: boolean;
  cutOff: string | null;
  timeKnown: boolean | null;
  timeZone: string | null;
  daysLeft: number | null;
  aiRule: string;
  reading: string;
  amountMin: number | null;
  amountMax: number | null;
  currency: string | null;
  fundingRate: number | null;
  version: number;
  sourceId: string | null;
  ruledOut: GrantsRuledOut[];
  applicationIds: string[];
};

/** Whether a call suits a company, without the score. */
export type GrantsFit = {
  companyId: string;
  fits: boolean;
  because: string;
  callVersion: number;
};

export type GrantsPastAward = {
  id: string;
  company: string;
  project: string | null;
  amount: number | null;
  year: number | null;
  url: string;
  page: number | null;
};

export type GrantsEarlierDecision = {
  applicationId: string;
  callId: string | null;
  callTitle: string | null;
  companyId: string | null;
  stage: string;
  go: boolean | null;
  reason: string | null;
  decidedAt: string | null;
  missedWhy: string | null;
  submittedAt: string | null;
  funded: boolean | null;
  resultReason: string | null;
  resultOn: string | null;
};

/**
 * A call with what surrounds it. `State` is the call document's shared
 * state with the score taken out of every fit: pass the model's own state
 * type to read it typed.
 */
export type GrantsCall<State = Record<string, unknown>> = {
  id: string;
  row: GrantsCallRow;
  state: State;
  fits: GrantsFit[];
  pastAwards: GrantsPastAward[];
  earlierDecisions: GrantsEarlierDecision[];
  powerBdUrl: string | null;
};

export type GrantsPage = {
  documentId: string;
  fileId: string;
  page: number;
  pages: number;
  text: string;
};

export type GrantsLesson = {
  id: string;
  text: string;
  applicationId: string;
  callId: string | null;
  callTitle: string | null;
  funder: string | null;
  programme: string | null;
  requirementId: string | null;
  requirementNumber: string | null;
  requirementText: string | null;
  requirementKind: string | null;
  criterionId: string | null;
  criterionNumber: string | null;
  criterionName: string | null;
  funded: boolean | null;
  decidedOn: string | null;
};

export type GrantsSource = {
  id: string;
  title: string | null;
  url: string | null;
  reader: string | null;
  gives: string;
  active: boolean;
  lastCheckAt: string | null;
  lastGoodAt: string | null;
  lastGoodCount: number | null;
  problem: string | null;
  failed: boolean;
};

const RULED_OUT_FIELDS = `callId companyId kind conditionId conditionNumber group otherCallId otherApplicationId awardIds factIds`;

const CALL_ROW_FIELDS = `id title funder programme url summary status rolling cutOff timeKnown timeZone daysLeft aiRule reading amountMin amountMax currency fundingRate version sourceId applicationIds ruledOut { ${RULED_OUT_FIELDS} }`;

const nowQuery = (jobHealth: string) => `query GrantsNow($driveId: String!) {
  grantsNow(driveId: $driveId) {
    now
    jobs { known planned running studios { slug name } needs { name problem }${jobHealth} }
    items { key kind what documentId documentType applicationId callId companyId title text dueAt timeKnown timeZone daysLeft at by count }
  }
}`;

/** Variables: `{ driveId }`. Answers `{ grantsNow: GrantsNow }`. */
export const GRANTS_NOW_QUERY = nowQuery(
  " runtime problems { kind workflows detail }",
);

/**
 * The same without the runtime's health, for a server older than ADR 0036:
 * one that refuses those fields would otherwise take the whole Now screen
 * down with them.
 */
export const GRANTS_NOW_QUERY_WITHOUT_HEALTH = nowQuery("");

/** Whether a server refused the Now query for not knowing the runtime's health. */
export const lacksJobHealth = (message: string | undefined): boolean =>
  message !== undefined &&
  /Cannot query field "(runtime|problems)" on type "GrantsJobs"/.test(message);
export type GrantsNowData = { grantsNow: GrantsNow };

/** Variables: `{ driveId, text?, show?, limit? }`. Answers `{ grantsCalls: GrantsCallRow[] }`. */
export const GRANTS_CALLS_QUERY = `query GrantsCalls($driveId: String!, $text: String, $show: GrantsCallsShow, $limit: Int) {
  grantsCalls(driveId: $driveId, text: $text, show: $show, limit: $limit) { ${CALL_ROW_FIELDS} }
}`;
export type GrantsCallsData = { grantsCalls: GrantsCallRow[] };

/** Variables: `{ driveId, callId }`. Answers `{ grantsCall: GrantsCall | null }`. */
export const GRANTS_CALL_QUERY = `query GrantsCall($driveId: String!, $callId: String!) {
  grantsCall(driveId: $driveId, callId: $callId) {
    id
    row { ${CALL_ROW_FIELDS} }
    state
    fits { companyId fits because callVersion }
    pastAwards { id company project amount year url page }
    earlierDecisions { applicationId callId callTitle companyId stage go reason decidedAt missedWhy submittedAt funded resultReason resultOn }
    powerBdUrl
  }
}`;
export type GrantsCallData<State = Record<string, unknown>> = {
  grantsCall: GrantsCall<State> | null;
};

/** Variables: `{ documentId, fileId?, page }`. Answers `{ grantsPage: GrantsPage | null }`. */
export const GRANTS_PAGE_QUERY = `query GrantsPage($documentId: String!, $fileId: String, $page: Int!) {
  grantsPage(documentId: $documentId, fileId: $fileId, page: $page) { documentId fileId page pages text }
}`;
export type GrantsPageData = { grantsPage: GrantsPage | null };

/** Variables: `{ driveId, funder? }`. Answers `{ grantsLessons: GrantsLesson[] }`. */
export const GRANTS_LESSONS_QUERY = `query GrantsLessons($driveId: String!, $funder: String) {
  grantsLessons(driveId: $driveId, funder: $funder) { id text applicationId callId callTitle funder programme requirementId requirementNumber requirementText requirementKind criterionId criterionNumber criterionName funded decidedOn }
}`;
export type GrantsLessonsData = { grantsLessons: GrantsLesson[] };

/** Variables: `{ driveId }`. Answers `{ grantsSources: GrantsSource[] }`. */
export const GRANTS_SOURCES_QUERY = `query GrantsSources($driveId: String!) {
  grantsSources(driveId: $driveId) { id title url reader gives active lastCheckAt lastGoodAt lastGoodCount problem failed }
}`;
export type GrantsSourcesData = { grantsSources: GrantsSource[] };
