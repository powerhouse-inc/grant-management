/**
 * A deadline as the lists show it: the day and time where the funder is and
 * where we are, through the `deadline` rule, shaped for `DeadlineDisplay`.
 * "Where we are" is the viewer's own time zone unless a caller names one.
 */
import { deadline } from "../../kit/rules/deadline.js";
import { formatDay, viewerZone } from "../dates.js";

export type ListDeadline = {
  kind: "dated" | "no_time" | "no_deadline";
  funderTime?: string;
  ourTime?: string;
  dateOnly?: string;
  funderZone?: string;
  ourZone?: string;
  daysLeft?: number;
};

export type CutOffLike = {
  at: string | null;
  timeKnown: boolean | null;
  timeZone: string | null;
};

/** Timed values include the zone name, so equal clock times in distinct
 * zones still need both labels. A date without a time has separate zones. */
export function sharedDeadlineTime(due: ListDeadline): string | null {
  if (due.kind === "dated" && due.funderTime === due.ourTime) {
    return due.funderTime ?? null;
  }
  if (
    due.kind === "no_time" &&
    due.funderZone === due.ourZone &&
    due.funderZone &&
    due.dateOnly
  ) {
    return `${due.dateOnly} (${due.funderZone})`;
  }
  return null;
}

const shown = (side: { day: string; time: string | null; zone: string }) =>
  `${formatDay(side.day)}, ${side.time ?? ""} (${side.zone})`;

/**
 * What to show for a cut-off. `rolling` says the funder set no closing date.
 * The answer is null when the call isn't rolling and no deadline is known,
 * which the screen says in its own words.
 */
export function deadlineInfo(
  cutOff: CutOffLike,
  context: { now: string; rolling?: boolean; ourZone?: string },
): ListDeadline | null {
  if (cutOff.at === null) {
    return context.rolling === true ? { kind: "no_deadline" } : null;
  }
  const due = deadline(
    {
      at: cutOff.at,
      timeKnown: cutOff.timeKnown ?? undefined,
      timeZone: cutOff.timeZone ?? undefined,
    },
    { now: context.now, ourZone: context.ourZone ?? viewerZone() },
  );
  if (due.kind === "NONE") return null;
  if (!due.timeGiven) {
    return {
      kind: "no_time",
      dateOnly: formatDay(due.funder.day),
      funderZone: due.funder.zone,
      ourZone: due.ours.zone,
      daysLeft: due.daysLeft,
    };
  }
  return {
    kind: "dated",
    funderTime: shown(due.funder),
    ourTime: shown(due.ours),
    daysLeft: due.daysLeft,
  };
}
