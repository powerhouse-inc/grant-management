/**
 * The last scan, as Now shows it under the list: when the watched sources
 * were last checked, how many calls they listed and how many were new
 * (feedback 02: Now shows the last scan). Read from the drive's records:
 * each source keeps its last check, and a call was new when its record
 * was made in the day up to that check.
 */
import { strings } from "../../ui/strings.js";
import type { Blocking } from "../call/requests.js";
import { fill } from "../call/text.js";
import { formatDayTime } from "../dates.js";
import type { GrantsNowItem } from "../grants-types.js";

export type ScanSource = {
  id: string;
  active: boolean;
  reader?: unknown;
  gives: string;
  lastCheckAt?: string | null;
  lastGoodCount?: number | null;
  problem?: unknown;
};

export type ScanCall = { sourceId?: string | null; createdAt: string };

export type LastScan = {
  at: string;
  /** The sources the morning reads. */
  sources: number;
  /** The calls the sources that worked listed. */
  listed: number;
  /** The calls first recorded in the day up to the scan. */
  found: number;
};

const DAY_MS = 86_400_000;

export function lastScan(
  sources: readonly ScanSource[],
  calls: readonly ScanCall[],
): LastScan | null {
  // The morning reads the sources that give calls and have a reader.
  const watched = sources.filter(
    (source) =>
      source.active && source.reader != null && source.gives === "CALLS",
  );
  const at = watched
    .map((source) => source.lastCheckAt ?? "")
    .reduce((latest, each) => (each > latest ? each : latest), "");
  if (at === "") return null;
  const ids = new Set(watched.map((source) => source.id));
  const end = Date.parse(at);
  return {
    at,
    sources: watched.length,
    listed: watched.reduce(
      (sum, source) =>
        source.problem == null ? sum + (source.lastGoodCount ?? 0) : sum,
      0,
    ),
    found: calls.filter((call) => {
      if (!ids.has(call.sourceId ?? "")) return false;
      const made = Date.parse(call.createdAt);
      return made <= end && made > end - DAY_MS;
    }).length,
  };
}

/**
 * Whether Now may say that nothing fits: suggestions are on, a scan ran,
 * none waits for a decision, and nothing known stops the jobs. With a
 * stopped job, an empty list says nothing about the calls.
 */
export function nothingFits(input: {
  suggesting: boolean;
  scan: LastScan | null;
  items: readonly GrantsNowItem[];
  blocking: Blocking;
  stopped: number;
}): boolean {
  const { blocking } = input;
  return (
    input.suggesting &&
    input.scan !== null &&
    input.stopped === 0 &&
    blocking.runtime !== "OFF" &&
    blocking.items.length === 0 &&
    blocking.problems.length === 0 &&
    !input.items.some(
      (item) =>
        item.kind === "SUGGESTION" ||
        // A suggestion whose decision is late is still one.
        (item.kind === "DECISION_OVERDUE" && item.text !== null),
    )
  );
}

/** The last scan, in a sentence. */
export function scanText(scan: LastScan): string {
  const calls = (count: number) =>
    count === 1
      ? strings.now.callCount.one
      : fill(strings.now.callCount.many, { count: String(count) });
  return fill(scan.sources === 1 ? strings.now.scanOne : strings.now.scanMany, {
    when: formatDayTime(scan.at),
    sources: String(scan.sources),
    listed: calls(scan.listed),
    found: String(scan.found),
  });
}
