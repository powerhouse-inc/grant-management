/**
 * What a row needs next, which question is the one to show, and how an
 * edited answer becomes the input of `writeRow`.
 */
import { rowText } from "../../kit/rules/index.js";
import { requestState } from "../dates.js";
import type { AskedItem } from "./call.js";
import { rowCanChange } from "./stages.js";
import type { Off, RuleState } from "./stages.js";
import type { ApplicationState, LimitUnit, Row } from "./types.js";

/** The next thing a row needs from a person. */
export type RowNeed =
  /** Nothing: it is confirmed, or not needed. */
  | "NOTHING"
  /** It can't change in this stage, or the funder's open request doesn't name it. */
  | "LOCKED"
  /** A draft asked a question that only a person can answer. */
  | "ANSWER"
  /** The question is answered and a new draft can cite it. */
  | "DRAFT_AGAIN"
  /** It holds nothing yet. */
  | "WRITE"
  /** It holds an answer or evidence that nobody confirmed. */
  | "CONFIRM";

type NeedState = RuleState;

export function rowNeed(
  state: NeedState,
  row: Row,
  context: { aiOffered: boolean },
): RowNeed {
  if (row.state === "CONFIRMED" || row.state === "NOT_NEEDED") return "NOTHING";
  if (rowCanChange(state, row) !== null) return "LOCKED";
  if (row.state === "ASKED" && row.question != null) return "ANSWER";
  const hasContent = row.statements.length > 0 || row.evidenceIds.length > 0;
  if (hasContent) return "CONFIRM";
  if (row.question != null && row.answer != null && context.aiOffered) {
    return "DRAFT_AGAIN";
  }
  return "WRITE";
}

/**
 * The one question to show: the first row, in the screen's order, that waits
 * for an answer and can change now. The others wait their turn.
 */
export function openQuestion(
  state: NeedState,
  items: readonly AskedItem[],
): { item: AskedItem; waiting: number } | null {
  const asking = items.filter(
    (each) =>
      each.row.state === "ASKED" &&
      each.row.question != null &&
      rowCanChange(state, each.row) === null,
  );
  if (asking.length === 0) return null;
  return { item: asking[0], waiting: asking.length - 1 };
}

/**
 * True when a question waits that a person can answer now, other than the
 * one in `exceptRowId`: the questions the screen shows one at a time.
 */
export function questionsLeft(
  state: NeedState & Pick<ApplicationState, "rows">,
  exceptRowId: string | null = null,
): boolean {
  return state.rows.some(
    (row) =>
      row.id !== exceptRowId &&
      row.state === "ASKED" &&
      row.question != null &&
      rowCanChange(state, row) === null,
  );
}

/**
 * Whether the screen asks for a draft by itself once a person answered the
 * row's question. Only when the answer leaves no question waiting, and only
 * when the Draft button would be there and on: drafting is offered,
 * `requestDraft` is allowed (stage, AI rule, confirmed brief, a person on
 * the list), and no draft request is open. The next draft then cites the
 * answers.
 */
export function draftAfterAnswer(
  state: NeedState & Pick<ApplicationState, "rows" | "draftAskedAt">,
  answeredRowId: string,
  context: { aiOffered: boolean; draftOff: Off; nowMs: number },
): boolean {
  if (!context.aiOffered || context.draftOff !== null) return false;
  if (requestState(state.draftAskedAt, context.nowMs) !== "NONE") return false;
  return !questionsLeft(state, answeredRowId);
}

export type RowCounts = {
  total: number;
  confirmed: number;
  notNeeded: number;
  remaining: number;
  mandatoryRemaining: number;
};

export function countRows(rows: readonly Row[]): RowCounts {
  const confirmed = rows.filter((each) => each.state === "CONFIRMED").length;
  const notNeeded = rows.filter((each) => each.state === "NOT_NEEDED").length;
  const open = rows.filter(
    (each) => each.state !== "CONFIRMED" && each.state !== "NOT_NEEDED",
  );
  return {
    total: rows.length,
    confirmed,
    notNeeded,
    remaining: open.length,
    mandatoryRemaining: open.filter((each) => each.mandatory).length,
  };
}

/**
 * How long an answer is, counted as the checks count it, in the unit its
 * limit is given in. Pages are counted from the files, not here.
 */
export function answerLength(
  statements: readonly { text: string }[],
  unit: LimitUnit | null,
): { characters: number; words: number; used: number | null } {
  const answer = rowText({
    statements: statements.map((each) => ({
      id: "",
      text: each.text,
      madeBy: "PERSON" as const,
    })),
  });
  const characters = answer.length;
  const words = answer.split(/\s+/).filter(Boolean).length;
  const used =
    unit === "CHARACTERS" ? characters : unit === "WORDS" ? words : null;
  return { characters, words, used };
}

/** One statement as a person edits it. `id` is null for a statement that is new. */
export type StatementDraft = { id: string | null; text: string };

type WriteInput = {
  rowId: string;
  statements: {
    id: string;
    text: string;
    sources: {
      kind: Row["statements"][number]["sources"][number]["kind"];
      documentId?: string | null;
      fileId?: string | null;
      url?: string | null;
      page?: number | null;
      quote?: string | null;
      seenAt: string;
    }[];
  }[];
  evidenceIds: string[];
};

/**
 * The input of `writeRow` for an edited answer. A statement keeps its id and
 * its sources, so one a model wrote stays marked as the model's. A new
 * statement gets a new id and the person as its source. Empty statements
 * are left out.
 */
