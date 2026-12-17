/**
 * The work a person asked a job for, and whether it is still running.
 * A request leaves its time on the document until the job answers. One
 * that has waited more than an hour didn't finish, and the screen offers
 * to ask again.
 */
import { REQUEST_LATE_MINUTES } from "../../kit/now/needs-person.js";
import type { ApplicationState, CallState } from "./types.js";

export type RequestState = "NONE" | "RUNNING" | "NOT_FINISHED";

/** How a request stands, from the time it was asked at. */
export function requestState(
  askedAt: string | null | undefined,
  now: string,
): RequestState {
  if (!askedAt) return "NONE";
  const asked = Date.parse(askedAt);
  if (Number.isNaN(asked)) return "NONE";
  const waited = Date.parse(now) - asked;
  return waited > REQUEST_LATE_MINUTES * 60_000 ? "NOT_FINISHED" : "RUNNING";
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
  return requests.some((request) => request.state === "RUNNING");
}
