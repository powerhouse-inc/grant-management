/**
 * Adding a call by hand, as one sequence: create the call in the drive, add
 * its file, ask for a reading, then create the application in the company's
 * folder of the same drive and tie it to the call (ADR 0004: every grant
 * document lives in the one Grant Management drive).
 *
 * Every step outside the process is a port, so a test can run the sequence
 * and stop it anywhere. It stops at the first step that fails and says which
 * one, with the ids made so far, so the person is never left guessing what
 * exists. The progress it gives back lets a retry go on from the failed
 * step with the call already made, so a retry never makes a second call.
 */
import type { Action } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import { GrantCall } from "document-models/grant-call";
import { addFiles, NO_FILE_PROGRESS } from "../call/add-file.js";
import type { FileProgress } from "../call/add-file.js";
import { plainError } from "../../kit/plain-words/plain-error.js";
import type { ServerProblem, ServerResult } from "../server.js";

export const CALL_TYPE = "grant-management/call";
export const APPLICATION_TYPE = "grant-management/application";

export type AddCallStep =
  | "CREATE_CALL"
  | "UPLOAD"
  | "ADD_FILE"
  | "ASK_READING"
  | "CREATE_APPLICATION"
  | "SET_CALL";

export type AddCallPerson = {
  address: string;
  name: string;
  mayDecide: boolean;
};

export type AddCallInput = {
  /** The call's page or its guide, as a link. */
  link: string | null;
  /** The call's guide and other files of it. */
  files: File[];
  /** Who we would apply as. */
  companyId: string;
  /** The company's folder in the drive, or null for the top level. */
  folderId: string | null;
  /** The people of the settings who have an address. */
  people: AddCallPerson[];
  /** The time now, as an ISO date-time. */
  now: string;
};

export type AddCallPorts = {
  /** Creates the call in the Grant Management drive on the server. */
  createCall(name: string): Promise<ServerResult<{ id: string }>>;
  upload(
    file: File,
    callId: string,
    onProgress?: (percent: number) => void,
  ): Promise<ServerResult<{ ref: string; mimeType: string }>>;
  /** How far each file's upload is, 0 to 100, by its name. */
  onProgress?(name: string, percent: number): void;
  /** Applies actions to the call on the server, signed by the person. */
  writeCall(callId: string, actions: Action[]): Promise<ServerResult<void>>;
  /** Creates the application in the company's folder and gives its id. */
  createApplication(name: string, folderId: string | null): Promise<string>;
  /** Applies actions to the application. Gives the refusal in plain words, or null. */
  writeApplication(
    applicationId: string,
    actions: Action[],
  ): Promise<string | null>;
  newId(): string;
  /** Hears each step as it starts, so the screen can say what is happening. */
  onStep?(step: AddCallStep): void;
};

/** What is done already, so a retry goes on from where it stopped. */
export type AddCallProgress = {
  callId: string | null;
  /** The link is stored as the call's own page. */
  pageSet: boolean;
  files: FileProgress;
  applicationId: string | null;
};

export const NO_PROGRESS: AddCallProgress = {
  callId: null,
  pageSet: false,
  files: NO_FILE_PROGRESS,
  applicationId: null,
};

export type AddCallResult =
  | { ok: true; callId: string; applicationId: string }
  | {
      ok: false;
      step: AddCallStep;
      problem: ServerProblem;
      /** What exists already, so the screen can lead there. */
      callId: string | null;
      applicationId: string | null;
      /** Give it back to `addCall` to go on from the failed step. */
      progress: AddCallProgress;
    };

/** A name for the new documents until the reading gives the call its title. */
export function nameOfNewCall(input: {
  link: string | null;
  files: File[];
}): string {
  if (input.files.length > 0)
    return input.files[0].name.replace(/\.[a-z0-9]{1,5}$/i, "");
  if (input.link) {
    try {
      const url = new URL(input.link);
      const last = url.pathname.split("/").filter(Boolean).at(-1);
      return last ? `${url.hostname} · ${decodeURIComponent(last)}` : url.host;
    } catch {
      return input.link;
    }
  }
  return "";
}

/** A link a call can be fetched from: http or https, and nothing else. */
export function isCallLink(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

// Keep meaningful query parameters (some portals identify the call by query).
export function callLinkKey(value: string) {
  if (!isCallLink(value)) return null;
  const url = new URL(value);
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "");
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href;
}

export type LinkedCall = {
  id: string;
  url?: string | null;
  files?: readonly { url?: string | null }[];
};

export function existingCall(calls: readonly LinkedCall[], link: string) {
  const key = callLinkKey(link);
  if (!key) return;
  return calls.find(
    (call) =>
      (call.url && callLinkKey(call.url) === key) ||
      call.files?.some((file) => file.url && callLinkKey(file.url) === key),
  );
}

export async function addCall(
  input: AddCallInput,
  ports: AddCallPorts,
  from: AddCallProgress = NO_PROGRESS,
): Promise<AddCallResult> {
  const progress: AddCallProgress = { ...from, files: { ...from.files } };
  const stop = (step: AddCallStep, problem: ServerProblem): AddCallResult => ({
    ok: false,
    step,
    problem,
    callId: progress.callId,
    applicationId: progress.applicationId,
    progress: { ...progress, files: { ...progress.files } },
  });
  const name = nameOfNewCall(input);
  let last: AddCallStep | null = null;
  // Each step is said once, even when two parts of it run one after the other.
  const start = (step: AddCallStep) => {
    if (step !== last) ports.onStep?.(step);
    last = step;
  };

  if (progress.callId === null) {
    start("CREATE_CALL");
    const created = await ports.createCall(name);
    if (!created.ok) return stop("CREATE_CALL", created.problem);
    progress.callId = created.value.id;
  }
  const callId = progress.callId;

  if (input.link && !progress.pageSet) {
    start("ADD_FILE");
    // The link is the call's own page, and a file of the call to fetch.
    const linked = await ports.writeCall(callId, [
      GrantCall.actions.correctDetails({ url: input.link }),
    ]);
    if (!linked.ok) return stop("ADD_FILE", linked.problem);
    progress.pageSet = true;
  }

  const files = await addFiles(
    callId,
    { link: input.link, files: input.files, askReading: true, now: input.now },
    { ...ports, onStep: start },
    progress.files,
  );
  progress.files = files.progress;
  if (!files.ok) return stop(files.step, files.problem);

  if (progress.applicationId === null) {
    start("CREATE_APPLICATION");
    try {
      progress.applicationId = await ports.createApplication(
        name,
        input.folderId,
      );
    } catch (error) {
      return stop("CREATE_APPLICATION", {
        kind: "OTHER",
        message: plainError(error, "start the application"),
      });
    }
  }
  const applicationId = progress.applicationId;

  start("SET_CALL");
  const refused = await ports.writeApplication(applicationId, [
    GrantApplication.actions.setCall({
      callId,
      companyId: input.companyId,
      role: "ALONE",
      people: input.people,
    }),
  ]);
  if (refused !== null) {
    return stop("SET_CALL", { kind: "REJECTED", message: refused });
  }

  return { ok: true, callId, applicationId };
}