export function toWriteInput(
  row: Row,
  drafts: readonly StatementDraft[],
  evidenceIds: readonly string[],
  context: { now: string; newId: () => string },
): WriteInput {
  const statements = drafts
    .filter((draft) => draft.text.trim() !== "")
    .map((draft) => {
      const existing =
        draft.id === null
          ? undefined
          : row.statements.find((each) => each.id === draft.id);
      if (existing === undefined) {
        if (draft.id !== null) throw new Error("Missing statement");
        return {
          id: context.newId(),
          text: draft.text.trim(),
          sources: [{ kind: "PERSON" as const, seenAt: context.now }],
        };
      }
      return {
        id: existing.id,
        text: draft.text.trim(),
        sources: existing.sources.map((source) => ({ ...source })),
      };
    });
  return {
    rowId: row.id,
    statements,
    evidenceIds: [...new Set(evidenceIds)],
  };
}

/** True when the edit changes nothing, so nothing needs to be sent. */
export function sameAnswer(
  row: Row,
  drafts: readonly StatementDraft[],
  evidenceIds: readonly string[],
): boolean {
  const kept = drafts.filter((draft) => draft.text.trim() !== "");
  return (
    kept.length === row.statements.length &&
    kept.every(
      (draft, index) =>
        draft.id === row.statements[index].id &&
        draft.text.trim() === row.statements[index].text,
    ) &&
    evidenceIds.length === row.evidenceIds.length &&
    evidenceIds.every((id, index) => id === row.evidenceIds[index])
  );
}

/** The one thing to do next on the whole application. */
export type NextThing =
  | { kind: "DECIDE" }
  | { kind: "WRITE_BRIEF" }
  | { kind: "CONFIRM_BRIEF" }
  | { kind: "ANSWER_QUESTION"; rowId: string }
  | { kind: "WRITE_ROW"; rowId: string }
  | { kind: "CONFIRM_ROW"; rowId: string }
  | { kind: "FIX_BLOCKER"; rowId: string | null }
  | { kind: "BUILD_PACKAGE" }
  | { kind: "RECORD_SUBMISSION" }
  | { kind: "ANSWER_REQUEST"; requestId: string }
  | { kind: "CONFIRM_PROPOSED_RESULT" }
  | { kind: "WAIT_FOR_RESULT" }
  | { kind: "SET_KEEP_FILES" }
  | { kind: "EXPLAIN_MISSED" }
  | { kind: "NOTHING" };

type NextState = NeedState &
  Pick<
    ApplicationState,
    | "brief"
    | "rows"
    | "findings"
    | "proposedResult"
    | "keepFilesUntil"
    | "missedWhy"
  >;

/**
 * The first thing that waits for a person, in the order the work goes: the
 * brief, then a question, then a row to write or confirm, then a blocking
 * finding, then the package and the record of the submission.
 */
export function nextThing(
  state: NextState,
  items: readonly AskedItem[],
  context: { aiOffered: boolean },
): NextThing {
  if (state.stage === "CONSIDERING") return { kind: "DECIDE" };
  if (state.stage === "MISSED") {
    return state.missedWhy == null
      ? { kind: "EXPLAIN_MISSED" }
      : { kind: "NOTHING" };
  }
  if (state.stage === "DECIDED") {
    return state.result?.funded && state.keepFilesUntil == null
      ? { kind: "SET_KEEP_FILES" }
      : { kind: "NOTHING" };
  }
  if (state.stage === "SUBMITTED") {
    return state.proposedResult != null && !state.proposedResult.rejected
      ? { kind: "CONFIRM_PROPOSED_RESULT" }
      : { kind: "WAIT_FOR_RESULT" };
  }
  if (state.stage !== "PREPARING" && state.stage !== "ANSWERING") {
    return { kind: "NOTHING" };
  }
  if (state.stage === "PREPARING") {
    if (state.brief == null) return { kind: "WRITE_BRIEF" };
    if (state.brief.confirmedBy == null) return { kind: "CONFIRM_BRIEF" };
  }
  const question = openQuestion(state, items);
  if (question !== null) {
    return { kind: "ANSWER_QUESTION", rowId: question.item.row.id };
  }
  const needs = items.map((each) => ({
    rowId: each.row.id,
    need: rowNeed(state, each.row, context),
  }));
  const toWrite = needs.find(
    (each) => each.need === "WRITE" || each.need === "DRAFT_AGAIN",
  );
  if (toWrite !== undefined) return { kind: "WRITE_ROW", rowId: toWrite.rowId };
  const toConfirm = needs.find((each) => each.need === "CONFIRM");
  if (toConfirm !== undefined) {
    return { kind: "CONFIRM_ROW", rowId: toConfirm.rowId };
  }
  if (state.stage === "ANSWERING") {
    const open = state.requests.find((each) => each.answeredAt == null);
    return open === undefined
      ? { kind: "NOTHING" }
      : { kind: "ANSWER_REQUEST", requestId: open.id };
  }
  const blocker = state.findings.find(
    (each) => each.blocks && each.state === "OPEN",
  );
  if (blocker !== undefined) {
    return { kind: "FIX_BLOCKER", rowId: blocker.rowId ?? null };
  }
  const ready = state.packages.some(
    (each) => each.purpose === "SUBMIT" && !each.outdated,
  );
  return ready ? { kind: "RECORD_SUBMISSION" } : { kind: "BUILD_PACKAGE" };
}
