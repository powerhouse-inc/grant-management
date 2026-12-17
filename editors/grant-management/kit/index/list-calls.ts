/**
 * The order and the choice of calls in a list: open calls by deadline, or
 * the ones ruled out. Pure, so the subgraph and a test give the same list.
 */
import { pickCutOff } from "./call-row.js";
import type { IndexCutOff } from "./call-row.js";

export type CallsShow = "OPEN" | "RULED_OUT";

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
    if (call.status !== "OPEN" && call.status !== "UPCOMING") continue;
    if (!matchesText(call, options.text)) continue;
    const picked = pickCutOff(call.cutOffs, options);
    // A call whose every deadline has passed is over, unless it is open all year.
    if (picked?.passed === true && !call.rolling) continue;

    const ruledOut = options.ruledOutFor.get(call.id)?.size ?? 0;
    if (show === "RULED_OUT" && ruledOut === 0) continue;
    // A call stays in the open list while one company of the drive can still apply.
    if (show === "OPEN" && ruledOut > 0 && ruledOut >= options.companies)
      continue;

    const dated = picked !== null && !picked.passed;
    listed.push({
      call,
      cutOff: dated ? picked.cutOff : null,
      daysLeft: dated ? picked.daysLeft : null,
      // Dated calls first, then those open all year, then those without a date.
      rank: dated ? 0 : call.rolling ? 1 : 2,
    });
  }

  return listed
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (a.cutOff?.at ?? "").localeCompare(b.cutOff?.at ?? "") ||
        (a.call.title ?? "").localeCompare(b.call.title ?? "") ||
        a.call.id.localeCompare(b.call.id),
    )
    .slice(0, clampLimit(options.limit))
    .map(({ call, cutOff, daysLeft }) => ({ call, cutOff, daysLeft }));
}
