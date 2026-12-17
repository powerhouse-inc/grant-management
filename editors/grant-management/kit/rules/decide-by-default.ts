/**
 * The day a go or no-go is due when nobody chose one: three weeks before the
 * deadline. With less time left it is two days from today, and never after
 * the deadline's own day. With no deadline there is none, and the screen asks.
 */
import { OUR_ZONE } from "./deadline.js";
import { asDay } from "./types.js";
import type { RuleCutOff } from "./types.js";
import { addDays, daysBetween, inZone } from "./zones.js";

export function decideByDefault(
  cutOff: RuleCutOff | null | undefined,
  context: { now: string; ourZone?: string },
): string | null {
  if (cutOff == null) return null;
  const ourZone = context.ourZone ?? OUR_ZONE;
  const today = inZone(context.now, ourZone).day;
  const deadlineDay =
    cutOff.timeKnown === false
      ? cutOff.at.slice(0, 10)
      : inZone(cutOff.at, ourZone).day;
  const threeWeeksBefore = addDays(deadlineDay, -21);
  if (daysBetween(today, threeWeeksBefore) >= 0) return asDay(threeWeeksBefore);
  const twoDays = addDays(today, 2);
  return asDay(daysBetween(twoDays, deadlineDay) >= 0 ? twoDays : deadlineDay);
}
