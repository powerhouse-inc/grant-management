/**
 * The work people asked the server for that it hasn't answered, for Now.
 * The server lists a request only once it has waited an hour, so Now reads
 * the rest from the drive: a request something stops shows at once with
 * the reason, and one still within its hour shows as in progress. Now then
 * never says nothing is waiting while the server can't do what was asked
 * (feedback: a reading that can't start says why within minutes).
 */
import { OPEN_STAGES } from "../calls/applications.js";
import { blockedBy, openRequests } from "../call/requests.js";
import type {
  Blocking,
  OpenRequest,
  RequestBlock,
  RequestKind,
} from "../call/requests.js";
import type { ApplicationState, CallState } from "../call/types.js";
import type { GrantsNowItem } from "../grants-types.js";
import type { Route } from "../routes.js";

export type WaitingCall = Pick<
  CallState,
  "title" | "readAskedAt" | "fetchAskedAt" | "fetchWaitsFor" | "files"
> & { id: string };

export type WaitingApplication = Pick<
  ApplicationState,
  "callId" | "stage" | "refreshAskedAt" | "draftAskedAt" | "reviewAskedAt"
> & { id: string };

export type Waiting = {
  key: string;
  kind: RequestKind;
  state: OpenRequest["state"];
  askedAt: string;
  /** The call it is about: its own, or its application's. */
  callId: string | null;
  /** Set for a request on an application. */
  applicationId: string | null;
  /** The call's title, when it has one. */
  title: string | null;
  /** What stops it, or null when nothing known does. */
  block: RequestBlock | null;
};

/**
 * Every unanswered request Now shows itself: any that something stops, and
 * the rest while within their hour. Stopped ones come first, then the
 * oldest. Requests on closed applications are left out, as the server
 * leaves them out: no job answers them.
 */
export function waitingRequests(
  calls: readonly WaitingCall[],
  applications: readonly WaitingApplication[],
  blocking: Blocking,
  now: string,
): Waiting[] {
  const titles = new Map(calls.map((call) => [call.id, call.title ?? null]));
  const found: Waiting[] = [];
  const add = (
    requests: OpenRequest[],
    about: Pick<Waiting, "callId" | "applicationId" | "title">,
    id: string,
  ) => {
    for (const request of requests) {
      const block = blockedBy(request.kind, blocking);
      // After its hour the server lists it, as a request that didn't finish.
      if (block === null && request.state === "NOT_FINISHED") continue;
      found.push({
        key: `${id}:${request.kind}`,
        kind: request.kind,
        state: request.state,
        askedAt: request.askedAt,
        block,
        ...about,
      });
    }
  };
  for (const call of calls) {
    add(
      openRequests(call, null, now),
      {
        callId: call.id,
        applicationId: null,
        title: titles.get(call.id) ?? null,
      },
      call.id,
    );
  }
  for (const application of applications) {
    if (!OPEN_STAGES.includes(application.stage)) continue;
    const callId = application.callId ?? null;
    add(
      openRequests(null, application, now),
      {
        callId,
        applicationId: application.id,
        title: callId === null ? null : (titles.get(callId) ?? null),
      },
      application.id,
    );
  }
  return found.sort(
    (a, b) =>
      Number(b.block !== null) - Number(a.block !== null) ||
      Date.parse(a.askedAt) - Date.parse(b.askedAt),
  );
}

/**
 * Whether the server's "didn't finish" item is about a request Now already
 * shows as stopped, with its reason. The item then says less, so it goes.
 */
export function shownAsStopped(
  item: GrantsNowItem,
  waiting: readonly Waiting[],
): boolean {
  if (item.kind !== "REQUEST_NOT_FINISHED") return false;
  return waiting.some(
    (request) =>
      request.block !== null &&
      request.kind === item.what &&
      (request.applicationId ?? request.callId) === item.documentId,
  );
}

/** Stopped requests that share a reason, so Now says the reason once. */
export type StoppedGroup = {
  /** For a Now item, `item:` and its key, so the item's own notice can list them. */
  key: string;
  block: RequestBlock;
  requests: Waiting[];
};

/** The key a reason is grouped by. */
export function blockKey(block: RequestBlock): string {
  switch (block.kind) {
    case "ITEM":
      return `item:${block.item.key}`;
    case "JOB":
      return `job:${block.problem.kind}:${block.problem.workflows.join("|")}`;
    case "RUNTIME_OFF":
      return "runtime";
  }
}

/** The stopped requests, one group per reason, in the order they first appear. */
export function stoppedGroups(waiting: readonly Waiting[]): StoppedGroup[] {
  const groups = new Map<string, StoppedGroup>();
  for (const request of waiting) {
    if (request.block === null) continue;
    const key = blockKey(request.block);
    const group = groups.get(key);
    if (group) group.requests.push(request);
    else groups.set(key, { key, block: request.block, requests: [request] });
  }
  return [...groups.values()];
}

/**
 * Where a person goes to see a request or ask again. A draft and a review
 * are on the application; a reading, a fetch and the checks are asked for
 * on the call.
 */
export function routeOf(request: Waiting): Route | null {
  const onApplication = request.kind === "DRAFT" || request.kind === "REVIEW";
  if (onApplication && request.applicationId !== null)
    return { screen: "application", applicationId: request.applicationId };
  if (request.callId !== null)
    return {
      screen: "call",
      callId: request.callId,
      applicationId: request.applicationId,
    };
  return request.applicationId === null
    ? null
    : { screen: "application", applicationId: request.applicationId };
}
