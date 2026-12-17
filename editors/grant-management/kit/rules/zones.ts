/**
 * Calendar days and clock times in a named time zone, from the runtime's own
 * zone data. No library, and no local time of the machine it runs on.
 */

type Parts = { day: string; time: string };

const formats = new Map<string, Intl.DateTimeFormat>();

function format(zone: string): Intl.DateTimeFormat {
  let found = formats.get(zone);
  if (found === undefined) {
    found = new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
    formats.set(zone, found);
  }
  return found;
}

/** The day (YYYY-MM-DD) and time (HH:MM) an instant has in a zone. */
export function inZone(instant: string | number, zone: string): Parts {
  const parts: Record<string, string> = {};
  for (const part of format(zone).formatToParts(new Date(instant)))
    parts[part.type] = part.value;
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** Whole days from one day to another. Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to.slice(0, 10)}T00:00:00Z`) -
      Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) /
      86_400_000,
  );
}

/** A day moved by a number of days. */
export function addDays(day: string, days: number): string {
  return new Date(
    Date.parse(`${day.slice(0, 10)}T00:00:00Z`) + days * 86_400_000,
  )
    .toISOString()
    .slice(0, 10);
}

/** A day moved by a number of months, staying in the month it lands in: 29 February plus twelve months is 28 February. */
export function addMonths(day: string, months: number): string {
  const [year, month, date] = day.slice(0, 10).split("-").map(Number);
  const first = new Date(Date.UTC(year, month - 1 + months, 1));
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(date, last));
  return first.toISOString().slice(0, 10);
}

/** The instant a day ends in a zone: the first moment of the next day there. */
export function endOfDay(day: string, zone: string): number {
  const next = addDays(day, 1);
  // Start from midnight UTC of the next day and correct by the zone's offset, twice for a change of offset.
  let instant = Date.parse(`${next}T00:00:00Z`);
  for (let pass = 0; pass < 2; pass += 1) {
    const seen = inZone(instant, zone);
    const shown = Date.parse(`${seen.day}T${seen.time}:00Z`);
    instant -= shown - Date.parse(`${next}T00:00:00Z`);
  }
  return instant;
}
