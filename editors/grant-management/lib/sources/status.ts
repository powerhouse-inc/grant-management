/**
 * How a watched source stands, for the Settings screen. A failing source
 * shows as failed, with the last time it worked. A clean check that found
 * nothing is not a failure, but it is not good news either: it shows as
 * "found nothing", because an empty list usually means the page changed,
 * not that the funder has no calls.
 */
import { WATCH_LATE_HOURS } from "../../kit/now/needs-person.js";
import type { SourceGives, SourceReader } from "./presets.js";

export type SourceRow = {
  id: string;
  title: string | null;
  url: string | null;
  reader: string | null;
  gives: string;
  active: boolean;
  lastCheckAt: string | null;
  lastGoodAt: string | null;
  lastGoodCount: number | null;
  problem: string | null;
  failed?: boolean;
};

export const SOURCE_PROBLEMS = [
  "UNREACHABLE",
  "REFUSED",
  "EMPTY",
  "FAR_FEWER",
  "UNREADABLE",
] as const;
export type KnownSourceProblem = (typeof SOURCE_PROBLEMS)[number];

export type SourceStatus =
  | { kind: "OFF" }
  /** Nothing reads it: a person adds its calls. */
  | { kind: "BY_HAND" }
  | { kind: "NOT_CHECKED" }
  | {
      kind: "FAILED";
      /** Null for a problem this screen has no words for. */
      problem: KnownSourceProblem | null;
      /** Null when it never worked, or when the last good time isn't known. */
      lastGoodAt: string | null;
      lastGoodCount: number | null;
      /** True when no check of it ever went well. */
      neverWorked: boolean;
    }
  /** Its last check went well but found nothing. */
  | { kind: "FOUND_NOTHING"; lastCheckAt: string }
  /** Its last check went well, but that was more than a day ago. */
  | { kind: "LATE"; lastCheckAt: string; count: number | null }
  | { kind: "WORKING"; lastCheckAt: string; count: number | null };

function knownProblem(problem: string): KnownSourceProblem | null {
  return (SOURCE_PROBLEMS as readonly string[]).includes(problem)
    ? (problem as KnownSourceProblem)
    : null;
}

export function sourceStatus(row: SourceRow, nowMs: number): SourceStatus {
  if (!row.active) return { kind: "OFF" };
  if (row.problem != null) {
    return {
      kind: "FAILED",
      problem: knownProblem(row.problem),
      lastGoodAt: row.lastGoodAt,
      lastGoodCount: row.lastGoodCount,
      neverWorked: row.lastGoodAt == null,
    };
  }
  if (row.reader == null) return { kind: "BY_HAND" };
  if (row.lastCheckAt == null) return { kind: "NOT_CHECKED" };
  // A clean check that found nothing is not good news, but it did not fail.
  if (row.lastGoodCount === 0) {
    return { kind: "FOUND_NOTHING", lastCheckAt: row.lastCheckAt };
  }
  const late =
    nowMs - Date.parse(row.lastCheckAt) > WATCH_LATE_HOURS * 3_600_000;
  return {
    kind: late ? "LATE" : "WORKING",
    lastCheckAt: row.lastCheckAt,
    count: row.lastGoodCount,
  };
}

/** Failed sources first, then by title, so a failure is never below the fold. */
export function sortSources<Row extends SourceRow>(
  rows: readonly Row[],
  nowMs: number,
): Row[] {
  const rank = (row: Row) => {
    const kind = sourceStatus(row, nowMs).kind;
    if (kind === "FAILED") return 0;
    if (kind === "LATE" || kind === "FOUND_NOTHING") return 1;
    return kind === "OFF" ? 3 : 2;
  };
  return [...rows].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.title ?? "").localeCompare(b.title ?? "", undefined, {
        sensitivity: "base",
      }) ||
      a.id.localeCompare(b.id),
  );
}

/** What a person just wrote to a source, shown until the index has caught up. */
export type SourceEdit = {
  id: string;
  title?: string;
  url?: string | null;
  reader?: SourceReader | null;
  gives?: SourceGives;
  active?: boolean;
};

const EDITED = ["title", "url", "reader", "gives", "active"] as const;

/**
 * The list with a person's own writes laid over it. The index answers a
 * moment after a write, and without this the screen would show the old
 * value, or miss a source just added.
 */
export function withEdits(
  rows: readonly SourceRow[],
  edits: readonly SourceEdit[],
): SourceRow[] {
  const merged = rows.map((row) => {
    const mine = edits.filter((edit) => edit.id === row.id);
    return mine.reduce<SourceRow>((next, edit) => ({ ...next, ...edit }), row);
  });
  const known = new Set(rows.map((row) => row.id));
  const added = new Map<string, SourceRow>();
  for (const edit of edits) {
    if (known.has(edit.id)) continue;
    const before = added.get(edit.id) ?? {
      id: edit.id,
      title: null,
      url: null,
      reader: null,
      gives: "CALLS",
      active: true,
      lastCheckAt: null,
      lastGoodAt: null,
      lastGoodCount: null,
      problem: null,
    };
    added.set(edit.id, { ...before, ...edit });
  }
  return [...merged, ...added.values()];
}

/** The edits the list doesn't show yet. The rest can be forgotten. */
export function editsNotShown(
  rows: readonly SourceRow[],
  edits: readonly SourceEdit[],
): SourceEdit[] {
  const shown = withEdits(rows, []);
  const wanted = withEdits(rows, edits);
  return edits.filter((edit) => {
    const now = shown.find((row) => row.id === edit.id);
    const then = wanted.find((row) => row.id === edit.id);
    if (now === undefined || then === undefined) return true;
    return EDITED.some((field) => now[field] !== then[field]);
  });
}
