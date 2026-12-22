/**
 * The daily reminder as text. It is built from the same list the Now screen
 * shows, so the mail and the screen can't disagree.
 *
 * A mail leaves our servers, so each line holds only what kind of thing
 * waits, a title and a date. It never holds a funder's request, a question,
 * a name or an address. The mail port adds one link that opens the app.
 */
import type { NowItem } from "../../../editors/grant-management/kit/now/needs-person.js";
import { OUR_ZONE } from "../../../editors/grant-management/kit/rules/deadline.js";
import { inZone } from "../../../editors/grant-management/kit/rules/zones.js";
import type { Mail } from "./ports.js";

/** What each kind of item is called in the mail. An item's finer code comes first. */
const LABELS: Partial<Record<string, string>> = {
  FUNDER_REQUEST: "A funder's request to answer",
  DECISION_OVERDUE: "A decision that is overdue",
  CUT_OFF: "A deadline that is close",
  DECIDE_BY: "A decision that is due soon",
  DEADLINE: "A deadline that is close",
  PROPOSED_RESULT: "A result to check",
  MISSED_TO_EXPLAIN: "A missed deadline to explain",
  EXPIRED: "Evidence that has expired",
  EXPIRING: "Evidence that expires soon",
  EVIDENCE_EXPIRING: "Evidence that expires soon",
  ERASURE_NEEDED: "A file needs an admin to erase it",
  REVIEW_STOPPED: "A review stopped",
  DRAFT_STOPPED: "A draft stopped before the last item",
  WRITE_BACK_FAILED: "Giving back to the vault failed",
  READING_FAILED: "A call's reading failed",
  CONTRACT_DATE_NEEDED: "A contract retention date is missing",
  QUESTION: "A question for you",
  SUGGESTION: "A suggested call",
  SOURCE_FAILED: "A source that failed",
  WATCH_NOT_RUN: "The daily watch has not run",
  AI_LIMIT_REACHED: "The month's AI limit is reached",
  AI_NOT_WORKING: "AI jobs can't run: the model service refused them",
  JOBS_NOT_SET_UP: "Some grant jobs aren't set up on the server",
  JOBS_OUT_OF_DATE: "Some grant jobs run an older version",
  REQUEST_NOT_FINISHED: "A request that didn't finish",
  UNDO: "A change that was taken back outside the app",
};

/** The kinds whose finer code says more than the kind. */
const BY_WHAT = ["DEADLINE", "EVIDENCE_EXPIRING"];

function labelOf(item: Pick<NowItem, "kind" | "what">): string {
  const finer = BY_WHAT.includes(item.kind)
    ? LABELS[item.what ?? ""]
    : undefined;
  return finer ?? LABELS[item.kind] ?? "Something that needs a person";
}

/** The day an item is due or happened, where we are. Null when it has none. */
function dayOf(
  item: Pick<NowItem, "dueAt" | "at" | "timeKnown">,
): string | null {
  const instant = item.dueAt ?? item.at;
  if (instant === null) return null;
  // A day without a time is stored as midnight UTC, and is that day everywhere.
  return item.timeKnown === false && item.dueAt !== null
    ? instant.slice(0, 10)
    : inZone(instant, OUR_ZONE).day;
}

export function lineOf(
  item: Pick<NowItem, "kind" | "what" | "title" | "dueAt" | "at" | "timeKnown">,
): string {
  const title = item.title?.replace(/\s+/g, " ").trim() ?? "";
  const day = dayOf(item);
  return `- ${labelOf(item)}${title === "" ? "" : `: ${title}`}${day === null ? "" : `, ${day}`}`;
}

/** One mail for everything that needs a person. Call it only with at least one item. */
export function reminderMail(items: NowItem[], to: string[]): Mail {
  const count =
    items.length === 1 ? "1 thing needs" : `${items.length} things need`;
  return {
    to,
    subject: `Grant Management: ${count} you`,
    text: [
      `${count} a person in Grant Management.`,
      "",
      ...items.map(lineOf),
    ].join("\n"),
  };
}
