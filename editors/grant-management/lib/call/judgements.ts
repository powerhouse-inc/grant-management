/**
 * The conditions of a call beside what we judged for the company we apply
 * as: each condition with its judgement, who made it and the sources it
 * rests on. Also which condition to ask a person about next, one at a time.
 */
import { appliesToRole } from "../../kit/rules/types.js";
import type {
  ApplicationState,
  CallState,
  Condition,
  Judgement,
  Outcome,
  Role,
  SourceRef,
} from "./types.js";

/** Where a source's page can be read: the document, and the file when it is a call's. */
export type PageRef = {
  documentId: string;
  fileId: string | null;
  page: number;
};

export type ShownSource = {
  key: string;
  source: SourceRef;
  /** Set when the page the source names can be opened. */
  page: PageRef | null;
};

export type JudgedCondition = {
  condition: Condition;
  /** False when the condition is for another role, such as a lead's while we are a partner. */
  applies: boolean;
  judgement: Judgement | null;
  sources: ShownSource[];
};

/** The page a source points at, when it names a document and a page. */
export function pageOfSource(
  source: SourceRef,
  callId: string,
): PageRef | null {
  if (source.page == null || source.page < 1) return null;
  if (source.kind === "CALL" && source.fileId) {
    return {
      documentId: source.documentId ?? callId,
      fileId: source.fileId,
      page: source.page,
    };
  }
  if (source.kind === "EVIDENCE" && source.documentId) {
    return { documentId: source.documentId, fileId: null, page: source.page };
  }
  return null;
}

/**
 * Every condition the call still has, in the call's order, with our
 * judgement of it. Without an application nothing is judged yet.
 */
export function judgedConditions(input: {
  callId: string;
  conditions: CallState["conditions"];
  judgements: ApplicationState["judgements"];
  role: Role;
}): JudgedCondition[] {
  return input.conditions
    .filter((condition) => !condition.gone)
    .map((condition) => {
      // A newer judgement replaces an older one, so the last one stored counts.
      const judgement =
        input.judgements.findLast(
          (each) => each.conditionId === condition.id,
        ) ?? null;
      return {
        condition,
        applies: appliesToRole(condition.appliesTo, input.role),
        judgement,
        sources: (judgement?.sources ?? []).map((source, index) => ({
          key: `${judgement?.id ?? condition.id}:${index}`,
          source,
          page: pageOfSource(source, input.callId),
        })),
      };
    });
}

/** Whether a person still has something to settle for this condition. */
function isOpen(item: JudgedCondition): boolean {
  if (!item.applies) return false;
  return item.judgement === null || item.judgement.outcome === "NOT_KNOWN";
}

/**
 * The one condition to ask about next: the first that applies to us and is
 * not judged, and after those the first that is "not known".
 */
export function nextToJudge(items: JudgedCondition[]): JudgedCondition | null {
  return (
    items.find((item) => item.applies && item.judgement === null) ??
    items.find(isOpen) ??
    null
  );
}

export type Tally = {
  applies: number;
  met: number;
  notMet: number;
  notKnown: number;
  toDeclare: number;
  notJudged: number;
};

/** How the conditions that apply to us stand. */
export function tally(items: JudgedCondition[]): Tally {
  const count: Tally = {
    applies: 0,
    met: 0,
    notMet: 0,
    notKnown: 0,
    toDeclare: 0,
    notJudged: 0,
  };
  for (const item of items) {
    if (!item.applies) continue;
    count.applies += 1;
    const outcome = item.judgement?.outcome;
    if (outcome === undefined) count.notJudged += 1;
    else if (outcome === "MET") count.met += 1;
    else if (outcome === "NOT_MET") count.notMet += 1;
    else if (outcome === "NOT_KNOWN") count.notKnown += 1;
    else count.toDeclare += 1;
  }
  return count;
}

/** The reducer refuses "met" and "not met" without a source. */
export function needsSource(outcome: Outcome): boolean {
  return outcome === "MET" || outcome === "NOT_MET";
}

export type JudgeSourceKind = "NONE" | "EVIDENCE" | "WEB" | "PERSON";

/** What the judging form holds. */
export type JudgeForm = {
  outcome: Outcome | "";
  why: string;
  sourceKind: JudgeSourceKind;
  /** The evidence document, when the source is an evidence file. */
  evidenceId: string;
  url: string;
  page: string;
  quote: string;
};

export type JudgementInput = {
  id: string;
  conditionId: string;
  outcome: Outcome;
  why: string;
  sources: {
    kind: SourceRef["kind"];
    documentId?: string;
    url?: string;
    page?: number;
    quote?: string;
    seenAt: string;
  }[];
};

export type JudgeProblem =
  | "NO_OUTCOME"
  | "NO_REASON"
  | "NO_SOURCE"
  | "NO_EVIDENCE"
  | "BAD_LINK"
  | "BAD_PAGE";

function isWebLink(value: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/**
 * The input of `judgeCondition` from the form. Who judged is never part
 * of it: the reducer takes that from the signature.
 */
export function judgementInput(
  conditionId: string,
  form: JudgeForm,
  context: { id: string; now: string },
): { ok: true; value: JudgementInput } | { ok: false; problem: JudgeProblem } {
  if (form.outcome === "") return { ok: false, problem: "NO_OUTCOME" };
  const why = form.why.trim();
  if (why === "") return { ok: false, problem: "NO_REASON" };
  if (form.sourceKind === "NONE" && needsSource(form.outcome)) {
    return { ok: false, problem: "NO_SOURCE" };
  }

  const sources: JudgementInput["sources"] = [];
  const quote = form.quote.trim();
  const quoted = quote === "" ? {} : { quote };
  if (form.sourceKind === "EVIDENCE") {
    if (form.evidenceId === "") return { ok: false, problem: "NO_EVIDENCE" };
    const page = form.page.trim();
    if (page !== "" && (!/^\d+$/.test(page) || Number(page) < 1)) {
      return { ok: false, problem: "BAD_PAGE" };
    }
    sources.push({
      kind: "EVIDENCE",
      documentId: form.evidenceId,
      ...(page === "" ? {} : { page: Number(page) }),
      ...quoted,
      seenAt: context.now,
    });
  } else if (form.sourceKind === "WEB") {
    const url = form.url.trim();
    if (!isWebLink(url)) return { ok: false, problem: "BAD_LINK" };
    sources.push({ kind: "WEB", url, ...quoted, seenAt: context.now });
  } else if (form.sourceKind === "PERSON") {
    sources.push({ kind: "PERSON", ...quoted, seenAt: context.now });
  }

  return {
    ok: true,
    value: {
      id: context.id,
      conditionId,
      outcome: form.outcome,
      why,
      sources,
    },
  };
}
