/**
 * The work people asked the server for that it hasn't answered, for Now.
 * The server lists a request only once it has waited an hour, so Now reads
 * the rest from the drive: a request something stops shows at once with
 * the reason, and one still within its hour shows as in progress. Now then
 * never says nothing is waiting while the server can't do what was asked
 * (feedback: a reading that can't start says why within minutes).
 */
import { OPEN_STAGES } from "../calls/applications.js";
import { blockedBy, openRequests, requestState } from "../call/requests.js";
import type {
  Blocking,
  JobRequestKind,
  OpenRequest,
  RequestBlock,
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
  | "callId"
  | "stage"
  | "matchRequestedAt"
  | "refreshAskedAt"
  | "draftAskedAt"
  | "reviewAskedAt"
> & {
  id: string;
  /** Set while an approved write-back waits to be sent to the vault. */
  writeBackAskedAt?: string | null;
};

/** A company, for the facts a person asked Find facts for. */
export type WaitingCompany = {
  id: string;
  name: string;
  factsAskedAt?: string | null;
};

/** An evidence file and its company, for the reading a person asked for. */
export type WaitingEvidence = {
  id: string;
  companyId: string;
  title?: string | null;
  personal?: boolean | null;
  readAskedAt?: string | null;
};

/** What Now reads requests from: the drive's records. */
export type WaitingInput = {
  calls: readonly WaitingCall[];
  applications: readonly WaitingApplication[];
  companies?: readonly WaitingCompany[];
  evidence?: readonly WaitingEvidence[];
  /**
   * Whether the drive's settings name a knowledge vault. Without one, no job
   * sends a write-back, so none is shown as waiting. Left out, it has one.
   */
  hasVault?: boolean;
};

export type Waiting = {
  key: string;
  kind: JobRequestKind;
  state: OpenRequest["state"];
  askedAt: string;
  /** The call it is about: its own, or its application's. */
  callId: string | null;
  /** Set for a request on an application. */
  applicationId: string | null;
  /** Set for a company's facts and an evidence file's reading. */
  companyId: string | null;
  /** The call's title, the company's name or the file's title, when there is one. */
  title: string | null;
  /** What stops it, or null when nothing known does. */
  block: RequestBlock | null;
};

/**
 * Every unanswered request Now shows itself: any that something stops, and
 * the rest while within their hour. Stopped ones come first, then the
 * oldest. Requests on closed applications are left out, as the server
 * leaves them out: no job answers them. A write-back is the exception: it
 * is asked for once the application is decided, and its own job answers.
 */
export function waitingRequests(
  input: WaitingInput,
  blocking: Blocking,
  now: string,
): Waiting[] {
  const titles = new Map(
    input.calls.map((call) => [call.id, call.title ?? null]),
  );
  const found: Waiting[] = [];
  const add = (
    requests: readonly { kind: JobRequestKind; askedAt: string }[],
    about: Pick<Waiting, "callId" | "applicationId" | "companyId" | "title">,
    id: string,
  ) => {
    for (const { kind, askedAt } of requests) {
      const state = requestState(askedAt, now);
      if (state === "NONE") continue;
      const block = blockedBy(kind, blocking);
      // After its hour the server lists it, as a request that didn't finish.
      if (block === null && state === "NOT_FINISHED") continue;
      found.push({
        key: `${id}:${kind}`,
        kind,
        state,
        askedAt,
        block,
        ...about,
      });
    }
  };
  const asked = (
    kind: JobRequestKind,
    at: string | null | undefined,
  ): { kind: JobRequestKind; askedAt: string }[] =>
    at ? [{ kind, askedAt: at }] : [];
  for (const call of input.calls) {
    add(
      openRequests(call, null, now),
      {
        callId: call.id,
        applicationId: null,
        companyId: null,
        title: titles.get(call.id) ?? null,
      },
      call.id,
    );
  }
  for (const application of input.applications) {
    const callId = application.callId ?? null;
    const about = {
      callId,
      applicationId: application.id,
      companyId: null,
      title: callId === null ? null : (titles.get(callId) ?? null),
    };
    // A write-back is sent after the application closed, by its own job.
    if (input.hasVault !== false) {
      add(
        asked("WRITE_BACK", application.writeBackAskedAt),
        about,
        application.id,
      );
    }
    if (!OPEN_STAGES.includes(application.stage)) continue;
    add(openRequests(null, application, now), about, application.id);
  }
  for (const company of input.companies ?? []) {
    add(
      asked("FACTS", company.factsAskedAt),
      {
        callId: null,
        applicationId: null,
        companyId: company.id,
        title: company.name,
      },
      company.id,
    );
  }
  for (const file of input.evidence ?? []) {
    add(
      asked("FILE_READING", file.readAskedAt),
      {
        callId: null,
        applicationId: null,
        companyId: file.companyId,
        // A personal file's title can name a person.
        title: file.personal === true ? null : (file.title ?? null),
      },
      file.id,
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
      request.key === `${item.documentId}:${request.kind}`,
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
  // Facts and evidence are asked for on the Company screen.
  if (request.kind === "FACTS" || request.kind === "FILE_READING")
    return request.companyId === null
      ? null
      : { screen: "company", companyId: request.companyId };
  const onApplication =
    request.kind === "DRAFT" ||
    request.kind === "REVIEW" ||
    request.kind === "WRITE_BACK";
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
