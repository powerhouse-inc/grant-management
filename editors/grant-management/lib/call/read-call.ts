/**
 * Reads a call's state as the `grants` subgraph sends it. It arrives as
 * plain JSON, so every list and every field the screen leans on is checked
 * here once. An item without an id is dropped: nothing could correct it.
 */
import type {
  CallChange,
  CallDate,
  CallFile,
  CallQuote,
  CallState,
  Condition,
  Criterion,
  FactTest,
  Requirement,
} from "./types.js";

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null =>
  typeof value === "string" ? value : null;
const number = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const objects = (value: unknown): Json[] =>
  Array.isArray(value) ? value.filter(isObject) : [];
const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((each): each is string => typeof each === "string")
    : [];

function oneOf<T extends string>(
  value: unknown,
  allowed: readonly T[],
  otherwise: T,
): T {
  return allowed.find((each) => each === value) ?? otherwise;
}

function present<T>(value: T | null): value is T {
  return value !== null;
}

const STATUSES = ["UPCOMING", "OPEN", "CLOSED", "CANCELLED"] as const;
const RULES = ["NOT_STATED", "ALLOWED", "DISCLOSE", "BANNED"] as const;
const DATE_KINDS = ["OPENS", "CUT_OFF", "RESULT"] as const;
const APPLIES = ["EVERYONE", "LEAD", "PARTNER"] as const;
const CHECKED_BY = [
  "REGISTER",
  "DECLARATION",
  "DOCUMENT",
  "FUNDER_RECORDS",
] as const;
const REQUIREMENT_KINDS = [
  "ANSWER",
  "DOCUMENT",
  "DECLARATION",
  "BUDGET",
] as const;
const LIMIT_UNITS = ["CHARACTERS", "WORDS", "PAGES"] as const;
const READINGS = ["NOT_READ", "READ", "FAILED"] as const;
const FACTS = [
  "COUNTRY",
  "REGION",
  "LEGAL_FORM",
  "REGISTERED_ON",
  "MAIN_ACTIVITY",
  "SIZE",
  "EMPLOYEES",
  "TURNOVER",
  "BALANCE_SHEET_TOTAL",
  "SHARE_CAPITAL",
  "RESEARCH_STAFF",
  "EARLIER_AWARD",
] as const;
const OPS = ["ONE_OF", "NONE_OF", "AT_LEAST", "AT_MOST", "BETWEEN"] as const;

function quote(value: unknown): CallQuote | null {
  if (!isObject(value)) return null;
  const fileId = text(value.fileId);
  const words = text(value.words);
  if (fileId === null || words === null) return null;
  return { fileId, page: number(value.page), words };
}

/** A quote an item must have. A missing one is shown as no words, not hidden. */
function itemQuote(value: unknown): CallQuote {
  return quote(value) ?? { fileId: "", page: null, words: "" };
}

function marks(value: Json) {
  return {
    corrected: value.corrected === true,
    gone: value.gone === true,
    changedIn: number(value.changedIn) ?? 0,
  };
}

function factTest(value: unknown): FactTest | null {
  if (!isObject(value)) return null;
  const fact = FACTS.find((each) => each === value.fact);
  const op = OPS.find((each) => each === value.op);
  if (fact === undefined || op === undefined) return null;
  return { fact, op, year: number(value.year), values: strings(value.values) };
}

function date(value: Json): CallDate | null {
  const id = text(value.id);
  const at = text(value.at);
  if (id === null || at === null || Number.isNaN(Date.parse(at))) return null;
  return {
    id,
    kind: oneOf(value.kind, DATE_KINDS, "CUT_OFF"),
    at,
    timeKnown: value.timeKnown !== false,
    timeZone: text(value.timeZone) ?? "UTC",
    source: quote(value.source),
    corrected: value.corrected === true,
    gone: value.gone === true,
  };
}

function file(value: Json): CallFile | null {
  const id = text(value.id);
  if (id === null) return null;
  return {
    id,
    name: text(value.name) ?? id,
    url: text(value.url),
    copy: text(value.copy) as CallFile["copy"],
    copiedAt: text(value.copiedAt),
    pages: number(value.pages),
    problem: text(value.problem),
  };
}

