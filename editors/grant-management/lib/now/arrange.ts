/**
 * How the Now list is laid out. The subgraph gives the items in order. This
 * picks the one thing to do first, keeps overdue decisions right under it,
 * and sets apart what is always shown in a place of its own: failed sources,
 * a Watch that hasn't run, a reached AI limit, and what stops every job.
 */
import type { GrantsNowItem, GrantsNowKind } from "../grants-types.js";

/** Kinds that report on the app's own health. They never take the first place. */
const STANDING: readonly GrantsNowKind[] = [
  "SOURCE_FAILED",
  "WATCH_NOT_RUN",
  "AI_LIMIT_REACHED",
  "AI_NOT_WORKING",
  "JOBS_NOT_SET_UP",
  "JOBS_OUT_OF_DATE",
];

/**
 * Kinds about the jobs themselves: those that stop them, then those that run
 * old code. They show above everything else.
 */
const BLOCKING: readonly GrantsNowKind[] = [
  "JOBS_NOT_SET_UP",
  "AI_NOT_WORKING",
  "JOBS_OUT_OF_DATE",
];

/** The order of the sections under the first thing. */
export const SECTION_ORDER: readonly GrantsNowKind[] = [
  "FUNDER_REQUEST",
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
  "REQUEST_NOT_FINISHED",
  "UNDO",
];

export type NowSection = { kind: GrantsNowKind; items: GrantsNowItem[] };

export type NowLayout = {
  /** The one thing to do first. Empty when nothing needs a person. */
  first: GrantsNowItem | null;
  /** Every other overdue decision. They stay at the top. */
  overdue: GrantsNowItem[];
  /** The rest, by kind, without empty sections. */
  sections: NowSection[];
  failedSources: GrantsNowItem[];
  watchNotRun: GrantsNowItem | null;
  aiLimit: GrantsNowItem | null;
  /** What stops the jobs: missing workflows first, then a refused model. */
  blocking: GrantsNowItem[];
  /** How many things need a person: what the navigation shows beside Now. */
  count: number;
};

export function arrangeNow(items: readonly GrantsNowItem[]): NowLayout {
  const work = items.filter((item) => !STANDING.includes(item.kind));
  const first = work.at(0) ?? null;
  const rest = work.slice(1);
  return {
    first,
    overdue: rest.filter((item) => item.kind === "DECISION_OVERDUE"),
    sections: SECTION_ORDER.map((kind) => ({
      kind,
      items: rest.filter((item) => item.kind === kind),
    })).filter((section) => section.items.length > 0),
    failedSources: items.filter((item) => item.kind === "SOURCE_FAILED"),
    watchNotRun: items.find((item) => item.kind === "WATCH_NOT_RUN") ?? null,
    aiLimit: items.find((item) => item.kind === "AI_LIMIT_REACHED") ?? null,
    blocking: BLOCKING.flatMap((kind) =>
      items.filter((item) => item.kind === kind),
    ),
    count: items.length,
  };
}

/** One home for each outstanding task. The first task and service notices stand alone. */
export function workGroups(layout: NowLayout) {
  const decisions = [...layout.overdue];
  const followUp: GrantsNowItem[] = [];
  const retries: GrantsNowItem[] = [];
  for (const section of layout.sections) {
    for (const item of section.items) {
      if (
        item.kind === "REQUEST_NOT_FINISHED" ||
        item.kind === "REVIEW_STOPPED" ||
        item.kind === "DRAFT_STOPPED" ||
        item.kind === "WRITE_BACK_FAILED" ||
        item.kind === "READING_FAILED"
      ) {
        retries.push(item);
      } else if (
        item.kind === "SUGGESTION" ||
        item.kind === "PROPOSED_RESULT" ||
        (item.kind === "DEADLINE" && item.what === "DECIDE_BY")
      ) {
        decisions.push(item);
      } else {
        followUp.push(item);
      }
    }
  }
  return { decisions, followUp, retries };
}
