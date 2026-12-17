/**
 * The order and the choice of calls in a list: open calls by deadline, the
 * ones ruled out, or the ones that are over. Pure, so the subgraph and a
 * test give the same list.
 *
 * - OPEN: calls a company of the drive can still apply to.
 * - RULED_OUT: every call ruled out for a company, over or not, so the
 *   reason stays findable after the deadline.
 * - CLOSED: calls closed, cancelled or past their last deadline, the most
 *   recent first.
 */
import { pickCutOff } from "./call-row.js";
import type { IndexCutOff } from "./call-row.js";

export type CallsShow = "OPEN" | "RULED_OUT" | "CLOSED";

/** A call that is closed, cancelled, or past its last deadline without being open all year. */
export function isOver(
  call: Pick<ListableCall, "status" | "rolling">,
  lastPassed: boolean,
): boolean {
  if (call.status !== "OPEN" && call.status !== "UPCOMING") return true;
  return lastPassed && !call.rolling;
}

export const DEFAULT_LIMIT = 50;
export const MAX_LIMIT = 200;

export type ListableCall = {
  id: string;
  title: string | null;
  funder?: string | null;
  programme?: string | null;
  summary?: string | null;
  status: string;
  rolling: boolean;
  cutOffs: IndexCutOff[];
};

export type ListedCall<Call> = {
  call: Call;
  cutOff: IndexCutOff | null;
  daysLeft: number | null;
};

/** How many calls a list returns: fifty unless asked, never more than two hundred. */
export function clampLimit(limit: number | null | undefined): number {
  if (limit == null || !Number.isFinite(limit)) return DEFAULT_LIMIT;
  return Math.min(MAX_LIMIT, Math.max(1, Math.floor(limit)));
}

/** True when every word of the search is in the call's title, funder, programme or summary. */
export function matchesText(
  call: ListableCall,
  text: string | null | undefined,
): boolean {
  const words = (text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const all = [call.title, call.funder, call.programme, call.summary]
    .map((each) => each ?? "")
    .join(" ")
    .toLowerCase();
  return words.every((word) => all.includes(word));
}

export function listCalls<Call extends ListableCall>(
  calls: Call[],
  options: {
    now: string;
    ourZone?: string;
    show?: CallsShow | null;
    text?: string | null;
    limit?: number | null;
    /** For each call, the companies of the drive it is ruled out for. */
    ruledOutFor: Map<string, Set<string>>;
    /** How many companies the drive has. */
    companies: number;
  },
): ListedCall<Call>[] {
  const show = options.show ?? "OPEN";
  const listed: (ListedCall<Call> & { rank: number })[] = [];

  for (const call of calls) {
    if (!matchesText(call, options.text)) continue;
    const picked = pickCutOff(call.cutOffs, options);
    // A call whose every deadline has passed is over, unless it is open all year.
    const over = isOver(call, picked?.passed === true);
    if (show === "OPEN" && over) continue;
    if (show === "CLOSED" && !over) continue;

    const ruledOut = options.ruledOutFor.get(call.id)?.size ?? 0;
    if (show === "RULED_OUT" && ruledOut === 0) continue;
    // A call stays in the open list while one company of the drive can still apply.
    if (show === "OPEN" && ruledOut > 0 && ruledOut >= options.companies)
      continue;

    const coming = picked !== null && !picked.passed;
    // Outside the open list a passed deadline still shows when the call closed.
    const passed = picked !== null && picked.passed && !call.rolling;
    listed.push({
      call,
      cutOff: coming || passed ? picked.cutOff : null,
      daysLeft: coming || passed ? picked.daysLeft : null,
      // Coming deadlines first, then calls open all year, then passed
      // deadlines, then calls without a date.
      rank: coming ? 0 : call.rolling ? 1 : passed ? 2 : 3,
    });
  }

  return listed
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        // A passed deadline: the most recent first.
        (a.rank === 2
          ? (b.cutOff?.at ?? "").localeCompare(a.cutOff?.at ?? "")
          : (a.cutOff?.at ?? "").localeCompare(b.cutOff?.at ?? "")) ||
        (a.call.title ?? "").localeCompare(b.call.title ?? "") ||
        a.call.id.localeCompare(b.call.id),
    )
    .slice(0, clampLimit(options.limit))
    .map(({ call, cutOff, daysLeft }) => ({ call, cutOff, daysLeft }));
}
