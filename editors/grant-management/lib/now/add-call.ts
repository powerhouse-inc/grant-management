/**
 * Adding a call by hand, as one sequence: create the call in the Grant calls
 * drive, add its file, ask for a reading, then create the application in the
 * company drive and tie it to the call.
 *
 * Every step outside the process is a port, so a test can run the sequence
 * and stop it anywhere. It stops at the first step that fails and says which
 * one, with the ids made so far, so the person is never left guessing what
 * exists.
 */
import type { Action } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import { GrantCall } from "document-models/grant-call";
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
  /** The call's guide, as a file. */
  file: File | null;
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
  /** Creates a document in the Grant Management drive on the server. */
  createCall(name: string): Promise<ServerResult<{ id: string }>>;
  upload(
    file: File,
    callId: string,
  ): Promise<ServerResult<{ ref: string; mimeType: string }>>;
  /** Applies actions to the call on the server, signed by the person. */
  writeCall(callId: string, actions: Action[]): Promise<ServerResult<void>>;
  /** Creates the application document in the company drive and gives its id. */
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

export type AddCallResult =
  | { ok: true; callId: string; applicationId: string }
  | {
      ok: false;
      step: AddCallStep;
      problem: ServerProblem;
      /** What exists already, so the screen can lead there. */
      callId: string | null;
      applicationId: string | null;
    };

/** A name for the new documents until the reading gives the call its title. */
export function nameOfNewCall(input: {
  link: string | null;
  file: File | null;
}): string {
  if (input.file) return input.file.name.replace(/\.[a-z0-9]{1,5}$/i, "");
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

export async function addCall(
  input: AddCallInput,
  ports: AddCallPorts,
): Promise<AddCallResult> {
  let callId: string | null = null;
  let applicationId: string | null = null;
  const stop = (step: AddCallStep, problem: ServerProblem): AddCallResult => ({
    ok: false,
    step,
    problem,
    callId,
    applicationId,
  });
  const name = nameOfNewCall(input);
  const start = (step: AddCallStep) => ports.onStep?.(step);

  start("CREATE_CALL");
  const created = await ports.createCall(name);
  if (!created.ok) return stop("CREATE_CALL", created.problem);
  callId = created.value.id;

  let copy: string | null = null;
  if (input.file) {
    start("UPLOAD");
    const uploaded = await ports.upload(input.file, callId);
    if (!uploaded.ok) return stop("UPLOAD", uploaded.problem);
    copy = uploaded.value.ref;
  }

  // One write for each step that depends on the one before: the server
  // orders the actions of one write by time and id, not by their place.
  start("ADD_FILE");
  if (input.link) {
    // The link is the call's own page, and a file of the call to fetch.
    const linked = await ports.writeCall(callId, [
      GrantCall.actions.correctDetails({ url: input.link }),
    ]);
    if (!linked.ok) return stop("ADD_FILE", linked.problem);
    const added = await ports.writeCall(callId, [
      GrantCall.actions.addCallFile({
        id: ports.newId(),
        name: input.link,
        url: input.link,
      }),
    ]);
    if (!added.ok) return stop("ADD_FILE", added.problem);
  }
  if (input.file && copy !== null) {
    const added = await ports.writeCall(callId, [
      GrantCall.actions.addCallFile({
        id: ports.newId(),
        name: input.file.name,
        copy: copy as `attachment://v${number}:${string}`,
      }),
    ]);
    if (!added.ok) return stop("ADD_FILE", added.problem);
  }

  start("ASK_READING");
  const asked = await ports.writeCall(callId, [
    GrantCall.actions.requestReading({ at: input.now }),
  ]);
  if (!asked.ok) return stop("ASK_READING", asked.problem);

  start("CREATE_APPLICATION");
  try {
    applicationId = await ports.createApplication(name, input.folderId);
  } catch (error) {
    return stop("CREATE_APPLICATION", {
      kind: "OTHER",
      message: error instanceof Error ? error.message : String(error),
    });
  }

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
