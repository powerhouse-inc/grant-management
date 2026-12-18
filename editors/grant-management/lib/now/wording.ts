/**
 * The words of the Now list: what each item is, in a short label and a
 * sentence, and what its button says. The subgraph gives codes and values.
 * The sentences are built here from the one strings file.
 */
import { strings } from "../../ui/strings.js";
import { formatDay, formatDayHere, formatDayTime } from "../dates.js";
import type { RequestBlock } from "../call/requests.js";
import type { GrantsNowItem } from "../grants-types.js";

export type NowWordsContext = {
  /** The name of the person with this address, from the people list. */
  personName(address: string): string | null;
  companyName(companyId: string): string | null;
};

export type NowWords = {
  /** What kind of thing it is, for the badge. */
  label: string;
  /** What it is about: the call, the file or the source. */
  title: string;
  /** What happened or what is asked, as a sentence. */
  text: string | null;
  /** What the button that opens it says. */
  action: string;
  /** True when the sentence is a model's own words, which the screen must mark. */
  byModel: boolean;
};

const fill = (text: string, values: Record<string, string>): string =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

/** "3 days left", "Due today" or "2 days overdue". Empty without a number. */
export function daysText(daysLeft: number | null): string {
  const common = strings.common;
  if (daysLeft === null) return "";
  if (daysLeft === 0) return common.dueToday;
  const days = Math.abs(daysLeft);
  if (daysLeft < 0) {
    return `${days} ${days === 1 ? common.dayOverdue : common.daysOverdue}`;
  }
  return `${days} ${days === 1 ? common.dayLeft : common.daysLeft}`;
}

/** An address as a name when the people list has it, else shortened. */
export function whoText(
  address: string | null,
  context: NowWordsContext,
): string {
  if (address === null) return strings.now.words.someone;
  return (
    context.personName(address) ?? `${address.slice(0, 6)}…${address.slice(-4)}`
  );
}

/** Why a job suggested the call, as a sentence. */
export function suggestedBecause(because: string): string {
  return fill(strings.now.words.suggestedBecause, { because });
}

/** What Watch says when it has not checked any source for 26 hours. */
export function watchText(item: GrantsNowItem): string {
  const words = strings.now.words;
  return item.at === null
    ? words.watchNever
    : fill(words.watchLate, { at: formatDayTime(item.at) });
}

/** Why a call's reading failed, in plain words, by the reading job's code. */
export function readingFailedText(what: string | null | undefined): string {
  const known: Record<string, string> = strings.call.readingProblems;
  return what != null && Object.hasOwn(known, what)
    ? known[what]
    : strings.call.readingProblemOther;
}

function requestText(item: GrantsNowItem): string {
  const words = strings.now.words;
  const known: Record<string, string> = words.notFinished;
  // A code this list doesn't know still gets a sentence.
  const what =
    item.what !== null && Object.hasOwn(known, item.what)
      ? known[item.what]
      : words.notFinishedOther;
  return item.at === null
    ? what
    : `${what} ${fill(words.askedAt, { at: formatDayTime(item.at) })}`;
}

function undoText(item: GrantsNowItem, context: NowWordsContext): string {
  const words = strings.now.words;
  return fill(item.what === "REDO" ? words.redone : words.undone, {
    who: whoText(item.by, context),
    at: formatDayTime(item.at),
  });
}

function titleOf(item: GrantsNowItem, context: NowWordsContext): string {
  const words = strings.now.words;
  if (item.title) return item.title;
  switch (item.documentType) {
    case "grant-management/evidence":
      // A personal file's title is left out of the list on purpose.
      return words.untitledFile;
    case "grant-management/company":
      return (
        (item.companyId && context.companyName(item.companyId)) ||
        words.untitledCompany
      );
    case "grant-management/settings":
      return strings.nav.settings;
    case "grant-management/source":
      return words.untitledSource;
    default:
      return item.kind === "WATCH_NOT_RUN"
        ? words.watchTitle
        : words.untitledCall;
  }
}

/**
 * Why the jobs can't run, for a reached-out problem: a refused model or
 * missing workflows. Now and the request notices on other screens say the same.
 */
export function serviceText(
  item: Pick<GrantsNowItem, "kind" | "what" | "at" | "count" | "text">,
): string {
  const words = strings.now.words;
  if (item.kind === "JOBS_OUT_OF_DATE") {
    const [pinned = "", ...names] = (item.text ?? "").split("\n");
    return fill(
      item.count === 1 ? words.jobsOutOfDateOne : words.jobsOutOfDateMany,
      {
        count: String(item.count ?? 0),
        version: item.what ?? "",
        pinned,
        names: names.filter(Boolean).join(", "),
      },
    );
  }
  if (item.kind === "JOBS_NOT_SET_UP") {
    return fill(
      item.count === 1 ? words.jobsNotSetUpOne : words.jobsNotSetUpMany,
      {
        count: String(item.count ?? 0),
        names: (item.text ?? "").split("\n").filter(Boolean).join(", "),
      },
    );
  }
  // A reason this app doesn't know yet reads as a refused key.
  const reasons: Record<string, string> = words.aiNotWorking;
  return fill(reasons[item.what ?? ""] ?? words.aiNotWorking.KEY_REFUSED, {
    at: item.at === null ? "" : formatDayTime(item.at),
  });
}

/**
 * Why a request can't be answered, in one or two sentences: the Now item's
 * own words, the workflow's trouble as the workflow panel puts it, or that
 * no workflows run on this server.
 */
