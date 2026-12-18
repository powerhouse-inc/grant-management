/**
 * A person's corrections to our reading of a call: what the forms hold,
 * and the inputs of `correctDetails`, `correctDate`, `addDate`,
 * `correctItem` and `addItem` they turn into. A correction names only the
 * fields that changed, because a field a person set is left alone by every
 * later reading.
 */
import { COMPANY_SIZES } from "../../kit/rules/funding-rate.js";
import type { CompanySizeValue } from "../../kit/rules/funding-rate.js";
import { inZone } from "../../kit/rules/zones.js";
import { strings } from "../../ui/strings.js";
import type { GrantCall } from "document-models/grant-call";
import { isDayString } from "../dates.js";
import { readNumber } from "../numbers.js";
import type { NumberKind } from "../numbers.js";
import { fill } from "./text.js";
import type {
  CallDate,
  CallState,
  CallStatus,
  Condition,
  Criterion,
  DateKind,
  FactTest,
  ItemKind,
  Requirement,
} from "./types.js";

export type Built<T> = { ok: true; value: T } | { ok: false; message: string };

const built = <T>(value: T): Built<T> => ({ ok: true, value });
const refuse = (message: string): Built<never> => ({ ok: false, message });

const text = strings.call;

/** Whether the runtime knows a time zone by this name. */
export function isTimeZone(zone: string): boolean {
  if (zone.trim() === "") return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * The moment a clock in `zone` shows `day` and `time`. Null when either is
 * not a day or a time.
 */
export function instantInZone(
  day: string,
  time: string,
  zone: string,
): string | null {
  if (!isDayString(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  if (!isTimeZone(zone)) return null;
  const wanted = Date.parse(`${day}T${time}:00Z`);
  let instant = wanted;
  // Correct by the zone's offset, twice for a day on which the offset changes.
  for (let pass = 0; pass < 2; pass += 1) {
    const seen = inZone(instant, zone);
    instant -= Date.parse(`${seen.day}T${seen.time}:00Z`) - wanted;
  }
  return new Date(instant).toISOString();
}

export type DateForm = {
  kind: DateKind;
  /** YYYY-MM-DD, as the funder's calendar shows it. */
  day: string;
  timeKnown: boolean;
  /** HH:MM on the funder's clock. Ignored when the time is not known. */
  time: string;
  timeZone: string;
  gone: boolean;
  /** The file of the call the funder's words about the date are in. */
  quoteFileId: string;
  quotePage: string;
  /** The funder's words about the date. Empty when none are kept. */
  quoteWords: string;
};

type DateQuote = { fileId: string; page?: number; words: string };
type DateFields = Pick<CallDate, "kind" | "at" | "timeKnown" | "timeZone"> & {
  source?: DateQuote;
};

/** The form for a date the call holds, or an empty one for a new date. */
export function dateFormOf(
  date: CallDate | null,
  zone: string,
  firstFileId = "",
): DateForm {
  if (date === null) {
    return {
      kind: "CUT_OFF",
      day: "",
      timeKnown: false,
      time: "",
      timeZone: zone,
      gone: false,
      quoteFileId: firstFileId,
      quotePage: "",
      quoteWords: "",
    };
  }
  const shown = date.timeKnown ? inZone(date.at, date.timeZone) : null;
  return {
    kind: date.kind,
    day: shown?.day ?? date.at.slice(0, 10),
    timeKnown: date.timeKnown,
    time: shown?.time ?? "",
    timeZone: date.timeZone,
    gone: date.gone,
    quoteFileId: date.source?.fileId || firstFileId,
    quotePage: date.source?.page == null ? "" : String(date.source.page),
    quoteWords: date.source?.words ?? "",
  };
}

/** The funder's words a date rests on, from the form. Null when none are given. */
function dateQuote(form: DateForm): Built<DateQuote | null> {
  const words = form.quoteWords.trim();
  if (words === "") return built(null);
  if (form.quoteFileId === "") return refuse(text.formQuoteNeeded);
  const page = readNumber(form.quotePage, "WHOLE");
  if (!page.ok || page.value === 0) return refuse(text.formPageNeeded);
  return built({
    fileId: form.quoteFileId,
    words,
    ...(page.value === null ? {} : { page: page.value }),
  });
}

/** A date as the call stores it. A day without a time is stored as midnight UTC. */
export function dateFields(form: DateForm): Built<DateFields> {
  if (!isDayString(form.day)) return refuse(text.formDayNeeded);
  const zone = form.timeZone.trim();
  if (!isTimeZone(zone)) return refuse(text.formZoneNeeded);
  const quote = dateQuote(form);
  if (!quote.ok) return quote;
  const source = quote.value === null ? {} : { source: quote.value };
  if (!form.timeKnown) {
    return built({
      kind: form.kind,
      at: `${form.day}T00:00:00.000Z`,
      timeKnown: false,
      timeZone: zone,
      ...source,
    });
  }
  const at = instantInZone(form.day, form.time, zone);
  if (at === null) return refuse(text.formTimeNeeded);
  return built({
    kind: form.kind,
    at,
    timeKnown: true,
    timeZone: zone,
    ...source,
  });
}

type CallActions = (typeof GrantCall)["actions"];

/** The inputs of the call's own operations, so a correction is checked against the model. */
export type DateCorrection = Parameters<CallActions["correctDate"]>[0];
export type NewDate = Parameters<CallActions["addDate"]>[0];
export type DetailsCorrection = Parameters<CallActions["correctDetails"]>[0];
export type NewItem = Parameters<CallActions["addItem"]>[0];
export type ItemCorrection = Parameters<CallActions["correctItem"]>[0];

/** The changed fields of a date. Null when the form changes nothing. */
export function dateCorrection(
  held: CallDate,
  form: DateForm,
): Built<DateCorrection | null> {
  const fields = dateFields(form);
  if (!fields.ok) return fields;
  const next = fields.value;
  const correction: DateCorrection = { id: held.id };
  if (next.kind !== held.kind) correction.kind = next.kind;
  if (Date.parse(next.at) !== Date.parse(held.at)) correction.at = next.at;
  if (next.timeKnown !== held.timeKnown) correction.timeKnown = next.timeKnown;
  if (next.timeZone !== held.timeZone) correction.timeZone = next.timeZone;
  if (form.gone !== held.gone) correction.gone = form.gone;
  const was = held.source ?? null;
  const now = next.source ?? null;
  const sameQuote =
    was === null || now === null
      ? was === now
      : was.fileId === now.fileId &&
        was.words === now.words &&
        (was.page ?? null) === (now.page ?? null);
  // Emptied words take the quote away: null empties it on the call.
  if (!sameQuote) correction.source = now;
  return built(Object.keys(correction).length === 1 ? null : correction);
}

/**
 * A number from a form field: null when empty, undefined when it is no
 * number. Input that reads two ways gives its own refusal, so it is never
 * saved as the wrong one.
 */
function numberOf(
  value: string,
  kind: NumberKind,
): number | null | undefined | Ambiguous {
  const read = readNumber(value, kind);
  if (read.ok) return read.value;
  return read.problem === "AMBIGUOUS"
    ? { ambiguous: fill(text.formNumberAmbiguous, { typed: value.trim() }) }
    : undefined;
}

type Ambiguous = { ambiguous: string };

const isAmbiguous = (value: unknown): value is Ambiguous =>
  typeof value === "object" && value !== null && "ambiguous" in value;

const textOrNull = (value: string) =>
  value.trim() === "" ? null : value.trim();
const listOf = (value: string) =>
  value
    .split(/[,\n]/)
    .map((each) => each.trim())
    .filter((each) => each !== "");
const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((each, index) => each === b[index]);

export type DetailsForm = {
  title: string;
  funder: string;
  programme: string;
  url: string;
  summary: string;
  /** Language codes, separated by commas. */
  languages: string;
  status: CallStatus;
  rolling: boolean;
  amountMin: string;
  amountMax: string;
  currency: string;
  fundingRate: string;
  threshold: string;
  /** The highest rate for each company size, in %. Empty when the call sets none for it. */
  ratesBySize: Record<CompanySizeValue, string>;
  /** Where the call gives the rates by size, for a rate a person adds or changes. */
  ratesFileId: string;
  ratesPage: string;
  ratesWords: string;
};

/** The details a person can settle when the call's files disagree on them. */
export type SettledDetail =
  | "amountMin"
  | "amountMax"
  | "fundingRate"
  | "threshold"
  | "fundingRatesBySize";

/**
 * The detail a disagreement settles. A rate for one company size, such as
 * fundingRatesBySize.SMALL, is settled with all the rates by size.
 */
export function settledDetailOf(
  field: SettledDetail | `fundingRatesBySize.${CompanySizeValue}`,
): SettledDetail {
  return field.startsWith("fundingRatesBySize.")
    ? "fundingRatesBySize"
    : (field as SettledDetail);
}

type Details = Pick<
  CallState,
  | "title"
  | "funder"
  | "programme"
  | "url"
  | "summary"
  | "languages"
  | "status"
  | "rolling"
  | "amountMin"
  | "amountMax"
  | "currency"
  | "fundingRate"
  | "threshold"
  | "fundingRatesBySize"
  | "files"
>;

type SizeRate = NonNullable<CallState["fundingRatesBySize"]>[number];

const shown = (value: string | number | null | undefined) =>
  value == null ? "" : String(value);

export function detailsFormOf(call: Details): DetailsForm {
  return {
    title: shown(call.title),
    funder: shown(call.funder),
    programme: shown(call.programme),
    url: shown(call.url),
    summary: shown(call.summary),
    languages: call.languages.join(", "),
    status: call.status,
    rolling: call.rolling,
    amountMin: shown(call.amountMin),
    amountMax: shown(call.amountMax),
    currency: shown(call.currency),
    fundingRate: shown(call.fundingRate),
    threshold: shown(call.threshold),
    ...ratesFormOf(call),
  };
}

/** The rates by size in the form, with the first rate's quote to start a new one from. */
function ratesFormOf(
  call: Pick<Details, "fundingRatesBySize" | "files">,
): Pick<
  DetailsForm,
  "ratesBySize" | "ratesFileId" | "ratesPage" | "ratesWords"
> {
  const rates = call.fundingRatesBySize ?? [];
  const rateOf = (size: CompanySizeValue) =>
    shown(rates.find((each) => each.size === size)?.rate);
  const first = rates.at(0)?.source;
  return {
    ratesBySize: {
      MICRO: rateOf("MICRO"),
      SMALL: rateOf("SMALL"),
      MEDIUM: rateOf("MEDIUM"),
      LARGE: rateOf("LARGE"),
    },
    ratesFileId: first?.fileId ?? call.files.at(0)?.id ?? "",
    ratesPage: shown(first?.page),
    ratesWords: first?.words ?? "",
  };
}

/**
 * The rates by size a form holds, smallest size first. An unchanged rate
 * keeps its quote; a new or changed one takes the form's quote, which must
 * name a file and quote words.
 */
function ratesOfForm(
  held: readonly SizeRate[],
  form: DetailsForm,
): Built<SizeRate[]> {
  const rates: SizeRate[] = [];
  for (const size of COMPANY_SIZES) {
    const rate = numberOf(form.ratesBySize[size], "DECIMAL");
    if (isAmbiguous(rate)) return refuse(rate.ambiguous);
    if (rate === undefined || (rate !== null && rate > 100)) {
      return refuse(text.formRateNeeded);
    }
    if (rate === null) continue;
    const kept = held.find((each) => each.size === size && each.rate === rate);
    if (kept !== undefined) {
      rates.push(kept);
      continue;
    }
    const words = form.ratesWords.trim();
    if (words === "" || form.ratesFileId === "") {
      return refuse(text.formRatesQuoteNeeded);
    }
    const page = readNumber(form.ratesPage, "WHOLE");
    if (!page.ok || page.value === 0) return refuse(text.formPageNeeded);
    rates.push({
      size,
      rate,
      source: { fileId: form.ratesFileId, page: page.value, words },
    });
  }
  return built(rates);
}

const sameRates = (a: readonly SizeRate[], b: readonly SizeRate[]) =>
  a.length === b.length &&
  a.every(
    (each, index) =>
      each.size === b[index].size &&
      each.rate === b[index].rate &&
      each.source.fileId === b[index].source.fileId &&
      (each.source.page ?? null) === (b[index].source.page ?? null) &&
      each.source.words === b[index].source.words,
  );

function isWebLink(value: string): boolean {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

/**
 * The details a form changes. An emptied field becomes null, which empties
 * it on the call.
 * @param settle details to send even when unchanged, so the call marks them
 * as set by a person, such as one the call's files disagree on
 */
export function detailsCorrection(
  held: Details,
  form: DetailsForm,
  settle: readonly SettledDetail[] = [],
): Built<DetailsCorrection | null> {
  const correction: DetailsCorrection = {};

  for (const field of ["title", "funder", "programme", "summary"] as const) {
    const next = textOrNull(form[field]);
    if (next !== (held[field] ?? null)) correction[field] = next;
  }

  const url = textOrNull(form.url);
  if (url !== null && !isWebLink(url)) return refuse(text.formLinkNeeded);
  if (url !== (held.url ?? null)) correction.url = url;

  const currency = textOrNull(form.currency)?.toUpperCase() ?? null;
  if (currency !== null && !/^[A-Z]{3}$/.test(currency)) {
    return refuse(text.formCurrencyNeeded);
  }
  if (currency !== (held.currency ?? null)) correction.currency = currency;

  const amountMin = numberOf(form.amountMin, "AMOUNT");
  const amountMax = numberOf(form.amountMax, "AMOUNT");
  if (amountMin === undefined || amountMax === undefined) {
    return refuse(text.formAmountNeeded);
  }
  if (isAmbiguous(amountMin)) return refuse(amountMin.ambiguous);
  if (isAmbiguous(amountMax)) return refuse(amountMax.ambiguous);
  if (amountMin !== null && amountMax !== null && amountMin > amountMax) {
    return refuse(text.formRangeWrong);
  }
  const sends = (field: SettledDetail, unchanged: boolean) =>
    !unchanged || settle.includes(field);
  if (sends("amountMin", amountMin === (held.amountMin ?? null))) {
    correction.amountMin = amountMin;
  }
  if (sends("amountMax", amountMax === (held.amountMax ?? null))) {
    correction.amountMax = amountMax;
  }

  const fundingRate = numberOf(form.fundingRate, "DECIMAL");
  if (isAmbiguous(fundingRate)) return refuse(fundingRate.ambiguous);
  if (
    fundingRate === undefined ||
    (fundingRate !== null && fundingRate > 100)
  ) {
    return refuse(text.formRateNeeded);
  }
  if (sends("fundingRate", fundingRate === (held.fundingRate ?? null))) {
    correction.fundingRate = fundingRate;
  }

  const heldRates = held.fundingRatesBySize ?? [];
  const rates = ratesOfForm(heldRates, form);
  if (!rates.ok) return rates;
  if (sends("fundingRatesBySize", sameRates(rates.value, heldRates))) {
    correction.fundingRatesBySize = rates.value;
  }

  const threshold = numberOf(form.threshold, "DECIMAL");
  if (threshold === undefined) return refuse(text.formNumberNeeded);
  if (isAmbiguous(threshold)) return refuse(threshold.ambiguous);
  if (sends("threshold", threshold === (held.threshold ?? null))) {
    correction.threshold = threshold;
  }

  const languages = listOf(form.languages);
  if (!sameList(languages, held.languages)) correction.languages = languages;
  if (form.status !== held.status) correction.status = form.status;
  if (form.rolling !== held.rolling) correction.rolling = form.rolling;

  return built(Object.keys(correction).length === 0 ? null : correction);
}

export type ItemForm = {
  itemKind: ItemKind;
  number: string;
  /** The wording of a condition or a required item, or the name of a criterion. */
  text: string;
  quoteFileId: string;
  quotePage: string;
  quoteWords: string;
  gone: boolean;
  appliesTo: Condition["appliesTo"];
  checkedBy: Condition["checkedBy"];
  group: string;
  /** Empty when code can't decide the condition. */
  testFact: FactTest["fact"] | "";
  testOp: FactTest["op"];
  /** The values to compare with, separated by commas. */
  testValues: string;
  testYear: string;
  kind: Requirement["kind"];
  mandatory: boolean;
  /** The call file that is the funder's own form this requirement belongs in. */
  formFileId: string;
  limit: string;
  limitUnit: NonNullable<Requirement["limitUnit"]> | "";
  copies: string;
  maxAgeDays: string;
  /** File formats, separated by commas. */
  formats: string;
  maxPoints: string;
  threshold: string;
};

type AnyItem = Condition | Requirement | Criterion;

/** The form for an item the call holds, or an empty one for a new item of a kind. */
export function itemFormOf(
  itemKind: ItemKind,
  item: AnyItem | null,
  firstFileId: string,
): ItemForm {
  const condition =
    itemKind === "CONDITION" ? (item as Condition | null) : null;
  const requirement =
    itemKind === "REQUIREMENT" ? (item as Requirement | null) : null;
  const criterion =
    itemKind === "CRITERION" ? (item as Criterion | null) : null;
  return {
    itemKind,
    number: item?.number ?? "",
    text: criterion?.name ?? condition?.text ?? requirement?.text ?? "",
    quoteFileId: item?.source.fileId || firstFileId,
    quotePage: shown(item?.source.page),
    quoteWords: item?.source.words ?? "",
    gone: item?.gone ?? false,
    appliesTo: condition?.appliesTo ?? "EVERYONE",
    checkedBy: condition?.checkedBy ?? "DOCUMENT",
    group: condition?.group ?? "",
    testFact: condition?.test?.fact ?? "",
    testOp: condition?.test?.op ?? "ONE_OF",
    testValues: condition?.test?.values.join(", ") ?? "",
    testYear: shown(condition?.test?.year),
    kind: requirement?.kind ?? "ANSWER",
    mandatory: requirement?.mandatory ?? true,
    formFileId: requirement?.formFileId ?? "",
    limit: shown(requirement?.limit),
    limitUnit: requirement?.limitUnit ?? "",
    copies: shown(requirement?.copies),
    maxAgeDays: shown(requirement?.maxAgeDays),
    formats: requirement?.formats.join(", ") ?? "",
    maxPoints: shown(criterion?.maxPoints),
    threshold: shown(criterion?.threshold),
  };
}

type QuoteGiven = { fileId: string; page: number | null; words: string };
type TestGiven = {
  fact: FactTest["fact"];
  op: FactTest["op"];
  values: string[];
  year: number | null;
};

type Parsed = {
  number: string;
  text: string;
  source: QuoteGiven;
  test: TestGiven | null;
  limit: number | null;
  copies: number | null;
  maxAgeDays: number | null;
  maxPoints: number | null;
  threshold: number | null;
};

/** Reads and checks what every kind of item shares, and the numbers of each. */
function parse(form: ItemForm): Built<Parsed> {
  const number = form.number.trim();
  if (number === "") return refuse(text.formItemNumberNeeded);
  const wording = form.text.trim();
  if (wording === "") return refuse(text.formItemTextNeeded);
  const words = form.quoteWords.trim();
  // The reducer refuses an item without quoted words. Say so before sending.
  if (words === "" || form.quoteFileId === "") {
    return refuse(text.formQuoteNeeded);
  }
  const page = numberOf(form.quotePage, "WHOLE");
  if (page === undefined || page === 0 || isAmbiguous(page)) {
    return refuse(text.formPageNeeded);
  }

  const read = {
    limit: numberOf(form.limit, "WHOLE"),
    copies: numberOf(form.copies, "WHOLE"),
    maxAgeDays: numberOf(form.maxAgeDays, "WHOLE"),
    testYear: numberOf(form.testYear, "WHOLE"),
    maxPoints: numberOf(form.maxPoints, "DECIMAL"),
    threshold: numberOf(form.threshold, "DECIMAL"),
  };
  const unclear = Object.values(read).find(isAmbiguous);
  if (unclear) return refuse(unclear.ambiguous);
  const numbers: Record<keyof typeof read, number | null> = {
    limit: null,
    copies: null,
    maxAgeDays: null,
    testYear: null,
    maxPoints: null,
    threshold: null,
  };
  for (const [field, each] of Object.entries(read)) {
    if (each === undefined || isAmbiguous(each)) {
      return refuse(text.formNumberNeeded);
    }
    numbers[field as keyof typeof read] = each;
  }
  const whole = numbers;
  const { maxPoints, threshold } = numbers;

  let test: TestGiven | null = null;
  if (form.itemKind === "CONDITION" && form.testFact !== "") {
    const values = listOf(form.testValues);
    const wanted = form.testOp === "BETWEEN" ? 2 : 1;
    const listed = form.testOp === "ONE_OF" || form.testOp === "NONE_OF";
    if (listed ? values.length === 0 : values.length !== wanted) {
      return refuse(text.formTestValuesNeeded);
    }
    test = {
      fact: form.testFact,
      op: form.testOp,
      values,
      year: whole.testYear ?? null,
    };
  }

  return built({
    number,
    text: wording,
    source: { fileId: form.quoteFileId, page, words },
    test,
    limit: whole.limit ?? null,
    copies: whole.copies ?? null,
    maxAgeDays: whole.maxAgeDays ?? null,
    maxPoints,
    threshold,
  });
}

function conditionOf(form: ItemForm, parsed: Parsed) {
  return {
    number: parsed.number,
    text: parsed.text,
    appliesTo: form.appliesTo,
    test: parsed.test,
    checkedBy: form.checkedBy,
    group: textOrNull(form.group),
    source: parsed.source,
  };
}

function requirementOf(form: ItemForm, parsed: Parsed) {
  return {
    number: parsed.number,
    text: parsed.text,
    kind: form.kind,
    mandatory: form.mandatory,
    formFileId: textOrNull(form.formFileId),
    limit: parsed.limit,
    // A unit without a limit says nothing, so it is left out.
    limitUnit:
      parsed.limit === null || form.limitUnit === "" ? null : form.limitUnit,
    copies: parsed.copies,
    maxAgeDays: parsed.maxAgeDays,
    formats: listOf(form.formats),
    source: parsed.source,
  };
}

function criterionOf(parsed: Parsed) {
  return {
    number: parsed.number,
    name: parsed.text,
    maxPoints: parsed.maxPoints,
    threshold: parsed.threshold,
    source: parsed.source,
  };
}

const ITEM_NAMES: Record<ItemKind, string> = {
  CONDITION: text.itemCondition,
  REQUIREMENT: text.itemRequirement,
  CRITERION: text.itemCriterion,
};

/**
 * The refusal for a number another item of the same list carries, gone
 * items too, as the reducer counts them. Null when the number is free.
 * Said before sending, so the person never meets the reducer's own words.
 */
export function numberTaken(
  form: Pick<ItemForm, "itemKind" | "number">,
  lists: Pick<CallState, "conditions" | "requirements" | "criteria">,
  heldId: string | null,
): string | null {
  const list =
    form.itemKind === "CONDITION"
      ? lists.conditions
      : form.itemKind === "REQUIREMENT"
        ? lists.requirements
        : lists.criteria;
  const number = form.number.trim();
  const other = list.find(
    (item) => item.id !== heldId && item.number === number,
  );
  if (other === undefined) return null;
  return fill(other.gone ? text.formNumberTakenGone : text.formNumberTaken, {
    name: ITEM_NAMES[form.itemKind],
    number,
  });
}

/** The input of `addItem` for an item a person adds. */
export function newItem(form: ItemForm, id: string): Built<NewItem> {
  const parsed = parse(form);
  if (!parsed.ok) return parsed;
  if (form.itemKind === "CONDITION") {
    return built({ condition: { id, ...conditionOf(form, parsed.value) } });
  }
  if (form.itemKind === "REQUIREMENT") {
    return built({ requirement: { id, ...requirementOf(form, parsed.value) } });
  }
  return built({ criterion: { id, ...criterionOf(parsed.value) } });
}

function sameField(a: unknown, b: unknown): boolean {
  if (a == null || b == null) return a == null && b == null;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((each, i) => sameField(each, b[i]));
  }
  if (typeof a === "object" && typeof b === "object") {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((key) =>
      sameField(Reflect.get(a, key), Reflect.get(b, key)),
    );
  }
  return a === b;
}

/**
 * The input of `correctItem`: the item's id and only the fields the form
 * changed. Null when nothing changed.
 */
export function itemCorrection(
  held: AnyItem,
  form: ItemForm,
): Built<ItemCorrection | null> {
  const parsed = parse(form);
  if (!parsed.ok) return parsed;
  const next: Record<string, unknown> =
    form.itemKind === "CONDITION"
      ? conditionOf(form, parsed.value)
      : form.itemKind === "REQUIREMENT"
        ? requirementOf(form, parsed.value)
        : criterionOf(parsed.value);
  const changed: Record<string, unknown> = {};
  for (const [field, value] of Object.entries(next)) {
    if (!sameField(Reflect.get(held, field), value)) changed[field] = value;
  }
  if (form.gone !== held.gone) changed.gone = form.gone;
  if (Object.keys(changed).length === 0) return built(null);
  return built({ ...(changed as Partial<ItemCorrection>), id: held.id });
}
