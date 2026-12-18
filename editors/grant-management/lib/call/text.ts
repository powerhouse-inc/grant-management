/**
 * Small helpers for the words the Call screen shows: filling a sentence
 * from the strings file, and writing a day, a moment or an amount.
 */
import { OUR_ZONE } from "../../kit/rules/deadline.js";
import { inZone } from "../../kit/rules/zones.js";
import { strings } from "../../ui/strings.js";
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

/** An amount as a plain number, for a card that says once that no currency is named. */
export function plainAmount(amount: number): string {
  const whole = Number.isInteger(amount);
  return new Intl.NumberFormat("en-IE", {
    maximumFractionDigits: whole ? 0 : 2,
    minimumFractionDigits: whole ? 0 : 2,
  }).format(amount);
}

/**
 * An amount with its currency. When the call names none, the number is
 * shown with "currency not given", never taken for euros.
 */
export function money(
  amount: number,
  currency: string | null | undefined,
): string {
  const digits = { maximumFractionDigits: Number.isInteger(amount) ? 0 : 2 };
  const code = (currency ?? "").trim().toUpperCase();
  const plain = new Intl.NumberFormat("en-IE", {
    ...digits,
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
  if (code === "") return fill(strings.call.noCurrency, { amount: plain });
  try {
    return new Intl.NumberFormat("en-IE", {
      style: "currency",
      currency: code,
      ...digits,
    }).format(amount);
  } catch {
    // A currency code the runtime doesn't know is shown as the call wrote it.
    return `${new Intl.NumberFormat("en-IE", digits).format(amount)} ${code}`;
  }
}

/** A number as a person reads it, grouped, with no currency: for amounts whose currency nobody gave. */
export function plainNumber(amount: number): string {
  return new Intl.NumberFormat("en-IE", {
    maximumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  }).format(amount);
}