function condition(value: Json): Condition | null {
  const id = text(value.id);
  if (id === null) return null;
  return {
    id,
    number: text(value.number) ?? "",
    text: text(value.text) ?? "",
    appliesTo: oneOf(value.appliesTo, APPLIES, "EVERYONE"),
    test: factTest(value.test),
    checkedBy: oneOf(value.checkedBy, CHECKED_BY, "DOCUMENT"),
    group: text(value.group),
    source: itemQuote(value.source),
    ...marks(value),
  };
}

function requirement(value: Json): Requirement | null {
  const id = text(value.id);
  if (id === null) return null;
  const unit = LIMIT_UNITS.find((each) => each === value.limitUnit);
  return {
    id,
    number: text(value.number) ?? "",
    text: text(value.text) ?? "",
    kind: oneOf(value.kind, REQUIREMENT_KINDS, "DOCUMENT"),
    mandatory: value.mandatory === true,
    formFileId: text(value.formFileId),
    limit: number(value.limit),
    limitUnit: unit ?? null,
    copies: number(value.copies),
    maxAgeDays: number(value.maxAgeDays),
    formats: strings(value.formats),
    source: itemQuote(value.source),
    ...marks(value),
  };
}

function criterion(value: Json): Criterion | null {
  const id = text(value.id);
  if (id === null) return null;
  return {
    id,
    number: text(value.number) ?? "",
    name: text(value.name) ?? "",
    maxPoints: number(value.maxPoints),
    threshold: number(value.threshold),
    source: itemQuote(value.source),
    ...marks(value),
  };
}

function change(value: Json): CallChange | null {
  const id = text(value.id);
  const at = text(value.at);
  if (id === null || at === null) return null;
  return {
    id,
    at,
    what: text(value.what) ?? "",
    before: text(value.before),
    after: text(value.after),
  };
}

function fit(value: Json): CallState["fits"][number] | null {
  const companyId = text(value.companyId);
  if (companyId === null) return null;
  // Only the fields named here are kept, so a score could not ride along.
  return {
    companyId,
    fits: value.fits === true,
    because: text(value.because) ?? "",
    callVersion: number(value.callVersion) ?? 0,
    refined: typeof value.refined === "boolean" ? value.refined : null,
    english: value.english === true,
    profile: text(value.profile),
  };
}

function pastAward(value: Json): CallState["pastAwards"][number] | null {
  const id = text(value.id);
  if (id === null) return null;
  return {
    id,
    company: text(value.company) ?? "",
    project: text(value.project),
    amount: number(value.amount),
    year: number(value.year),
    url: text(value.url) ?? "",
    page: number(value.page),
  };
}

type DetailConflict = NonNullable<CallState["conflicts"]>[number];
type SizeRate = NonNullable<CallState["fundingRatesBySize"]>[number];

/** A value a part of the reading gave, with its quote; null when either is missing. */
function detailValue(value: unknown): DetailConflict["kept"] | null {
  if (!isObject(value)) return null;
  const given = number(value.value);
  const source = quote(value.source);
  return given === null || source === null ? null : { value: given, source };
}

/** A detail the parts of the reading disagreed on; null without a kept value or another one. */
function conflict(value: Json): DetailConflict | null {
  const field = text(value.field);
  const kept = detailValue(value.kept);
  const others = Array.isArray(value.others)
    ? value.others.map(detailValue).filter(present)
    : [];
  if (field === null || kept === null || others.length === 0) return null;
  return { field, kept, others };
}

type Point = NonNullable<CallState["points"]>[number];
const POINT_KINDS = [
  "AIM",
  "FUNDED",
  "NOT_FUNDED",
  "HOW_DECIDED",
  "PAST_WINNER",
  "TECHNOLOGY",
] as const;

/** Something the funder wants, with its quote; null when any part is missing. */
function point(value: Json): Point | null {
  const kind = POINT_KINDS.find((each) => each === value.kind);
  const said = text(value.text);
  const source = quote(value.source);
  return kind === undefined || said === null || source === null
    ? null
    : { kind, text: said, source };
}

