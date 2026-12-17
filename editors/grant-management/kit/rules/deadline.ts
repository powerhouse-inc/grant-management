/**
 * What a deadline means for a person: the day and time where the funder is
 * and where we are, the days left, and whether the call gave a time of day
 * or a deadline at all.
 */
import type { RuleCutOff } from "./types.js";
import { daysBetween, endOfDay, inZone } from "./zones.js";

export const OUR_ZONE = "Europe/Ljubljana";

type Shown = { day: string; time: string | null; zone: string };

export type Deadline =
  | { kind: "NONE" }
  | {
      kind: "DATED";
      /** False when the call gives a day without a time of day. The screen says "time not given". */
      timeGiven: boolean;
      funder: Shown;
      ours: Shown;
      daysLeft: number;
      passed: boolean;
    };

export function deadline(
  cutOff: RuleCutOff | null | undefined,
  context: { now: string; ourZone?: string },
): Deadline {
  if (cutOff == null) return { kind: "NONE" };
  const ourZone = context.ourZone ?? OUR_ZONE;
  const funderZone = cutOff.timeZone ?? ourZone;
  const now = Date.parse(context.now);

  if (cutOff.timeKnown === false) {
    // A day without a time is the funder's day. It stays open until that day ends where the funder is.
    const day = cutOff.at.slice(0, 10);
    return {
      kind: "DATED",
      timeGiven: false,
      funder: { day, time: null, zone: funderZone },
      ours: { day, time: null, zone: ourZone },
      daysLeft: daysBetween(inZone(now, funderZone).day, day),
      passed: now >= endOfDay(day, funderZone),
    };
  }

  const theirs = inZone(cutOff.at, funderZone);
  const here = inZone(cutOff.at, ourZone);
  return {
    kind: "DATED",
    timeGiven: true,
    funder: { ...theirs, zone: funderZone },
    ours: { ...here, zone: ourZone },
    daysLeft: daysBetween(inZone(now, ourZone).day, here.day),
    passed: now >= Date.parse(cutOff.at),
  };
}
