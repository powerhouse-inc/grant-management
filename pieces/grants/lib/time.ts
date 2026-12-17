/**
 * Days and times of day in a named time zone, for the dates a job reads.
 * A day without a time is stored as midnight UTC of that day.
 */
import { inZone } from "../../../editors/grant-management/kit/rules/zones.js";

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const isDay = (value: string) => DAY.test(value);
export const isTime = (value: string) => TIME.test(value);

/** Midnight UTC of a day, which is how a day without a time is stored. */
export function midnightUtc(day: string): string {
  return `${day.slice(0, 10)}T00:00:00.000Z`;
}

/** Whether the runtime knows the time zone. */
export function isZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/** The instant at which a zone's clocks show this day and time. */
export function instantIn(day: string, time: string, zone: string): string {
  const wanted = Date.parse(`${day}T${time}:00Z`);
  let instant = wanted;
  // Correct by the zone's offset, twice in case the first step crossed a change of offset.
  for (let pass = 0; pass < 2; pass += 1) {
    const seen = inZone(instant, zone);
    instant -= Date.parse(`${seen.day}T${seen.time}:00Z`) - wanted;
  }
  return new Date(instant).toISOString();
}

/** The day a stored date falls on where the funder is. */
export function dayOf(date: {
  at: string;
  timeKnown: boolean;
  timeZone: string;
}): string {
  return date.timeKnown && isZone(date.timeZone)
    ? inZone(date.at, date.timeZone).day
    : date.at.slice(0, 10);
}
