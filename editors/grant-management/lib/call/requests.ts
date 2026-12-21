/**
 * The work a person asked a job for, and whether it is still running.
 * A request leaves its time on the document until the job answers. One
 * that has waited more than a few minutes is slow, one that has waited more
 * than an hour didn't finish, and one the server can't run says why
 * (feedback: a wait must always end in an answer).
 */
import { REQUEST_LATE_MINUTES } from "../../kit/now/needs-person.js";
import type {
  GrantsJobsProblem,
  GrantsNow,
  GrantsNowItem,
} from "../grants-types.js";
import type { ApplicationState, CallState } from "./types.js";

/** Most requests answer within this; after it the screen offers a way on. */
export const REQUEST_SLOW_MINUTES = 5;

export type RequestState = "NONE" | "RUNNING" | "SLOW" | "NOT_FINISHED";

/** How a request stands, from the time it was asked at. */
export function requestState(
  askedAt: string | null | undefined,
  now: string,
): RequestState {
  if (!askedAt) return "NONE";
  const asked = Date.parse(askedAt);
  if (Number.isNaN(asked)) return "NONE";
  const waited = Date.parse(now) - asked;
  if (waited > REQUEST_LATE_MINUTES * 60_000) return "NOT_FINISHED";
  return waited > REQUEST_SLOW_MINUTES * 60_000 ? "SLOW" : "RUNNING";
}

/** Whole minutes since a request was asked, at least one. */
export function minutesWaited(askedAt: string, now: string): number {
  return Math.max(
    1,
    Math.floor((Date.parse(now) - Date.parse(askedAt)) / 60_000),
  );
}

export type RequestKind =
  "READING" | "FETCH" | "MATCH" | "REFRESH" | "DRAFT" | "REVIEW";

export type OpenRequest = {
  kind: RequestKind;
  state: Exclude<RequestState, "NONE">;
  askedAt: string;
  /** For a fetch: the names of the files that have not answered. */
  waitsFor: string[];
};

/** Every request of the call and of the application that has not been answered. */
export function openRequests(
  call: Pick<
    CallState,
    "readAskedAt" | "fetchAskedAt" | "fetchWaitsFor" | "files"
  > | null,
  application: Pick<
    ApplicationState,
    "matchRequestedAt" | "refreshAskedAt" | "draftAskedAt" | "reviewAskedAt"
  > | null,
  now: string,
): OpenRequest[] {
  const asked: [RequestKind, string | null | undefined, string[]][] = [
    ["READING", call?.readAskedAt, []],
    [
      "FETCH",
      call?.fetchAskedAt,
      (call?.fetchWaitsFor ?? []).map(
        (id) => call?.files.find((file) => file.id === id)?.name ?? id,
      ),
    ],
    ["MATCH", application?.matchRequestedAt, []],
    ["REFRESH", application?.refreshAskedAt, []],
    ["DRAFT", application?.draftAskedAt, []],
    ["REVIEW", application?.reviewAskedAt, []],
  ];
  const open: OpenRequest[] = [];
  for (const [kind, askedAt, waitsFor] of asked) {
    const state = requestState(askedAt, now);
    if (state === "NONE" || !askedAt) continue;
    open.push({ kind, state, askedAt, waitsFor });
  }
  return open;
}

/** True while any request is still within its hour, so the screen keeps asking for news. */
export function anyRunning(requests: readonly OpenRequest[]): boolean {
  return requests.some(
    (request) => request.state === "RUNNING" || request.state === "SLOW",
  );
}

/**
 * Every kind of request a job answers: the call's and the application's,
 * those asked on the Company screen, a company's facts and an evidence
 * file's reading, and a decided application's write-back to the vault.
 * Now shows them all; the Call screen only its own.
 */
export type JobRequestKind =
  RequestKind | "FACTS" | "FILE_READING" | "WRITE_BACK";

/** The planned workflows that answer each kind of request. A fetch is the files processor's. */
const WORKFLOWS_OF: Record<JobRequestKind, readonly string[]> = {
  READING: ["Grants: read call"],
  FETCH: [],
  MATCH: [
    "Grants: match, after reading",
    "Grants: match, when its call is set",
    "Grants: match, when asked",
  ],
  REFRESH: ["Grants: refresh application"],
  DRAFT: ["Grants: draft"],
  REVIEW: ["Grants: review"],
  FACTS: ["Grants: find facts"],
  FILE_READING: ["Grants: read evidence"],
  WRITE_BACK: ["Grants: give back to the vault"],
};

