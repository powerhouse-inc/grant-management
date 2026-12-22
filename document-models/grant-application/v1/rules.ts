/**
 * Rules that several Grant Application modules share: which stage allows
 * what, which rows can change, what a change does to the checks, and what a
 * ban on AI removes. Every function is pure and throws a declared error
 * before it changes anything.
 */
import type { InputOf, SourceOf } from "document-model";
import type { GrantApplicationStateRoot } from "./definition.js";
import {
  AiNotAllowed,
  NotAskedFor,
  RowNotFound,
  WrongStage,
  NoSource,
} from "./errors.js";
import type { SourceRefInput } from "./inputs.js";

type Mutable<T> = T extends readonly (infer TItem)[]
  ? Mutable<TItem>[]
  : T extends object
    ? { -readonly [K in keyof T]: Mutable<T[K]> }
    : T;

export type ApplicationState = Mutable<
  SourceOf<typeof GrantApplicationStateRoot>
>;
export type Row = ApplicationState["rows"][number];
export type SourceRef = Row["statements"][number]["sources"][number];
type StageName = ApplicationState["stage"];

/** True when the text is missing or holds only spaces. */
export function isBlank(text: string | null | undefined): boolean {
  return text == null || text.trim() === "";
}

/** True when the first time is after the second. Both are ISO date-times. */
export function isLater(first: string, second: string): boolean {
  return Date.parse(first) > Date.parse(second);
}

/** Refuse unless the application is in one of the stages. */
export function requireStage(
  state: ApplicationState,
  stages: readonly StageName[],
  message: string,
): void {
  if (!stages.includes(state.stage)) throw new WrongStage(message);
}

/** True when a model may draft, judge and review on this application. */
export function aiAllowed(state: ApplicationState): boolean {
  return state.aiRule === "ALLOWED" || state.aiRule === "DISCLOSE";
}

/** Refuse unless the application's AI rule is ALLOWED or DISCLOSE. */
export function requireAi(state: ApplicationState): void {
  if (!aiAllowed(state)) {
    throw new AiNotAllowed(
      "AI can be used on this application only after a decider sets its AI rule to allowed or to disclose.",
    );
  }
}

/** Copy the sources of an input into the state's shape. */
export function toSources(
  sources: readonly InputOf<typeof SourceRefInput>[],
): SourceRef[] {
  return sources.map((source) => ({
    kind: source.kind,
    documentId: source.documentId ?? null,
    fileId: source.fileId ?? null,
    url: source.url ?? null,
    page: source.page ?? null,
    quote: source.quote ?? null,
    seenAt: source.seenAt,
  }));
}

/** Refuse a judgement of met or not met that names no source. */
export function requireSource(judgement: {
  outcome: string;
  sources: readonly unknown[];
}): void {
  const decided =
    judgement.outcome === "MET" || judgement.outcome === "NOT_MET";
  if (decided && judgement.sources.length === 0) {
    throw new NoSource("A judgement of met or not met needs a source.");
  }
}

/** A new, empty row for a requirement of the call or for an extra item. */
export function newRow(id: string, askedById: string, mandatory: boolean): Row {
  return {
    id,
    askedById,
    mandatory,
    ownerId: null,
    state: "OPEN",
    statements: [],
    evidenceIds: [],
    question: null,
    answer: null,
  };
}

/** The row with the id. */
export function findRow(state: ApplicationState, rowId: string): Row {
  const row = state.rows.find((each) => each.id === rowId);
  if (row === undefined) throw new RowNotFound(`No row has id ${rowId}.`);
  return row;
}

/** The ids of the rows named in a request that is not answered yet. */
export function openRequestRowIds(state: ApplicationState): Set<string> {
  return new Set(
    state.requests
      .filter((request) => request.answeredAt == null)
      .flatMap((request) => request.rowIds),
  );
}

/**
 * Refuse unless the row can change now: any row while preparing, and the
 * rows named in an open request while answering.
 */
export function requireChangeable(state: ApplicationState, row: Row): void {
  if (state.stage === "PREPARING") return;
  if (state.stage !== "ANSWERING") {
    throw new WrongStage(
      "Rows can change only while the application is being prepared, or while answering a request.",
    );
  }
  if (!openRequestRowIds(state).has(row.id)) {
    throw new WrongStage(
      "While answering a request, only the rows it names can change.",
    );
  }
}

/** Refuse a row that is marked not needed. */
export function requireNeeded(row: Row): void {
  if (row.state === "NOT_NEEDED") {
    throw new NotAskedFor("The row is marked not needed. Reopen it first.");
  }
}

