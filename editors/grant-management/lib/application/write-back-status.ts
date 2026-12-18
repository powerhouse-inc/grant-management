/**
 * Where an application's write-back stands, for the "Give back to the
 * vault" section of the Application screen (ADR 0043), and the input of the
 * approval a person sends from it.
 */
import { requestState, type RequestState } from "../call/requests.js";
import type { ApplicationState } from "./types.js";
import {
  chosenParts,
  type WriteBackDraft,
  type WriteBackPart,
} from "./write-back.js";

type Approved = NonNullable<ApplicationState["writeBack"]>;

export type WriteBackStatus =
  /** The drive names no vault, or no result is recorded: the section isn't shown. */
  | { kind: "HIDDEN" }
  /** Nothing approved yet: every part, with a box to leave each out. */
  | { kind: "TO_APPROVE" }
  /** Approved and waiting for the job. After an hour a person may approve again. */
  | {
      kind: "WAITING";
      request: Exclude<RequestState, "NONE">;
      approved: Approved;
    }
  /** The last send failed: what went wrong, and a way to approve again. */
  | { kind: "FAILED"; problem: string; at: string; approved: Approved }
  /** Approved, but no send is waiting and none failed, such as before the drive had a vault. */
  | { kind: "NOT_SENT"; approved: Approved }
  /** The vault took it. Nothing changes any more. */
  | { kind: "SENT"; sentAt: string; approved: Approved };

export function writeBackStatus(
  state: Pick<
    ApplicationState,
    "stage" | "result" | "writeBack" | "writeBackAskedAt"
  >,
  hasVault: boolean,
  now: string,
): WriteBackStatus {
  const approved = state.writeBack ?? null;
  // A sent write-back stays on view, even if the vault was unset later.
  if (approved?.sentAt != null) {
    return { kind: "SENT", sentAt: approved.sentAt, approved };
  }
  if (!hasVault || state.stage !== "DECIDED" || state.result == null) {
    return { kind: "HIDDEN" };
  }
  if (approved === null) return { kind: "TO_APPROVE" };
  const request = requestState(state.writeBackAskedAt, now);
  if (request !== "NONE") return { kind: "WAITING", request, approved };
  if (approved.failed != null) {
    return {
      kind: "FAILED",
      problem: approved.failed.problem,
      at: approved.failed.at,
      approved,
    };
  }
  return { kind: "NOT_SENT", approved };
}

/** Whether a person may approve now: first, after a failure, or when a send didn't finish. */
export function mayApproveAgain(status: WriteBackStatus): boolean {
  return (
    status.kind === "TO_APPROVE" ||
    status.kind === "FAILED" ||
    status.kind === "NOT_SENT" ||
    (status.kind === "WAITING" && status.request === "NOT_FINISHED")
  );
}

/**
 * The parts left out of an earlier approval, so approving again starts
 * from the person's last choice. A part that is new since then is kept in.
 */
export function leftOutBefore(
  draft: WriteBackDraft,
  approved: Approved | null,
): Set<string> {
  if (approved === null) return new Set();
  const kept = new Set(
    approved.parts.map((each) => `${each.kind}:${each.fromId ?? ""}`),
  );
  return new Set(
    draft.parts
      .map((each) => `${each.kind}:${each.fromId ?? ""}`)
      .filter((key) => !kept.has(key)),
  );
}

/** The input of `approveWriteBack`: the parts a person kept, exactly as shown. */
export function approvalInput(
  draft: WriteBackDraft,
  leftOut: ReadonlySet<string>,
  at: string,
): {
  title: string;
  header: string;
  parts: {
    kind: WriteBackPart["kind"];
    fromId?: string;
    heading: string;
    text: string;
  }[];
  at: string;
} | null {
  if (draft.blocked !== null) return null;
  const parts = chosenParts(draft.parts, leftOut);
  if (parts.length === 0) return null;
  return {
    title: draft.title,
    header: draft.header,
    parts: parts.map((part) => ({
      kind: part.kind,
      ...(part.fromId === null ? {} : { fromId: part.fromId }),
      heading: part.heading,
      text: part.text,
    })),
    at,
  };
}