/**
 * The one workflow that answers a person's request of each kind, by its
 * exact name. A reading is also started when a file arrives, by another
 * workflow, but a trouble there leaves a reading someone asked for running.
 */
export const ANSWERED_BY: Record<JobRequestKind, string | null> = {
  READING: "Grants: read call, when asked",
  FETCH: null,
  MATCH: "Grants: match, when asked",
  REFRESH: "Grants: refresh application, when asked",
  DRAFT: "Grants: draft",
  REVIEW: "Grants: review",
  FACTS: "Grants: find facts",
  FILE_READING: "Grants: read evidence",
  WRITE_BACK: "Grants: give back to the vault",
};

/** Requests that need a model. Checking again runs its coded checks without one. */
const NEEDS_MODEL: readonly JobRequestKind[] = [
  "READING",
  "MATCH",
  "DRAFT",
  "REVIEW",
  "FACTS",
  "FILE_READING",
];

/** Job problems that stop a workflow's runs, rather than run them twice or as an older plan. */
const STOPS_RUNS: readonly GrantsJobsProblem["kind"][] = [
  "TRIGGER_FAILED",
  "ACCESS_DENIED",
  "CONNECTION_MISSING",
  "RUNS_FAILING",
];

/** What the server says can stop its jobs, as the Now query reports it. */
export type Blocking = {
  /** Missing workflows, a refused model service, a reached AI limit. */
  items: readonly GrantsNowItem[];
  /** The workflows' own troubles, each naming its workflows. */
  problems: readonly GrantsJobsProblem[];
  /** Whether this server runs workflows at all. */
  runtime: "RUNNING" | "OFF" | "UNKNOWN";
};

export const NOTHING_BLOCKS: Blocking = {
  items: [],
  problems: [],
  runtime: "UNKNOWN",
};

/** What can stop requests, from the Now query. Unknown until it answers. */
export function blockingOf(now: GrantsNow | undefined): Blocking {
  if (now === undefined) return NOTHING_BLOCKS;
  return {
    items: now.items.filter(
      (item) =>
        item.kind === "JOBS_NOT_SET_UP" ||
        item.kind === "AI_NOT_WORKING" ||
        item.kind === "AI_LIMIT_REACHED",
    ),
    problems: (now.jobs.problems ?? []).filter((problem) =>
      STOPS_RUNS.includes(problem.kind),
    ),
    runtime: now.jobs.runtime ?? "UNKNOWN",
  };
}

/** Why a request can't be answered: a Now item, a workflow's trouble, or no workflows run here. */
export type RequestBlock =
  | { kind: "ITEM"; item: GrantsNowItem }
  | { kind: "JOB"; problem: GrantsJobsProblem }
  | { kind: "RUNTIME_OFF" };

/**
 * What stops the server from answering a kind of request: no workflows
 * running here, a missing workflow for it, a trouble with the workflow that
 * answers it, or a model service that refuses the jobs or a reached AI
 * limit. Null when nothing known stops it.
 */
export function blockedBy(
  kind: JobRequestKind,
  blocking: Blocking,
): RequestBlock | null {
  const answeredBy = ANSWERED_BY[kind];
  // A fetch is the files processor's, which runs without workflows.
  if (answeredBy === null) return null;
  if (blocking.runtime === "OFF") return { kind: "RUNTIME_OFF" };
  const missing = blocking.items.find(
    (item) =>
      item.kind === "JOBS_NOT_SET_UP" &&
      (item.text ?? "")
        .split("\n")
        .some((name) =>
          WORKFLOWS_OF[kind].some((prefix) => name.startsWith(prefix)),
        ),
  );
  if (missing) return { kind: "ITEM", item: missing };
  const troubled = blocking.problems.find((problem) =>
    problem.workflows.includes(answeredBy),
  );
  if (troubled) return { kind: "JOB", problem: troubled };
  if (!NEEDS_MODEL.includes(kind)) return null;
  const refused =
    blocking.items.find((item) => item.kind === "AI_NOT_WORKING") ??
    blocking.items.find((item) => item.kind === "AI_LIMIT_REACHED");
  return refused ? { kind: "ITEM", item: refused } : null;
}
