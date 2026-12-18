/**
 * How a job's dates meet the dates a call already holds. Two jobs set
 * dates, and they must not undo each other every day:
 *
 * - For a call from the EU portal, Watch says which dates exist. The reading
 *   only adds the time of day and the quote to a date on the same day.
 * - For every other call, the reading says which dates exist. It moves or
 *   removes a date it didn't give only when the call no longer has that
 *   date's words (ADR 0032).
 *
 * A date a person corrected or added is never touched.
 */
import type { CallState } from "./documents.js";
import { dayOf } from "./time.js";

export type CallDate = CallState["dates"][number];

/** A date as a job read it. `id` is filled in when it replaces a date the call holds. */
export type WantedDate = {
  kind: CallDate["kind"];
  at: string;
  timeKnown: boolean;
  timeZone: string;
  source: CallDate["source"];
};

/** The input of `setCallDate`. */
export type DateToSet = WantedDate & { id: string; gone: boolean };

export type DateChange = {
  what: "Date added" | "Date moved" | "Date removed";
  before: string | null;
  after: string | null;
};

export type DatePlan = { set: DateToSet[]; changes: DateChange[] };

const label = (date: { kind: string; at: string; timeKnown: boolean }) =>
  `${date.kind} ${date.timeKnown ? date.at : date.at.slice(0, 10)}`;

const sameMoment = (a: CallDate, b: WantedDate) =>
  a.at === b.at && a.timeKnown === b.timeKnown && a.timeZone === b.timeZone;

const toSet = (
  date: CallDate | WantedDate,
  id: string,
  gone: boolean,
): DateToSet => ({
  id,
  kind: date.kind,
  at: date.at,
  timeKnown: date.timeKnown,
  timeZone: date.timeZone,
  source: date.source,
  gone,
});

export type DateRole = {
  /** This job says which dates exist: it adds, moves and removes them. */
  decides: boolean;
  /** This job read the time of day, so it replaces a date on the same day that differs. */
  refines: boolean;
  /**
   * A kind of date this job gives none of keeps its dates. A model can miss
   * the deadline in what it reads; a portal that lists no deadline has none.
   */
  silentKeeps: boolean;
};

/** Watch, for a call from the EU portal: the portal lists the days, without a time. */
export const PORTAL: DateRole = {
  decides: true,
  refines: false,
  silentKeeps: false,
};
/** The reading of a call from the EU portal: it only adds the time and the quote. */
export const READING_OF_PORTAL_CALL: DateRole = {
  decides: false,
  refines: true,
  silentKeeps: true,
};
/** The reading of any other call. */
export const READING: DateRole = {
  decides: true,
  refines: true,
  silentKeeps: true,
};

/**
 * @param held the dates of the call
 * @param wanted the dates just read
 * @param newId gives the id of a date the call doesn't hold yet
 * @param mayGo whether the source may move or remove a held date it didn't
 *   give. A reading says no while the date's words are still on their page,
 *   or while the part that holds them wasn't read (ADR 0032). Watch says yes.
 */
export function planDates(
  held: CallDate[],
  wanted: WantedDate[],
  role: DateRole,
  newId: () => string,
  mayGo: (date: CallDate) => boolean = () => true,
): DatePlan {
  const plan: DatePlan = { set: [], changes: [] };
  // A person's dates stay, and a wanted date on the same day as one of them is already there.
  const fixed = held.filter((date) => date.corrected);
  const left = held.filter((date) => !date.corrected);
  const unmatched: WantedDate[] = [];
  for (const want of wanted) {
    const onSameDay = (date: CallDate) =>
      date.kind === want.kind && dayOf(date) === dayOf(want);
    if (fixed.some(onSameDay)) continue;
    const index = left.findIndex(onSameDay);
    if (index === -1) {
      unmatched.push(want);
      continue;
    }
    const [date] = left.splice(index, 1);
    const next = role.refines && !sameMoment(date, want) ? want : date;
    if (next === date && !date.gone) continue;
    if (date.gone && !role.decides) continue;
    plan.set.push(toSet(next, date.id, false));
    if (date.gone) {
      plan.changes.push({
        what: "Date added",
        before: null,
        after: label(next),
      });
    }
  }
  if (!role.decides) return plan;

  // What is left on both sides, in order: a date that moved, then dates that came or went.
  const byTime = <T extends { at: string }>(dates: T[]) =>
    dates.toSorted((a, b) => a.at.localeCompare(b.at));
  for (const kind of ["OPENS", "CUT_OFF", "RESULT"] as const) {
    // A reading that gives no date of a kind says nothing about it: a model
    // that missed the deadline mustn't take it away. A date goes only when
    // the reading gives others of its kind instead. The portal's list is
    // whole, so a kind it no longer lists has gone.
    if (role.silentKeeps && !wanted.some((want) => want.kind === kind)) {
      continue;
    }
    const old = byTime(
      left.filter((date) => date.kind === kind && !date.gone && mayGo(date)),
    );
    const fresh = byTime(unmatched.filter((want) => want.kind === kind));
    for (let index = 0; index < Math.max(old.length, fresh.length); index++) {
      const date = old.at(index);
      const want = fresh.at(index);
      if (date !== undefined && want !== undefined) {
        plan.set.push(toSet(want, date.id, false));
        plan.changes.push({
          what: "Date moved",
          before: label(date),
          after: label(want),
        });
      } else if (want !== undefined) {
        plan.set.push(toSet(want, newId(), false));
        plan.changes.push({
          what: "Date added",
          before: null,
          after: label(want),
        });
      } else if (date !== undefined) {
        plan.set.push(toSet(date, date.id, true));
        plan.changes.push({
          what: "Date removed",
          before: label(date),
          after: null,
        });
      }
    }
  }
  return plan;
}
