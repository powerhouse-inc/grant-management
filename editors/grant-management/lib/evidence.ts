/**
 * Pure helpers for evidence files: expiry status, privacy rules and neutral
 * names for personal files.
 */
import { EVIDENCE_WITHIN_DAYS } from "../kit/now/needs-person.js";
import { deleteOn } from "../kit/rules/delete-on.js";
import type { FileUse } from "../kit/rules/delete-on.js";
import { fileUseOf, filesUsedBy } from "../kit/rules/files-used-by.js";
import type { FileHolder } from "../kit/rules/files-used-by.js";
import { strings } from "../ui/strings.js";
import { fill } from "./call/text.js";
import { diffDaysUtc, requestState } from "./dates.js";

export const ALWAYS_PRIVATE_EVIDENCE_KINDS = ["CV", "EMPLOYMENT_FORM"] as const;

export type ExpiryStatus = "none" | "valid" | "expiring_soon" | "expired";

/** True when the evidence kind is always confidential and personal. */
export function isAlwaysPrivateKind(kind: string | null | undefined): boolean {
  return kind === "CV" || kind === "EMPLOYMENT_FORM";
}

/**
 * Classifies an evidence expiry date against `todayDay` (`YYYY-MM-DD`). The
 * Now list uses the same number of days, so both screens call the same file
 * "expiring".
 */
export function classifyEvidenceExpiry(
  validUntil: string | null | undefined,
  todayDay: string,
  warningDays = EVIDENCE_WITHIN_DAYS,
): ExpiryStatus {
  if (!validUntil) return "none";
  const diff = diffDaysUtc(todayDay, validUntil);
  if (diff === null) return "none";
  if (diff < 0) return "expired";
  if (diff <= warningDays) return "expiring_soon";
  return "valid";
}

/** Days until expiry (negative when expired, null when no expiry date). */
export function daysUntilExpiry(
  validUntil: string | null | undefined,
  todayDay: string,
): number | null {
  if (!validUntil) return null;
  return diffDaysUtc(todayDay, validUntil);
}

/** The English neutral name older personal files were given. */
const ENGLISH_NAME = /^personal file \d+$/i;

