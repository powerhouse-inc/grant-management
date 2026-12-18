/**
 * What a reader brings back from a source: the calls it lists, or why it
 * couldn't list them. Every reader gives the same shape, so Watch treats
 * all sources alike.
 */
import type { CallState, SourceState } from "../documents.js";

export type FoundCall = {
  /** The source's own id of the call. Tells a new call from one we hold. */
  externalId: string;
  title: string;
  url: string | null;
  funder: string | null;
  programme: string | null;
  summary: string | null;
  status: CallState["status"];
  /**
   * The call's dates, when the source lists them. Null when it doesn't, so
   * the reading of the call sets them.
   */
  dates: { kind: "OPENS" | "CUT_OFF"; day: string; timeZone: string }[] | null;
  /**
   * How an earlier reader listed this call, when it gave it another id: that
   * id, and the link and summary it wrote with it. Watch moves a call it
   * holds under that id to this one instead of making a second (ADR 0042).
   */
  formerly?: { externalId: string; url: string | null; summary: string | null };
};

export type Problem = NonNullable<SourceState["problem"]>;

export type Reading =
  | {
      ok: true;
      calls: FoundCall[];
      fingerprint?: string;
      /**
       * The ids of the calls the source still shows, listed or not, such as
       * every link on a page. A call held from it is never closed while it
       * is shown here.
       */
      shown?: string[];
      /** Why the list is known to stop short, such as a portal that ends before its total. Nothing is closed then. */
      incomplete?: string;
    }
  /** The page is the one we last read, so nothing changed and no model was asked. */
  | { ok: true; unchanged: true; fingerprint: string }
  | { ok: false; problem: Problem; why: string }
  /** The model wasn't asked, so the source was not checked. */
  | { ok: false; stopped: string; why: string };

/**
 * A link a call can keep: an absolute http or https address, in the form
 * the model's URL check takes. Null for anything else, such as a path
 * without its site, so one odd link never stops a call from being written.
 */
export function webLink(value: string | null | undefined): string | null {
  if (value == null) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** Whether a day of the form YYYY-MM-DD is on the calendar: no 30 February. */
export function isCalendarDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const at = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day;
}

/** What an HTTP status means for a source, or null when it is fine. */
export function problemOf(status: number): Problem | null {
  if (status >= 200 && status < 300) return null;
  return status === 401 || status === 403 || status === 429
    ? "REFUSED"
    : "UNREACHABLE";
}
