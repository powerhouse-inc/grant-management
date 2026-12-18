/**
 * The work a person asked a job for, and whether it is still running.
 * A request leaves its time on the document until the job answers. One
 * that has waited more than a few minutes is slow, one that has waited more
 * than an hour didn't finish, and one the server can't run says why
 * (feedback: a wait must always end in an answer).
 */
import { REQUEST_LATE_MINUTES } from "../../kit/now/needs-person.js";
import type { GrantsNowItem } from "../grants-types.js";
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

export type RequestKind = "READING" | "FETCH" | "REFRESH" | "DRAFT" | "REVIEW";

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
    "refreshAskedAt" | "draftAskedAt" | "reviewAskedAt"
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

/** The planned workflows that answer each kind of request. A fetch is the files processor's. */
const WORKFLOWS_OF: Record<RequestKind, readonly string[]> = {
  READING: ["Grants: read call"],
  FETCH: [],
  REFRESH: ["Grants: refresh application"],
  DRAFT: ["Grants: draft"],
  REVIEW: ["Grants: review"],
};

/** Requests that need a model. Checking again runs its coded checks without one. */
const NEEDS_MODEL: readonly RequestKind[] = ["READING", "DRAFT", "REVIEW"];

/**
 * What stops the server from answering a kind of request: a missing
 * workflow for it, or a model service that refuses the jobs. Null when
 * nothing known stops it.
 */
export function blockedBy(
  kind: RequestKind,
  items: readonly GrantsNowItem[],
): GrantsNowItem | null {
  const missing = items.find(
    (item) =>
      item.kind === "JOBS_NOT_SET_UP" &&
      (item.text ?? "")
        .split("\n")
        .some((name) =>
          WORKFLOWS_OF[kind].some((prefix) => name.startsWith(prefix)),
        ),
  );
  if (missing) return missing;
  if (!NEEDS_MODEL.includes(kind)) return null;
  return items.find((item) => item.kind === "AI_NOT_WORKING") ?? null;
}
