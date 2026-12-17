/**
 * Plain-English messages for rejected document actions and dispatch failures.
 *
 * Base-reducer 3 documents carry only the error message on OperationRejectedError
 * (errorCode/errorName are set on base-reducer 2), so we inspect both the
 * structured code/name and the reducer's message text.
 */
import { OperationRejectedError } from "@powerhousedao/reactor-browser";
import { strings } from "../ui/strings.js";
import type { UploadTrouble } from "./evidence.js";

export type ErrorFormatContext = {
  signedIn?: boolean;
};

type ErrorWithCode = Error & {
  errorCode?: string;
  errorName?: string;
};

function codeOf(error: Error): string | undefined {
  const maybe = error as ErrorWithCode;
  return maybe.errorCode ?? maybe.errorName;
}

/** Turns one rejected action or write failure into plain English for the screen. */
export function formatDispatchError(
  error: Error | undefined,
  context: ErrorFormatContext = {},
): string {
  if (!error) return strings.errors.notSaved;

  const code = codeOf(error);
  const message = error.message;

  if (code === "NO_SIGNER" || code === "NoSigner") {
    return strings.errors.signInRequired;
  }

  if (code === "NOT_ALLOWED" || code === "NotAllowed") {
    if (context.signedIn === false) {
      return strings.errors.signInRequired;
    }
    if (message.toLowerCase().includes("people list")) {
      return strings.errors.listedPersonOnly;
    }
    return strings.errors.deciderOnly;
  }

  if (
    code === "NOBODY_MAY_DECIDE" ||
    code === "NobodyMayDecide" ||
    message.includes("At least one person must have an address")
  ) {
    return strings.errors.nobodyMayDecide;
  }

  if (
    code === "EXPIRES_BEFORE_ISSUE" ||
    code === "ExpiresBeforeIssue" ||
    message.includes("can't expire on")
  ) {
    return strings.errors.expiresBeforeIssue;
  }

  if (message.includes("Sign in to")) {
    return strings.errors.signInRequired;
  }

  if (message.includes("Only a person who may decide")) {
    return context.signedIn === false
      ? strings.errors.signInRequired
      : strings.errors.deciderOnly;
  }

  if (message.includes("Only a person on the people list")) {
    return context.signedIn === false
      ? strings.errors.signInRequired
      : strings.errors.listedPersonOnly;
  }

  if (OperationRejectedError.isError(error)) {
    return message || strings.errors.rejectedFallback;
  }

  return message
    ? `${strings.errors.notSavedPrefix}${message}`
    : strings.errors.notSaved;
}

/** Formats a list of dispatch errors into one readable message. */
export function formatDispatchErrors(
  errors: readonly Error[],
  context: ErrorFormatContext = {},
): string {
  if (errors.length === 0) return strings.errors.notSaved;
  const unique = Array.from(
    new Set(errors.map((err) => formatDispatchError(err, context))),
  );
  return unique.join(" ");
}

/** Says in plain words why a file was not uploaded. */
export function formatUploadTrouble(trouble: UploadTrouble): string {
  switch (trouble.kind) {
    case "CONFLICT":
      return strings.errors.uploadConflict;
    case "TOO_LARGE":
      return strings.errors.uploadTooLarge;
    case "CHANGED_ON_THE_WAY":
      return strings.errors.uploadChanged;
    case "CANCELLED":
      return strings.errors.uploadCancelled;
    case "OTHER":
      return trouble.message
        ? `${strings.errors.uploadFailedPrefix}${trouble.message}`
        : strings.errors.notSaved;
    default:
      // Bytes the server already holds are no trouble at all.
      return "";
  }
}