/** Who asked for the row: the call, the lead or the funder. */
export function askerOf(
  state: ApplicationState,
  row: Row,
): "CALL" | "LEAD" | "FUNDER" {
  const item = state.extraItems.find((each) => each.id === row.askedById);
  return item === undefined ? "CALL" : item.from;
}

/**
 * True when the role we apply in asks for the row. A partner answers what
 * the lead asks, everyone else what the call asks. Everyone answers the
 * funder.
 */
export function isAskedFor(state: ApplicationState, row: Row): boolean {
  const asker = askerOf(state, row);
  if (asker === "FUNDER") return true;
  return (asker === "LEAD") === (state.role === "PARTNER");
}

/** True when the row holds a statement or evidence. */
export function hasContent(row: Row): boolean {
  return row.statements.length > 0 || row.evidenceIds.length > 0;
}

/** True when nothing more is to be done on the row. */
export function isSettled(row: Row): boolean {
  return row.state === "CONFIRMED" || row.state === "NOT_NEEDED";
}

/**
 * A row or the budget changed: the checks are no longer current, and every
 * package is outdated except the one that was submitted.
 */
export function touch(state: ApplicationState): void {
  state.checkedAt = null;
  for (const each of state.packages) {
    if (each.id !== state.submission?.packageId) each.outdated = true;
  }
}

/**
 * A person acted on an item a call change marked, so the mark goes. A
 * state kept before the marks were stored has none.
 */
export function forgetChange(state: ApplicationState, itemId: string): void {
  const marks = state.changedByCall ?? [];
  if (!marks.some((each) => each.itemId === itemId)) return;
  state.changedByCall = marks.filter((each) => each.itemId !== itemId);
}

/**
 * An application that closes ends every request still open: no job answers
 * a closed application, and no person can ask again to end one.
 */
export function endRequests(state: ApplicationState): void {
  state.refreshAskedAt = null;
  state.draftAskedAt = null;
  state.reviewAskedAt = null;
}

/**
 * The day an application closes, stored as midnight UTC (ADR 0012). The
 * caller names the day where the team is; an older action that named none
 * closes on the UTC day of its moment.
 */
export function closedDay(input: {
  at: string;
  closedOn?: string | null;
}): string {
  return `${(input.closedOn ?? input.at).slice(0, 10)}T00:00:00.000Z`;
}

/**
 * True when a job's report ends the open request: the request it names by
 * `askedAt` is the one open, or it names none. Two servers may write a time
 * differently, so the instants are compared.
 */
export function endsOpenRequest(
  open: string | null | undefined,
  askedAt: string | null | undefined,
): boolean {
  if (open == null) return false;
  return askedAt == null || Date.parse(askedAt) === Date.parse(open);
}

/**
 * Remove what a model wrote in a row that no person changed: its statements
 * and its question. A model's statement a person edited stays, because it
 * holds the person's words now; it stays marked as the model's, so the coded
 * check still blocks the final package while the funder bans AI. The row
 * reopens, unless it is not needed. Returns whether anything was removed.
 */
function removeModelText(row: Row): boolean {
  const kept = row.statements.filter(
    (each) => each.madeBy !== "MODEL" || each.edited,
  );
  if (kept.length === row.statements.length && row.question == null) {
    return false;
  }
  row.statements = kept;
  row.question = null;
  if (row.state !== "NOT_NEEDED") row.state = "OPEN";
  return true;
}

/**
 * Apply a ban on AI. Before submission, what a model wrote goes: statements
 * no person edited, questions, judgements and review findings. While answering a
 * request, the same goes for the rows of open requests. What was already
 * sent stays as it is.
 */
export function applyBan(state: ApplicationState): void {
  let rows: Row[] = [];
  if (state.submission == null) {
    rows = state.rows;
    state.judgements = state.judgements.filter(
      (each) => each.madeBy !== "MODEL",
    );
    state.findings = state.findings.filter((each) => each.from !== "MODEL");
    state.notReviewed = [];
    state.criteriaReviewed = null;
  } else if (state.stage === "ANSWERING") {
    const named = openRequestRowIds(state);
    rows = state.rows.filter((each) => named.has(each.id));
  }
  // Every row is visited, so `some` would stop too early.
  const changed = rows.map(removeModelText).includes(true);
  if (changed) touch(state);
}

// A deterministic snapshot for conditional writes, independent of JSON key order.
export function rowSnapshot(row: Row): string {
  return JSON.stringify(row, (_key, value: unknown) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : value,
  );
}
