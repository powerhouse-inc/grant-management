import type { GrantsNowItem, GrantsNowKind } from "../../grants-types.js";

/** A Now item with every field empty but the ones given. */
export function item(
  kind: GrantsNowKind,
  more: Partial<GrantsNowItem> = {},
): GrantsNowItem {
  return {
    key: `${kind}:${more.documentId ?? more.applicationId ?? "x"}`,
    kind,
    what: null,
    documentId: null,
    documentType: null,
    applicationId: null,
    callId: null,
    companyId: null,
    title: null,
    text: null,
    dueAt: null,
    timeKnown: null,
    timeZone: null,
    daysLeft: null,
    at: null,
    by: null,
    count: null,
    ...more,
  };
}

export const ALL_KINDS: GrantsNowKind[] = [
  "FUNDER_REQUEST",
  "DECISION_OVERDUE",
  "DEADLINE",
  "PROPOSED_RESULT",
  "MISSED_TO_EXPLAIN",
  "EVIDENCE_EXPIRING",
  "QUESTION",
  "ERASURE_NEEDED",
  "CONTRACT_DATE_NEEDED",
  "REVIEW_STOPPED",
  "DRAFT_STOPPED",
  "READING_FAILED",
  "WRITE_BACK_FAILED",
  "SUGGESTION",
  "SOURCE_FAILED",
  "WATCH_NOT_RUN",
  "AI_LIMIT_REACHED",
  "AI_NOT_WORKING",
  "JOBS_NOT_SET_UP",
  "JOBS_OUT_OF_DATE",
  "REQUEST_NOT_FINISHED",
  "UNDO",
];
