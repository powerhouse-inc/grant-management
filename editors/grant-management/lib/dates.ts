/**
 * Date and day helpers. Per ADR 0012, a day is stored as midnight UTC
 * (`YYYY-MM-DDT00:00:00.000Z`) and read by taking its first ten characters,
 * never converting to local time.
 */
import { REQUEST_LATE_MINUTES } from "../kit/now/needs-person.js";
import { OUR_ZONE } from "../kit/rules/deadline.js";
import { inZone } from "../kit/rules/zones.js";

const DAY_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

/** True when `value` is a valid calendar day as `YYYY-MM-DD`. */
export function isDayString(value: string): boolean {
  const match = DAY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/** Converts a `YYYY-MM-DD` day (or an ISO timestamp) to midnight UTC. */
export function toMidnightUtc(day: string): string {
  const part = day.trim().slice(0, 10);
  if (!isDayString(part)) {
    throw new Error(`Invalid day: ${day}`);
  }
  return `${part}T00:00:00.000Z`;
}

/** Extracts the `YYYY-MM-DD` day prefix without converting to local time. */
export function dayPart(isoOrDay: string | null | undefined): string {
  if (!isoOrDay) return "";
  const part = isoOrDay.trim().slice(0, 10);
  return isDayString(part) ? part : "";
}

/** Today's UTC day as `YYYY-MM-DD`. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** The current UTC month as `YYYY-MM`. */
export function currentMonthUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

/** Whole UTC calendar days from `fromDay` to `toDay` (negative when `toDay` is earlier). */
export function diffDaysUtc(fromDay: string, toDay: string): number | null {
  const a = dayPart(fromDay);
  const b = dayPart(toDay);
  if (!a || !b) return null;
  const fromMs = Date.UTC(
    Number(a.slice(0, 4)),
    Number(a.slice(5, 7)) - 1,
    Number(a.slice(8, 10)),
  );
  const toMs = Date.UTC(
    Number(b.slice(0, 4)),
    Number(b.slice(5, 7)) - 1,
    Number(b.slice(8, 10)),
  );
  return Math.round((toMs - fromMs) / 86_400_000);
}

/** Formats a stored day or ISO timestamp as a readable UTC day, e.g. `1 Nov 2026`. */
export function formatDay(isoOrDay: string | null | undefined): string {
  const part = dayPart(isoOrDay);
  if (!part) return "";
  const year = Number(part.slice(0, 4));
  const monthIndex = Number(part.slice(5, 7)) - 1;
  const day = Number(part.slice(8, 10));
  const month = MONTH_NAMES[monthIndex];
  return `${day} ${month} ${year}`;
}

/**
 * The day a stored time falls on, as `YYYY-MM-DD`. A stored day is midnight
 * UTC and is shown as it is. A moment is shown as the day where we are:
 * read as a UTC day, anything done after midnight here shows the day before.
 */
export function dayHere(
  value: string | null | undefined,
  zone: string = viewerZone(),
): string {
  if (!value) return "";
  const instant = Date.parse(value);
  if (Number.isNaN(instant)) return dayPart(value);
  if (instant % 86_400_000 === 0) {
    return dayPart(new Date(instant).toISOString());
  }
  return inZone(instant, zone).day;
}

/** A stored day or a moment as a readable day where we are, e.g. `1 Nov 2026`. */
export function formatDayHere(
  value: string | null | undefined,
  zone: string = viewerZone(),
): string {
  return formatDay(dayHere(value, zone));
}

/**
 * The time zone of the person looking: their browser's. A deadline's "our
 * time" is shown here (FR-9). Falls back to the team's zone when the browser
 * names no zone, or one this runtime can't convert to.
 */
export function viewerZone(): string {
  const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
  if (!zone) return OUR_ZONE;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return zone;
  } catch {
    return OUR_ZONE;
  }
}

/**
 * Today where we are, as `YYYY-MM-DD`. The Now list counts days from this
 * same day, so "expires in 3 days" reads the same on every screen.
 */
export function todayHere(now: Date = new Date(), zone = viewerZone()): string {
  return inZone(now.getTime(), zone).day;
}

/**
 * Today where we are, stored the way the `Date` scalar keeps a day: midnight
 * UTC (ADR 0012). An application that closes now closes on this day.
 */
export function todayAsDay(
  now: Date = new Date(),
  zone = viewerZone(),
): string {
  return toMidnightUtc(todayHere(now, zone));
}

/** Formats an instant as a day and a time where we are, e.g. `1 Nov 2026, 06:02`. */
export function formatDayTime(
  iso: string | null | undefined,
  zone = viewerZone(),
): string {
  if (!iso) return "";
  const instant = Date.parse(iso);
  if (Number.isNaN(instant)) return "";
  const here = inZone(instant, zone);
  return `${formatDay(here.day)}, ${here.time}`;
}

export type RequestState = "NONE" | "WAITING" | "LATE";

/**
 * How a request to a job stands: not asked, still within its hour, or older
 * than that, which the screens show as "didn't finish, try again".
 */
export function requestState(
  askedAt: string | null | undefined,
  nowMs: number,
): RequestState {
  if (!askedAt) return "NONE";
  const asked = Date.parse(askedAt);
  if (Number.isNaN(asked)) return "NONE";
  return nowMs - asked > REQUEST_LATE_MINUTES * 60_000 ? "LATE" : "WAITING";
}
