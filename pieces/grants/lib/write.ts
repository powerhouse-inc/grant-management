/**
 * The one function a job writes through. It holds the fixed list of what a
 * job may do to each document type, so a job can't make a person's
 * decision even where the reducer checks nobody. No other file in the piece
 * touches the writer port. A test fails if one does, and another fails if
 * this list holds an operation the specification doesn't mark for jobs.
 */
import type { Action } from "document-model";
import { TYPES, type DocumentType } from "./documents.js";
import type { Ports, Rejected } from "./ports.js";

/**
 * The operations a job may run, by document type. Two operations marked for
 * jobs are left out because the files processor writes them, not a job:
 * `SET_FILE_TEXT` on evidence and `SET_FILE_COPY` on a call.
 */
export const JOB_OPERATIONS: Readonly<Record<DocumentType, readonly string[]>> =
  {
    [TYPES.company]: [
      "SET_FACT",
      "FINISH_FACTS",
      "SET_COMPANY_ENGLISH",
      "PROPOSE_PROFILE",
      "FINISH_PROFILE",
    ],
    [TYPES.evidence]: ["PROPOSE_DETAILS"],
    [TYPES.call]: [
      "SET_CALL_DETAILS",
      "SET_CALL_AI_RULE",
      "SET_CALL_DATE",
      "ADD_CALL_FILE",
      "REQUEST_FETCH",
      "REQUEST_READING",
      "RECORD_READING",
      "START_READING",
      "FAIL_READING",
      "SET_FIT",
      "SET_CALL_ENGLISH",
      "SET_PAST_AWARDS",
      "RECORD_CHANGE",
    ],
    [TYPES.application]: [
      "SET_CALL",
      "SET_AI_RULE",
      "FINISH_REFRESH",
      "CLAIM_MATCH",
      "SET_MATCH",
      "MATCH_FAILED",
      "PROPOSE_JUDGEMENTS",
      "MARK_MISSED",
      "SYNC_CALL",
      "DRAFT_ROW",
      "FINISH_DRAFT",
      "RECORD_CHECKS",
      "RECORD_REVIEW",
      "FINISH_REVIEW",
      "LOG_AI_USE",
      "PROPOSE_RESULT",
      "RECORD_WRITE_BACK_SENT",
      "RECORD_WRITE_BACK_FAILED",
    ],
    [TYPES.source]: ["RECORD_CHECK"],
    [TYPES.settings]: [
      "RECORD_SPENDING",
      "RECORD_ERASURE_NEEDED",
      "FINISH_ERASURE_ASK",
      "RECORD_REMINDER",
      "REPORT_MODEL_PROBLEM",
      "CLEAR_MODEL_PROBLEM",
    ],
  };

/** A job may tighten an application's AI rule to banned, and nothing else. */
const INPUT_RULES: Partial<
  Record<DocumentType, Record<string, (input: unknown) => string | null>>
> = {
  [TYPES.application]: {
    SET_AI_RULE: (input) =>
      typeof input === "object" &&
      input !== null &&
      "rule" in input &&
      input.rule === "BANNED"
        ? null
        : "A job can only set an application's AI rule to banned.",
  },
};

/** The document types a job may create: Watch adds calls, Suggest adds applications. */
export const JOB_CREATES: readonly DocumentType[] = [
  TYPES.call,
  TYPES.application,
];

/** The one document type a job may delete: Clean up removes personal files. */
export const JOB_DELETES: readonly DocumentType[] = [TYPES.evidence];

export type WriteRequest =
  | {
      do: "RUN";
      /** The document as the documents port gave it. Its type picks the list. */
      on: { id: string; type: string };
      actions: Action[];
    }
  | { do: "CREATE"; type: string; driveId: string; name: string }
  | { do: "DELETE"; on: { id: string; type: string } };

/** A job asked for something that isn't on the list. Nothing was written. */
export class NotAJobOperation extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotAJobOperation";
  }
}

/** The document refused an action that is on the list. */
export class WriteRejected extends Error {
  readonly rejected: Rejected[];
  constructor(documentId: string, rejected: Rejected[]) {
    super(
      `Document ${documentId} refused ${rejected
        .map((each) => `${each.type}: ${each.message}`)
        .join("; ")}`,
    );
    this.name = "WriteRejected";
    this.rejected = rejected;
  }
}

function isListed(
  list: readonly DocumentType[],
  type: string,
): type is DocumentType {
  return (list as readonly string[]).includes(type);
}

function assertListed(type: string, actions: Action[]): void {
  const allowed = Object.hasOwn(JOB_OPERATIONS, type)
    ? JOB_OPERATIONS[type as DocumentType]
    : null;
  if (allowed === null) {
    throw new NotAJobOperation(`A job can't write to a ${type} document.`);
  }
  for (const action of actions) {
    if (!allowed.includes(action.type)) {
      throw new NotAJobOperation(
        `A job can't run ${action.type} on a ${type} document.`,
      );
    }
    const refusal = INPUT_RULES[type as DocumentType]?.[action.type]?.(
      action.input,
    );
    if (refusal != null) throw new NotAJobOperation(refusal);
  }
}

/**
 * Runs a job's write. It throws before anything is written when the write
 * isn't on the list, and after when the document refused an action.
 *
 * @returns the id of the document that was written, created or deleted
 */
export async function write(
  ports: Pick<Ports, "writer">,
  request: WriteRequest,
): Promise<string> {
  if (request.do === "CREATE") {
    if (!isListed(JOB_CREATES, request.type)) {
      throw new NotAJobOperation(
        `A job can't create a ${request.type} document.`,
      );
    }
    return ports.writer.create(request.type, request.driveId, request.name);
  }
  if (request.do === "DELETE") {
    if (!isListed(JOB_DELETES, request.on.type)) {
      throw new NotAJobOperation(
        `A job can't delete a ${request.on.type} document.`,
      );
    }
    await ports.writer.remove(request.on.id);
    return request.on.id;
  }
  assertListed(request.on.type, request.actions);
  if (request.actions.length === 0) return request.on.id;
  const rejected = await ports.writer.execute(request.on.id, request.actions);
  if (rejected.length > 0) throw new WriteRejected(request.on.id, rejected);
  return request.on.id;
}