export function blockText(block: RequestBlock): string {
  const flows = strings.workflows;
  if (block.kind === "RUNTIME_OFF") return flows.runtimeOff;
  if (block.kind === "JOB") {
    const { problem } = block;
    // The server's words may end without a stop, and a sentence follows them.
    const detail = problem.detail?.trim() ?? "";
    const said =
      detail !== "" && problem.kind !== "CONNECTION_MISSING"
        ? ` ${fill(flows.serverSaid, { detail: /[.!?]$/.test(detail) ? detail : `${detail}.` })}`
        : "";
    const workflows = problem.workflows.map((name) => `“${name}”`).join(", ");
    return `${fill(flows.jobProblems[problem.kind].text, { workflows, detail: problem.detail ?? "" })}${said} ${flows.adminFixes}`;
  }
  return block.item.kind === "AI_LIMIT_REACHED"
    ? strings.now.words.aiLimit
    : serviceText(block.item);
}

/** The words of one item. */
export function describeNow(
  item: GrantsNowItem,
  context: NowWordsContext,
): NowWords {
  const now = strings.now;
  const words = now.words;
  const actions = now.actions;
  const title = titleOf(item, context);
  const day = formatDay(item.dueAt);
  const plain = (
    label: string,
    text: string | null,
    action: string,
  ): NowWords => ({ label, title, text, action, byModel: false });

  switch (item.kind) {
    case "FUNDER_REQUEST":
      return plain(now.kinds.FUNDER_REQUEST, item.text, actions.answerRequest);
    case "DECISION_OVERDUE":
      // The text is why it was suggested, in code's words, when a job suggested it.
      return plain(
        now.kinds.DECISION_OVERDUE,
        item.text
          ? `${words.decisionOverdue} ${suggestedBecause(item.text)}`
          : words.decisionOverdue,
        actions.decide,
      );
    case "DEADLINE":
      return item.what === "DECIDE_BY"
        ? plain(
            now.kinds.DECIDE_BY,
            fill(words.decideBy, { day }),
            actions.decide,
          )
        : plain(now.kinds.CUT_OFF, words.cutOff, actions.openApplication);
    case "PROPOSED_RESULT":
      return plain(
        now.kinds.PROPOSED_RESULT,
        fill(words.proposedResult, {
          company: item.text ?? words.someCompany,
          at: formatDayHere(item.at),
        }),
        actions.checkResult,
      );
    case "MISSED_TO_EXPLAIN":
      return plain(now.kinds.MISSED_TO_EXPLAIN, words.missed, actions.open);
    case "EVIDENCE_EXPIRING":
      return item.what === "EXPIRED"
        ? plain(
            now.kinds.EXPIRED,
            fill(words.expired, { day }),
            actions.updateEvidence,
          )
        : plain(
            now.kinds.EXPIRING,
            fill(words.expiring, { day }),
            actions.updateEvidence,
          );
    case "REVIEW_STOPPED":
      return plain(
        now.kinds.REVIEW_STOPPED,
        item.text,
        actions.openApplication,
      );
    case "WRITE_BACK_FAILED":
      return plain(
        now.kinds.WRITE_BACK_FAILED,
        item.text,
        actions.openApplication,
      );
    case "READING_FAILED":
      return plain(
        now.kinds.READING_FAILED,
        readingFailedText(item.what),
        actions.openCall,
      );
    case "CONTRACT_DATE_NEEDED":
      return plain(
        now.kinds.CONTRACT_DATE_NEEDED,
        words.contractDate,
        actions.openApplication,
      );
    case "ERASURE_NEEDED":
      return plain(now.kinds.ERASURE_NEEDED, item.text, actions.openSettings);
    case "QUESTION": {
      const more = (item.count ?? 1) - 1;
      const text =
        more > 0
          ? `${item.text ?? ""} ${fill(more === 1 ? words.oneMoreQuestion : words.moreQuestions, { count: String(more) })}`
          : item.text;
      // A model wrote the question while drafting, so it is marked as AI's.
      return {
        label: now.kinds.QUESTION,
        title,
        text,
        action: actions.answerQuestion,
        byModel: true,
      };
    }
    case "SUGGESTION":
      // The Suggest job stores code's own words; where a model changed the
      // verdict, those words say so. So the reason carries no model badge.
      return {
        label: now.kinds.SUGGESTION,
        title,
        text: item.text,
        action: actions.openCall,
        byModel: false,
      };
    case "SOURCE_FAILED":
      return plain(
        now.kinds.SOURCE_FAILED,
        item.at === null
          ? words.sourceNeverWorked
          : fill(words.sourceLastWorked, { at: formatDayTime(item.at) }),
        actions.openSettings,
      );
    case "WATCH_NOT_RUN":
      return plain(
        now.kinds.WATCH_NOT_RUN,
        watchText(item),
        actions.openSettings,
      );
    case "AI_LIMIT_REACHED":
      return plain(
        now.kinds.AI_LIMIT_REACHED,
        words.aiLimit,
        actions.openSettings,
      );
    case "AI_NOT_WORKING":
    case "JOBS_NOT_SET_UP":
    case "JOBS_OUT_OF_DATE":
      return plain(
        now.kinds[item.kind],
        serviceText(item),
        actions.openSettings,
      );
    case "REQUEST_NOT_FINISHED":
      return plain(
        now.kinds.REQUEST_NOT_FINISHED,
        requestText(item),
        actions.tryAgain,
      );
    case "UNDO":
      return plain(now.kinds.UNDO, undoText(item, context), actions.review);
  }
}