const SIZES = ["MICRO", "SMALL", "MEDIUM", "LARGE"] as const;

/** A rate the call sets for one company size, with its quote; null when any of them is missing. */
function sizeRate(value: Json): SizeRate | null {
  const size = SIZES.find((each) => each === value.size);
  const rate = number(value.rate);
  const source = quote(value.source);
  return size === undefined || rate === null || source === null
    ? null
    : { size, rate, source };
}

/** The call's state, or null when the answer isn't a call. */
export function readCallState(state: unknown): CallState | null {
  if (!isObject(state)) return null;
  const rule = isObject(state.aiRule)
    ? RULES.find((each) => each === (state.aiRule as Json).rule)
    : undefined;
  return {
    externalId: text(state.externalId),
    sourceId: text(state.sourceId),
    title: text(state.title),
    funder: text(state.funder),
    programme: text(state.programme),
    url: text(state.url),
    summary: text(state.summary),
    languages: strings(state.languages),
    status: oneOf(state.status, STATUSES, "UPCOMING"),
    rolling: state.rolling === true,
    amountMin: number(state.amountMin),
    amountMax: number(state.amountMax),
    currency: text(state.currency),
    fundingRate: number(state.fundingRate),
    fundingRatesBySize: Array.isArray(state.fundingRatesBySize)
      ? objects(state.fundingRatesBySize).map(sizeRate).filter(present)
      : null,
    aiRule:
      rule === undefined
        ? null
        : { rule, source: quote((state.aiRule as Json).source) },
    dates: objects(state.dates).map(date).filter(present),
    files: objects(state.files).map(file).filter(present),
    fetchAskedAt: text(state.fetchAskedAt),
    fetchWaitsFor: strings(state.fetchWaitsFor),
    conditions: objects(state.conditions).map(condition).filter(present),
    requirements: objects(state.requirements).map(requirement).filter(present),
    criteria: objects(state.criteria).map(criterion).filter(present),
    threshold: number(state.threshold),
    points: Array.isArray(state.points)
      ? objects(state.points).map(point).filter(present)
      : null,
    reading: oneOf(state.reading, READINGS, "NOT_READ"),
    readAskedAt: text(state.readAskedAt),
    readWith: text(state.readWith),
    readingProblem: text(state.readingProblem),
    leftOut: Array.isArray(state.leftOut)
      ? objects(state.leftOut).flatMap((each) => {
          const fileId = text(each.fileId);
          const pagesRead = number(each.pagesRead);
          return fileId === null || pagesRead === null
            ? []
            : [{ fileId, pagesRead }];
        })
      : null,
    filesReadByHand: Array.isArray(state.filesReadByHand)
      ? objects(state.filesReadByHand).flatMap((each) => {
          const fileId = text(each.fileId);
          const by = text(each.by);
          const at = text(each.at);
          return fileId === null || by === null || at === null
            ? []
            : [{ fileId, by, at }];
        })
      : null,
    conflicts: Array.isArray(state.conflicts)
      ? objects(state.conflicts).map(conflict).filter(present)
      : null,
    readingBy:
      isObject(state.readingBy) &&
      typeof state.readingBy.askedAt === "string" &&
      typeof state.readingBy.run === "string"
        ? {
            askedAt: state.readingBy.askedAt,
            run: state.readingBy.run,
            at: text(state.readingBy.at),
          }
        : null,
    version: number(state.version) ?? 0,
    fits: objects(state.fits).map(fit).filter(present),
    english:
      isObject(state.english) &&
      typeof state.english.from === "string" &&
      typeof state.english.basis === "string" &&
      typeof state.english.at === "string"
        ? {
            from: state.english.from,
            title: text(state.english.title),
            summary: text(state.english.summary),
            basis: state.english.basis,
            at: state.english.at,
          }
        : null,
    pastAwards: objects(state.pastAwards).map(pastAward).filter(present),
    changes: objects(state.changes).map(change).filter(present),
    setByPerson: strings(state.setByPerson),
  };
}
