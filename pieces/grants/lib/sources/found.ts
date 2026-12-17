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
};

export type Problem = NonNullable<SourceState["problem"]>;

export type Reading =
  | { ok: true; calls: FoundCall[]; fingerprint?: string }
  /** The page is the one we last read, so nothing changed and no model was asked. */
  | { ok: true; unchanged: true; fingerprint: string }
  | { ok: false; problem: Problem; why: string }
  /** The model wasn't asked, so the source was not checked. */
  | { ok: false; stopped: string; why: string };

/** What an HTTP status means for a source, or null when it is fine. */
export function problemOf(status: number): Problem | null {
  if (status >= 200 && status < 300) return null;
  return status === 401 || status === 403 || status === 429
    ? "REFUSED"
    : "UNREACHABLE";
}
