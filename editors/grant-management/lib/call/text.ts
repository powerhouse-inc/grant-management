/**
 * Small helpers for the words the Call screen shows: filling a sentence
 * from the strings file, and writing a day, a moment or an amount.
 */
import { OUR_ZONE } from "../../kit/rules/deadline.js";
import { inZone } from "../../kit/rules/zones.js";
import { formatDay } from "../dates.js";

/**
 * Puts values into a sentence from the strings file. `{name}` is replaced
 * by `values.name`, so a translation can move the value inside the sentence.
 */
export function fill(
  template: string,
  values: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole,
  );
}

/** The day a moment falls on where we are, such as `1 Nov 2026`. */
export function ourDay(
  at: string | null | undefined,
  zone: string = OUR_ZONE,
): string {
  if (!at || Number.isNaN(Date.parse(at))) return "";
  return formatDay(inZone(at, zone).day);
}

/** A moment where we are, such as `1 Nov 2026, 14:05`. */
export function ourMoment(
  at: string | null | undefined,
  zone: string = OUR_ZONE,
): string {
  if (!at || Number.isNaN(Date.parse(at))) return "";
  const local = inZone(at, zone);
  return `${formatDay(local.day)}, ${local.time}`;
}

/** A stored day, which is midnight UTC, as a day. Never moved to a time zone. */
export function storedDay(day: string | null | undefined): string {
  return formatDay(day);
}

/** An amount with its currency. Euros when the call names none. */
export function money(
  amount: number,
  currency: string | null | undefined,
): string {
  const code = (currency ?? "EUR").trim().toUpperCase() || "EUR";
  try {
    return new Intl.NumberFormat("en-IE", {
      style: "currency",
      currency: code,
      maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    }).format(amount);
  } catch {
    // A currency code the runtime doesn't know is shown as the call wrote it.
    return `${new Intl.NumberFormat("en-IE", { maximumFractionDigits: 2 }).format(amount)} ${code}`;
  }
}
