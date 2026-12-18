/**
 * Reads a call as the `grants` subgraph sends it: plain JSON, checked field
 * by field, because a call's text is data and nothing in it is trusted to
 * have the right shape. Then joins the application's rows to what asked for
 * them, in the order the call lists its requirements.
 */
import { sizeOf } from "../../kit/rules/funding-rate.js";
import type { SizeRateValue } from "../../kit/rules/funding-rate.js";
import type {
  AiRuleKind,
  ApplicationState,
  CallCondition,
  CallCriterion,
  CallCutOff,
  CallFile,
  CallQuote,
  CallRequirement,
  CallView,
  ExtraItem,
  LimitUnit,
  RequirementKind,
  Row,
} from "./types.js";

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value : null;
const number = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const list = (value: unknown): Json[] =>
  Array.isArray(value) ? value.filter(isObject) : [];

const KINDS: readonly RequirementKind[] = [
  "ANSWER",
  "DOCUMENT",
  "DECLARATION",
  "BUDGET",
];
const UNITS: readonly LimitUnit[] = ["CHARACTERS", "WORDS", "PAGES"];
const RULES: readonly AiRuleKind[] = [
  "NOT_STATED",
  "ALLOWED",
  "DISCLOSE",
  "BANNED",
];

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
): T | null {
  return allowed.find((each) => each === value) ?? null;
}

function quote(value: unknown): CallQuote | null {
  if (!isObject(value)) return null;
  const fileId = text(value.fileId);
  const words = text(value.words);
  if (fileId === null || words === null) return null;
  return { fileId, page: number(value.page), words };
}

function requirement(value: Json): CallRequirement | null {
  const id = text(value.id);
  if (id === null) return null;
  return {
    id,
    number: text(value.number) ?? "",
    text: text(value.text) ?? "",
    // A kind we don't know is shown as a document: the row still exists and nothing is hidden.
    kind: oneOf(value.kind, KINDS) ?? "DOCUMENT",
    mandatory: value.mandatory === true,
    formFileId: text(value.formFileId),
    limit: number(value.limit),
    limitUnit: oneOf(value.limitUnit, UNITS),
    copies: number(value.copies),
    maxAgeDays: number(value.maxAgeDays),
    formats: Array.isArray(value.formats)
      ? value.formats.filter((each) => typeof each === "string")
      : [],
    source: quote(value.source),
    gone: value.gone === true,
    changedIn: number(value.changedIn) ?? 0,
  };
}

function condition(value: Json): CallCondition | null {
  const id = text(value.id);
  if (id === null) return null;
  return {
    id,
    number: text(value.number) ?? "",
    text: text(value.text) ?? "",
    gone: value.gone === true,
    changedIn: number(value.changedIn) ?? 0,
  };
}

function criterion(value: Json): CallCriterion | null {
  const id = text(value.id);
  if (id === null) return null;
  return {
    id,
    number: text(value.number) ?? "",
    name: text(value.name) ?? "",
    maxPoints: number(value.maxPoints),
    gone: value.gone === true,
  };
}

function file(value: Json): CallFile | null {
  const id = text(value.id);
  return id === null ? null : { id, name: text(value.name) ?? id };
}

const present = <T>(value: T | null): value is T => value !== null;

/** A deadline of the call that is still given, or null for any other date. */
function cutOff(value: Json): CallCutOff | null {
  const dateId = text(value.id);
  const at = text(value.at);
  if (
    value.kind !== "CUT_OFF" ||
    value.gone === true ||
    dateId === null ||
    at === null ||
    Number.isNaN(Date.parse(at))
  ) {
    return null;
  }
  return {
    dateId,
    at,
    timeKnown: value.timeKnown === true,
    timeZone: text(value.timeZone) ?? "UTC",
  };
}

/** A rate the call sets for one company size, or null when it isn't one. */
function sizeRate(value: Json): SizeRateValue | null {
  const size = sizeOf(text(value.size));
  const rate = number(value.rate);
  return size === null || rate === null || value.size !== size
    ? null
    : { size, rate };
}

/** The call as the screen reads it, or null when the answer isn't a call. */
export function readCall(id: string, state: unknown): CallView | null {
  if (!isObject(state)) return null;
  const rule = isObject(state.aiRule) ? oneOf(state.aiRule.rule, RULES) : null;
  return {
    id,
    title: text(state.title),
    funder: text(state.funder),
    programme: text(state.programme),
    version: number(state.version) ?? 0,
    aiRule:
      rule === null || !isObject(state.aiRule)
        ? null
        : { rule, source: quote(state.aiRule.source) },
    amountMin: number(state.amountMin),
    amountMax: number(state.amountMax),
    fundingRate: number(state.fundingRate),
    fundingRatesBySize: list(state.fundingRatesBySize)
      .map(sizeRate)
      .filter(present),
    currency: text(state.currency),
    languages: Array.isArray(state.languages)
      ? state.languages.map(text).filter(present)
      : [],
    files: list(state.files).map(file).filter(present),
    cutOffs: list(state.dates)
      .map(cutOff)
      .filter(present)
      .sort((a, b) => a.at.localeCompare(b.at)),
    requirements: list(state.requirements).map(requirement).filter(present),
    conditions: list(state.conditions).map(condition).filter(present),
    criteria: list(state.criteria).map(criterion).filter(present),
  };
}

