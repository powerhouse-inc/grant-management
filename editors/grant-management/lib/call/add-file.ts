/**
 * Adding the funder's file to a call, by link, by an uploaded copy, or
 * both, and then asking for a reading. Adding a call on Now and adding a
 * file on the Call screen share it, so a call made without a file (a Power
 * BD lead, or a call whose file came later) can still be fetched and read.
 *
 * Each step that succeeded is kept in the progress, so trying again after a
 * failure goes on from the step that failed instead of adding the file twice.
 */
import type { Action } from "document-model";
import { GrantCall } from "document-models/grant-call";
import type { ServerProblem, ServerResult } from "../server.js";

/** The kinds of file the readers take, for a file picker. */
export const CALL_FILE_TYPES = ".pdf,.docx,.xlsx,.html,.htm,.txt,.zip";

export type AddFileStep = "UPLOAD" | "ADD_FILE" | "ASK_READING";

export type AddFileInput = {
  /** A web link to the file. */
  link: string | null;
  /** The file itself, to upload. */
  file: File | null;
  /** Whether a reading is asked for once the file is in. */
  askReading: boolean;
  /** The time now, as an ISO date-time. */
  now: string;
};

export type AddFilePorts = {
  upload(
    file: File,
    callId: string,
  ): Promise<ServerResult<{ ref: string; mimeType: string }>>;
  /** Applies actions to the call on the server, signed by the person. */
  writeCall(callId: string, actions: Action[]): Promise<ServerResult<void>>;
  newId(): string;
  onStep?(step: AddFileStep): void;
};

/** What is done already. */
export type FileProgress = {
  copy: string | null;
  linkAdded: boolean;
  copyAdded: boolean;
  readingAsked: boolean;
};

export const NO_FILE_PROGRESS: FileProgress = {
  copy: null,
  linkAdded: false,
  copyAdded: false,
  readingAsked: false,
};

export type AddFileResult =
  | { ok: true; progress: FileProgress }
  | {
      ok: false;
      step: AddFileStep;
      problem: ServerProblem;
      progress: FileProgress;
    };

type AttachmentRef = `attachment://v${number}:${string}`;

/** The name a linked file is shown by: the link's last part, or the link. */
export function nameOfLink(link: string): string {
  try {
    const last = new URL(link).pathname.split("/").filter(Boolean).at(-1);
    return last ? decodeURIComponent(last) : link;
  } catch {
    return link;
  }
}

export async function addFiles(
  callId: string,
  input: AddFileInput,
  ports: AddFilePorts,
  from: FileProgress = NO_FILE_PROGRESS,
  /** The name a linked file gets; the link itself unless given. */
  linkName?: string,
): Promise<AddFileResult> {
  const progress = { ...from };
  const stop = (step: AddFileStep, problem: ServerProblem): AddFileResult => ({
    ok: false,
    step,
    problem,
    progress: { ...progress },
  });

  if (input.file && progress.copy === null) {
    ports.onStep?.("UPLOAD");
    const uploaded = await ports.upload(input.file, callId);
    if (!uploaded.ok) return stop("UPLOAD", uploaded.problem);
    progress.copy = uploaded.value.ref;
  }

  // One write for each action, so each one that lands is known.
  if (
    (input.link && !progress.linkAdded) ||
    (input.file && !progress.copyAdded)
  ) {
    ports.onStep?.("ADD_FILE");
  }
  if (input.link && !progress.linkAdded) {
    const added = await ports.writeCall(callId, [
      GrantCall.actions.addCallFile({
        id: ports.newId(),
        name: linkName ?? input.link,
        url: input.link,
      }),
    ]);
    if (!added.ok) return stop("ADD_FILE", added.problem);
    progress.linkAdded = true;
  }
  if (input.file && progress.copy !== null && !progress.copyAdded) {
    const added = await ports.writeCall(callId, [
      GrantCall.actions.addCallFile({
        id: ports.newId(),
        name: input.file.name,
        copy: progress.copy as AttachmentRef,
      }),
    ]);
    if (!added.ok) return stop("ADD_FILE", added.problem);
    progress.copyAdded = true;
  }

  if (input.askReading && !progress.readingAsked) {
    ports.onStep?.("ASK_READING");
    const asked = await ports.writeCall(callId, [
      GrantCall.actions.requestReading({ at: input.now }),
    ]);
    if (!asked.ok) return stop("ASK_READING", asked.problem);
    progress.readingAsked = true;
  }

  return { ok: true, progress };
}
