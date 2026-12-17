/**
 * Small helpers for the words and numbers of the Application screen:
 * filling a sentence from the strings file, reading an amount a person
 * typed, and turning a day and a time in a time zone into a moment.
 */
import { inZone } from "../../kit/rules/zones.js";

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

/**
 * The amount a person typed, or null when it isn't one. Reads `12500`,
 * `12 500,50`, `12.500,50` and `12,500.50`. A lone comma or point followed
 * by exactly three digits groups thousands, as in `12,500`.
 */
export function parseAmount(typed: string): number | null {
  const compact = typed.replace(/[\s  ']/g, "");
  if (!/^\d[\d.,]*$/.test(compact)) return null;
  const lastPoint = compact.lastIndexOf(".");
  const lastComma = compact.lastIndexOf(",");
  const last = Math.max(lastPoint, lastComma);
  if (last === -1) return Number(compact);
  const separators = compact.replace(/\d/g, "");
  const decimals = compact.length - last - 1;
  const mixed = lastPoint !== -1 && lastComma !== -1;
  const groupsOnly = !mixed && (separators.length > 1 || decimals === 3);
  if (groupsOnly) return Number(compact.replace(/[.,]/g, ""));
  if (decimals === 0 || decimals > 2) return null;
  const whole = compact.slice(0, last).replace(/[.,]/g, "");
  return Number(`${whole}.${compact.slice(last + 1)}`);
}

/**
 * An amount as the screen writes it: cents only when it has them. A
 * currency code the runtime doesn't know is written as the call gave it.
 */
export function formatAmount(amount: number, currency?: string | null): string {
  const code = (currency ?? "").trim().toUpperCase() || "EUR";
  const cents = Math.round(amount * 100) % 100 !== 0;
  const digits = {
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: 2,
  };
  try {
    return new Intl.NumberFormat("en-IE", {
      style: "currency",
      currency: code,
      ...digits,
    }).format(amount);
  } catch {
    return `${new Intl.NumberFormat("en-IE", digits).format(amount)} ${code}`;
  }
}

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * The moment a day and a time of day mean in a time zone, as an ISO
 * date-time. Null when the day, the time or the zone can't be read.
 */
export function momentInZone(
  day: string,
  time: string,
  zone: string,
): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !TIME.test(time)) return null;
  const wanted = Date.parse(`${day}T${time}:00Z`);
  if (Number.isNaN(wanted)) return null;
  try {
    // Start as if the zone were UTC, then correct by the zone's offset. Twice, for a day the offset changes.
    let instant = wanted;
    for (let pass = 0; pass < 2; pass += 1) {
      const seen = inZone(instant, zone);
      instant -= Date.parse(`${seen.day}T${seen.time}:00Z`) - wanted;
    }
    return new Date(instant).toISOString();
  } catch {
    return null;
  }
}

/** A short name safe for a file path: letters, digits, points and hyphens. */
export function slug(text: string, maxLength = 40): string {
  const plain = text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "");
  return plain.slice(0, maxLength).replace(/[-.]+$/, "");
}

/** A file name safe inside a zip: no folders, no control characters. */
export function safeFileName(name: string, fallback: string): string {
  const base = name.replace(/\\/g, "/").split("/").at(-1) ?? "";
  const clean = base.replace(/[\p{Cc}<>:"|?*]/gu, "").trim();
  return clean === "" || clean === "." || clean === ".." ? fallback : clean;
}