/** How one of the call's items changed since the application was matched to it. */
export type CallItemChange = {
  kind: "REQUIREMENT" | "CONDITION";
  number: string;
  text: string;
  /**
   * GONE: the call dropped it. For a requirement, NEW: no row answers it
   * yet; CHANGED: its row may need redoing. For a condition, CHANGED: we had
   * judged it, and that judgement goes; NEW: nobody judged it, so it may be
   * new or changed.
   */
  how: "NEW" | "CHANGED" | "GONE";
};

const byNumber = (a: { number: string }, b: { number: string }) =>
  a.number.localeCompare(b.number, undefined, { numeric: true });

/**
 * The items of the call that changed after the version the application was
 * matched to, so a person sees which of our rows and judgements a change
 * touches (FR-8): the requirements first, then the conditions.
 */
export function changesSince(
  call: CallView,
  state: Pick<ApplicationState, "callVersion" | "rows" | "judgements">,
): CallItemChange[] {
  const answered = new Set(state.rows.map((row) => row.askedById));
  const judged = new Set(state.judgements.map((each) => each.conditionId));
  const requirements = call.requirements
    .filter((item) => item.changedIn > state.callVersion)
    .map((item) => ({
      kind: "REQUIREMENT" as const,
      number: item.number,
      text: item.text,
      how: item.gone
        ? ("GONE" as const)
        : answered.has(item.id)
          ? ("CHANGED" as const)
          : ("NEW" as const),
    }))
    .sort(byNumber);
  const conditions = call.conditions
    .filter((item) => item.changedIn > state.callVersion)
    .map((item) => ({
      kind: "CONDITION" as const,
      number: item.number,
      text: item.text,
      how: item.gone
        ? ("GONE" as const)
        : judged.has(item.id)
          ? ("CHANGED" as const)
          : ("NEW" as const),
    }))
    .sort(byNumber);
  return [...requirements, ...conditions];
}

/** Who asked for a row: the call, the lead or the funder. */
export type Asker = "CALL" | "LEAD" | "FUNDER";

/** A row with what asked for it. `known` is false while the call's item can't be read. */
export type AskedItem = {
  row: Row;
  asker: Asker;
  known: boolean;
  number: string | null;
  text: string | null;
  kind: RequirementKind | null;
  limit: number | null;
  limitUnit: LimitUnit | null;
  copies: number | null;
  maxAgeDays: number | null;
  formats: string[];
  formFileId: string | null;
  source: CallQuote | null;
  dueAt: string | null;
  gone: boolean;
  extraItem: ExtraItem | null;
};

function fromRequirement(row: Row, asked: CallRequirement): AskedItem {
  return {
    row,
    asker: "CALL",
    known: true,
    number: asked.number || null,
    text: asked.text || null,
    kind: asked.kind,
    limit: asked.limit,
    limitUnit: asked.limitUnit,
    copies: asked.copies,
    maxAgeDays: asked.maxAgeDays,
    formats: asked.formats,
    formFileId: asked.formFileId,
    source: asked.source,
    dueAt: null,
    gone: asked.gone,
    extraItem: null,
  };
}

function fromExtraItem(row: Row, asked: ExtraItem): AskedItem {
  return {
    row,
    asker: asked.from,
    known: true,
    number: null,
    text: asked.text,
    kind: asked.kind,
    limit: asked.limit ?? null,
    limitUnit: asked.limitUnit ?? null,
    copies: null,
    maxAgeDays: null,
    formats: [],
    formFileId: null,
    source: null,
    dueAt: asked.dueAt ?? null,
    gone: false,
    extraItem: asked,
  };
}

function unknownItem(row: Row): AskedItem {
  return {
    row,
    asker: "CALL",
    known: false,
    number: null,
    text: null,
    kind: null,
    limit: null,
    limitUnit: null,
    copies: null,
    maxAgeDays: null,
    formats: [],
    formFileId: null,
    source: null,
    dueAt: null,
    gone: false,
    extraItem: null,
  };
}

/**
 * Every row with what asked for it. The call's requirements come first, in
 * the call's order, then the lead's items, then the funder's. A row whose
 * item can't be found is kept at the end, so no row is ever dropped from
 * the screen.
 */
export function askedItems(
  state: Pick<ApplicationState, "rows" | "extraItems">,
  call: CallView | null,
): AskedItem[] {
  const requirements = call?.requirements ?? [];
  const order = new Map(requirements.map((each, index) => [each.id, index]));
  const found: { item: AskedItem; rank: number }[] = [];
  state.rows.forEach((row, index) => {
    const extra = state.extraItems.find((each) => each.id === row.askedById);
    if (extra !== undefined) {
      const base = extra.from === "LEAD" ? 1_000_000 : 2_000_000;
      found.push({ item: fromExtraItem(row, extra), rank: base + index });
      return;
    }
    const asked = requirements.find((each) => each.id === row.askedById);
    if (asked !== undefined) {
      found.push({
        item: fromRequirement(row, asked),
        rank: order.get(asked.id) ?? index,
      });
      return;
    }
    found.push({ item: unknownItem(row), rank: 3_000_000 + index });
  });
  return found.sort((a, b) => a.rank - b.rank).map((each) => each.item);
}

/** The name of a call's file, for showing beside a quote. */
export function fileName(call: CallView | null, fileId: string): string | null {
  return call?.files.find((each) => each.id === fileId)?.name ?? null;
}
