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
export const CALL_FILE_TYPES =
  ".pdf,.docx,.xlsx,.html,.htm,.md,.markdown,.txt,.csv,.json,.zip";

export type AddFileStep = "UPLOAD" | "ADD_FILE" | "ASK_READING";

export type AddFileInput = {
  /** A web link to the file. */
  link: string | null;
  /** The files themselves, to upload, in the order chosen. */
  files: File[];
  /** Whether a reading is asked for once the file is in. */
  askReading: boolean;
  /** The time now, as an ISO date-time. */
  now: string;
};

export type AddFilePorts = {
  upload(
    file: File,
    callId: string,
    onProgress?: (percent: number) => void,
  ): Promise<ServerResult<{ ref: string; mimeType: string }>>;
  /** Applies actions to the call on the server, signed by the person. */
  writeCall(callId: string, actions: Action[]): Promise<ServerResult<void>>;
  newId(): string;
  onStep?(step: AddFileStep): void;
  /** How far each file's upload is, 0 to 100, by its name. */
  onProgress?(name: string, percent: number): void;
};

/** What is done already. Files are known by their name and size. */
export type FileProgress = {
  /** The stored copy of each uploaded file. */
  copies: Record<string, string>;
  /** The files added to the call. */
  added: string[];
  linkAdded: boolean;
  readingAsked: boolean;
};

export const NO_FILE_PROGRESS: FileProgress = {
  copies: {},
  added: [],
  linkAdded: false,
  readingAsked: false,
};

/** How a chosen file is known across a retry. */
export function fileKey(file: File): string {
  return `${file.name}|${file.size}`;
}

/** Whether any part of an add landed, so what it was made from stays. */
export function fileStarted(progress: FileProgress): boolean {
  return Object.keys(progress.copies).length > 0 || progress.linkAdded;
}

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
  const progress: FileProgress = {
    ...from,
    copies: { ...from.copies },
    added: [...from.added],
  };
  const stop = (step: AddFileStep, problem: ServerProblem): AddFileResult => ({
    ok: false,
    step,
    problem,
    progress: { ...progress, copies: { ...progress.copies } },
  });

  const toUpload = input.files.filter(
    (file) => !Object.hasOwn(progress.copies, fileKey(file)),
  );
  if (toUpload.length > 0) ports.onStep?.("UPLOAD");
  for (const file of toUpload) {
    const uploaded = await ports.upload(file, callId, (percent) =>
      ports.onProgress?.(file.name, percent),
    );
    if (!uploaded.ok) return stop("UPLOAD", uploaded.problem);
    progress.copies[fileKey(file)] = uploaded.value.ref;
    ports.onProgress?.(file.name, 100);
  }

  // One write for each action, so each one that lands is known.
  const toAdd = input.files.filter(
    (file) => !progress.added.includes(fileKey(file)),
  );
  if ((input.link && !progress.linkAdded) || toAdd.length > 0) {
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
  for (const file of toAdd) {
    if (!Object.hasOwn(progress.copies, fileKey(file))) continue;
    const copy = progress.copies[fileKey(file)];
    const added = await ports.writeCall(callId, [
      GrantCall.actions.addCallFile({
        id: ports.newId(),
        name: file.name,
        copy: copy as AttachmentRef,
      }),
    ]);
    if (!added.ok) return stop("ADD_FILE", added.problem);
    progress.added.push(fileKey(file));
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
