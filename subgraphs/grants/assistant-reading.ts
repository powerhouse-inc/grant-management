/**
 * How a call's reading stands, in sentences: for what a bot reads of a call,
 * and for what is said once a change that had it read comes to its end.
 */
import { formatDay } from "../../editors/grant-management/lib/dates.js";
import { dateFormOf } from "../../editors/grant-management/lib/call/corrections.js";
import { requestState } from "../../editors/grant-management/lib/call/requests.js";
import type { CallState } from "../../editors/grant-management/lib/call/types.js";
import { readingFailedText } from "../../editors/grant-management/lib/now/wording.js";

/** WAITING: ask again later. WELL and STUCK are ends; a STUCK one says what helps. */
export interface Reached {
  state: "WAITING" | "WELL" | "STUCK";
  text: string;
}

const count = (
  items: readonly { gone: boolean }[],
  one: string,
  many: string,
) => {
  const there = items.filter(({ gone }) => !gone).length;
  return there === 0 ? [] : [`${there} ${there === 1 ? one : many}`];
};

/** Until when it is open, and what the reading found. */
function found(call: CallState, now: number): string {
  const ends = call.dates
    .filter(({ kind, gone }) => kind === "CUT_OFF" && !gone)
    .toSorted((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const next = ends.find(({ at }) => Date.parse(at) >= now) ?? ends.at(-1);
  const day = next && formatDay(dateFormOf(next, "").day);
  const isOver = next !== undefined && Date.parse(next.at) < now;
  const until = day
    ? `${isOver ? "closed since" : call.status === "OPEN" ? "open until" : "deadline"} ${day}`
    : call.rolling
      ? "open all year"
      : "no deadline found";
  return [
    until,
    ...count(call.conditions, "condition", "conditions"),
    ...count(call.requirements, "required item", "required items"),
    ...count(call.criteria, "criterion", "criteria"),
  ].join(", ");
}

/** What people look for first, and the call doesn't say. */
function missing(call: CallState): string {
  const none = [
    ...(call.title ? [] : ["title"]),
    ...(call.funder ? [] : ["funder"]),
    ...(call.amountMin == null && call.amountMax == null ? ["amounts"] : []),
  ];
  return none.length > 0 ? ` Not found: ${none.join(", ")}.` : "";
}

export function howReadingIs(call: CallState, now: number): Reached {
  const { files, reading, readingProblem, readAskedAt } = call;
  const asked = requestState(readAskedAt, new Date(now).toISOString());
  // Such as one that a restart of the server cut off.
  if (asked === "NOT_FINISHED")
    return {
      state: "STUCK",
      text: "The reading didn't finish. It can be asked for again.",
    };
  if (asked === "SLOW")
    return {
      state: "WAITING",
      text: "The reading takes longer than usual. If nothing comes, it can be asked for again.",
    };
  if (asked === "RUNNING") {
    const isFetched = files.every(
      ({ problem, copiedAt }) => problem != null || copiedAt != null,
    );
    // The job that reads ends it soon; until then nobody should wait for AI.
    const [failed] = files.flatMap(({ problem }) => problem ?? []);
    if (isFetched && failed && files.every(({ copy }) => copy == null))
      return {
        state: "WAITING",
        text: `The call's page couldn't be opened. ${failed} Paste its text here, or give another link.`,
      };
    return {
      state: "WAITING",
      text: isFetched
        ? "AI is reading the call."
        : "The app is opening the call's page. AI reads it after that.",
    };
  }
  if (readingProblem != null || reading === "FAILED") {
    // Such as an address that answered with an error.
    const why =
      readingProblem === "NOTHING_TO_READ"
        ? files.flatMap(({ problem }) => problem ?? []).slice(0, 1)
        : [];
    return {
      state: "STUCK",
      text: [
        reading === "READ" ? "Couldn't be read again." : "Couldn't be read.",
        readingFailedText(readingProblem),
        ...why,
        ...(reading === "READ" ? ["What was read before still holds."] : []),
      ].join(" "),
    };
  }
  if (reading === "READ")
    return {
      state: "WELL",
      text: `Read: ${found(call, now)}.${missing(call)} A person still confirms the reading in the app.`,
    };
  return {
    state: "STUCK",
    text:
      files.length === 0
        ? "Not read: the call has no page or text yet."
        : "Not read: nobody asked for it, or the AI service or its monthly limit stopped it. A new reading can be asked for later.",
  };
}