/** A pattern for names made from `template`, whose `{n}` is the number. */
function namePattern(template: string): RegExp {
  const [before, after = ""] = template
    .split("{n}")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${before}\\d+${after}$`, "i");
}

/** True when a drive entry already has the neutral name of a personal file, in this language or in English. */
export function isNeutralPersonalFileName(
  name: string,
  template: string = strings.company.personalFileName,
): boolean {
  const trimmed = name.trim();
  return namePattern(template).test(trimmed) || ENGLISH_NAME.test(trimmed);
}

/**
 * The next neutral name for a personal file, such as "Personal file 3": one
 * more than the highest number ending the names of the personal files there
 * are. The number is read whatever language the names are in.
 */
export function nextPersonalFileName(
  personalFileNames: readonly string[],
  template: string = strings.company.personalFileName,
): string {
  let highest = 0;
  for (const name of personalFileNames) {
    const match = /(\d+)\s*$/.exec(name);
    const n = match ? Number(match[1]) : 0;
    if (Number.isSafeInteger(n) && n > highest) highest = n;
  }
  return fill(template, { n: highest + 1 });
}

export type PrivacyLabels = {
  kind: string;
  confidential: boolean;
  personal: boolean;
};

/**
 * What the privacy marks become when a person picks a kind. A CV or an
 * employment form is always confidential and personal; other kinds keep the
 * marks the person already chose.
 */
export function privacyLabelsForKind(
  kind: string,
  current: Pick<PrivacyLabels, "confidential" | "personal">,
): PrivacyLabels {
  return isAlwaysPrivateKind(kind)
    ? { kind, confidential: true, personal: true }
    : { kind, confidential: current.confidential, personal: current.personal };
}

/** A personal file is always confidential. */
export function privacyLabelsForPersonal(
  personal: boolean,
  confidential: boolean,
): Pick<PrivacyLabels, "confidential" | "personal"> {
  return { personal, confidential: personal ? true : confidential };
}

/** True when any privacy label differs from what is saved. */
export function privacyLabelsChanged(
  saved: PrivacyLabels,
  draft: PrivacyLabels,
): boolean {
  return (
    saved.kind !== draft.kind ||
    saved.confidential !== draft.confidential ||
    saved.personal !== draft.personal
  );
}

/** True when a personal drive entry still needs a neutral document name. */
export function needsPersonalFileName(
  personal: boolean,
  currentName: string,
): boolean {
  return personal && !isNeutralPersonalFileName(currentName);
}

/** Ensures a browser File has a non-empty MIME type before Switchboard upload. */
export function normalizeUploadFile(file: File): File {
  if (file.type) return file;
  return new File([file], file.name, { type: "application/octet-stream" });
}

export type ReadingState =
  /** There is no file to read. */
  | { kind: "NO_FILE" }
  /** Nobody has asked for a reading, and none was recorded. */
  | { kind: "NOT_ASKED" }
  | { kind: "READING"; askedAt: string }
  /** Asked more than an hour ago, with no answer. */
  | { kind: "DID_NOT_FINISH"; askedAt: string }
  | { kind: "PROBLEM"; problem: string }
  | { kind: "READ"; pages: number };

type ReadableEvidence = {
  file?: unknown;
  readAskedAt?: string | null;
  pages?: number | null;
  problem?: string | null;
};

/** How the reading of an evidence file stands. A waiting request comes first: it is the newest news. */
export function readingState(
  evidence: ReadableEvidence,
  nowMs: number,
): ReadingState {
  if (evidence.file == null) return { kind: "NO_FILE" };
  const asked = requestState(evidence.readAskedAt, nowMs);
  if (asked === "WAITING") {
    return { kind: "READING", askedAt: evidence.readAskedAt as string };
  }
  if (asked === "LATE") {
    return { kind: "DID_NOT_FINISH", askedAt: evidence.readAskedAt as string };
  }
  if (evidence.problem != null && evidence.problem.trim() !== "") {
    return { kind: "PROBLEM", problem: evidence.problem.trim() };
  }
  if (evidence.pages != null) return { kind: "READ", pages: evidence.pages };
  return { kind: "NOT_ASKED" };
}

export const DETAIL_FIELDS = [
  "title",
  "issuer",
  "issuedOn",
  "validUntil",
  "signedBy",
] as const;
export type DetailField = (typeof DETAIL_FIELDS)[number];

type DetailedEvidence = Partial<
  Record<DetailField, string | null | undefined>
> & { setByPerson?: readonly string[] | null };

/**
 * The details a job proposed and no person has set yet. They show as
 * unconfirmed until a person confirms them.
 */
export function proposedDetails(
  evidence: DetailedEvidence,
): { field: DetailField; value: string }[] {
  const byPerson = evidence.setByPerson ?? [];
  return DETAIL_FIELDS.flatMap((field) => {
    const value = evidence[field];
    return value != null && value !== "" && !byPerson.includes(field)
      ? [{ field, value }]
      : [];
  });
}

/** What the deletion rule needs to know of one application in the drive. */
export type ApplicationUse = FileHolder & {
  id: string;
  name: string;
  stage?: string | null;
  closedOn?: string | null;
  keepFilesUntil?: string | null;
  result?: { funded?: boolean | null; letterId?: string | null } | null;
};

/**
 * The applications that use an evidence file anywhere, as the Clean up job
 * counts them: rows, sources, packages and the result's letter.
 */
export function usesOf(
  evidenceId: string,
  applications: readonly ApplicationUse[],
): FileUse[] {
  return applications
    .filter((application) => filesUsedBy(application).has(evidenceId))
    .map(fileUseOf);
}

/** The applications that use an evidence file, by name, so a person sees what a deletion would break. */
export function usedByNames(
  evidenceId: string,
  applications: readonly ApplicationUse[],
): string[] {
  return applications
    .filter((application) => filesUsedBy(application).has(evidenceId))
    .map((application) => application.name);
}

export type DeletionNote =
  | { kind: "NOT_PERSONAL" }
  /** An application that uses the file is still open. */
  | { kind: "KEPT_WHILE_OPEN"; applicationId: string }
  /** A funded application used it, and nobody has said how long the contract keeps files. */
  | { kind: "ASK_CONTRACT_DATE"; applicationId: string }
  | {
      kind: "DUE";
      /** The day it is due, as `YYYY-MM-DD`. */
      day: string;
      /** True once that day has come. */
      now: boolean;
      why: "NEVER_USED" | "LAST_CLOSED" | "CONTRACT";
    };

/**
 * When a personal file is due for deletion, and why. The day is `deleteOn`'s.
 * The reason is read off the same uses: a file no application used counts
 * from the day it was added, a contract date counts when it is the later
 * one, and otherwise the last application to close counts.
 */
export function deletionNote(
  file: { personal: boolean; addedAt: string },
  uses: FileUse[],
  todayDay: string,
): DeletionNote {
  const due = deleteOn(file, uses);
  if (due.kind === "NOT_PERSONAL") return { kind: "NOT_PERSONAL" };
  if (due.kind === "KEEP") {
    return { kind: "KEPT_WHILE_OPEN", applicationId: due.applicationId };
  }
  if (due.kind === "ASK_CONTRACT_DATE") {
    return { kind: "ASK_CONTRACT_DATE", applicationId: due.applicationId };
  }
  const day = due.day.slice(0, 10);
  const why =
    uses.length === 0
      ? "NEVER_USED"
      : uses.some((use) => use.keepFilesUntil?.slice(0, 10) === day)
        ? "CONTRACT"
        : "LAST_CLOSED";
  return { kind: "DUE", day, now: day <= todayDay.slice(0, 10), why };
}

/** An evidence file already kept, by its attachment reference and the name it goes by. */
export type KeptFile = { ref: string | null; title: string };

/**
 * The names of the evidence that already holds this exact file. The same
 * bytes always give the same reference, so equal references mean one file.
 */
export function sameFileTitles(
  kept: readonly KeptFile[],
  ref: string,
): string[] {
  return kept.filter((file) => file.ref === ref).map((file) => file.title);
}

export type UploadTrouble =
  /** The server already holds these bytes. Nothing is wrong: the reference is good. */
  | { kind: "ALREADY_STORED"; ref: string | null }
  /** The server holds a different, unfinished upload under this file's reference. */
  | { kind: "CONFLICT" }
  | { kind: "TOO_LARGE" }
  /** The bytes that arrived were not the bytes that were hashed. */
  | { kind: "CHANGED_ON_THE_WAY" }
  | { kind: "CANCELLED" }
  | { kind: "OTHER"; message: string };

/**
 * What a failed upload means.
 *
 * The server answers a reservation with 409 in two cases. When it already
 * holds the same bytes, the answer names their reference, the attachment
 * client uses it and sends nothing, and the upload succeeds: a person never
 * sees that case as an error, only the browser's own log of the 409 answer.
 * Any other 409 is a real conflict, and the client throws
 * "Reservation create failed: 409".
 */
export function uploadTrouble(error: unknown): UploadTrouble {
  const name =
    typeof error === "object" && error !== null && "name" in error
      ? String(error.name)
      : "";
  const message = error instanceof Error ? error.message : String(error);
  if (name === "AttachmentAlreadyExists") {
    const ref = (error as { ref?: unknown }).ref;
    return {
      kind: "ALREADY_STORED",
      ref: typeof ref === "string" ? ref : null,
    };
  }
  if (name === "AbortError") return { kind: "CANCELLED" };
  if (name === "UploadTooLarge" || /\b413\b/.test(message)) {
    return { kind: "TOO_LARGE" };
  }
  if (name === "HashMismatch" || name === "SizeMismatch") {
    return { kind: "CHANGED_ON_THE_WAY" };
  }
  if (/\b409\b/.test(message)) return { kind: "CONFLICT" };
  return { kind: "OTHER", message };
}

export type ExpiryPhrase =
  | { kind: "EXPIRED_DAYS_AGO"; days: number }
  | { kind: "EXPIRED_YESTERDAY" }
  | { kind: "EXPIRES_TODAY" }
  | { kind: "EXPIRES_TOMORROW" }
  | { kind: "EXPIRES_IN_DAYS"; days: number };

/**
 * How to say when a file expires, for one that has expired or expires
 * within the warning days. Null for a file that needs no warning.
 */
export function expiryPhrase(
  validUntil: string | null | undefined,
  todayDay: string,
): ExpiryPhrase | null {
  const left = daysUntilExpiry(validUntil, todayDay);
  if (left === null || left > EVIDENCE_WITHIN_DAYS) return null;
  if (left < -1) return { kind: "EXPIRED_DAYS_AGO", days: -left };
  if (left === -1) return { kind: "EXPIRED_YESTERDAY" };
  if (left === 0) return { kind: "EXPIRES_TODAY" };
  if (left === 1) return { kind: "EXPIRES_TOMORROW" };
  return { kind: "EXPIRES_IN_DAYS", days: left };
}

/** True when an application that is still open uses the file in one of its rows. */
export function usedByOpenApplication(
  evidenceId: string,
  applications: readonly ApplicationUse[],
): boolean {
  return usesOf(evidenceId, applications).some((use) => use.closedOn === null);
}
