/**
 * Read call: turns a call's files into its rule on AI, its details and
 * dates, and its numbered conditions, required items and criteria. It
 * starts on `REQUEST_READING` and on `SET_FILE_COPY`, and stops unless a
 * reading is asked for and every file has arrived or failed.
 *
 * The rule on AI is asked for and stored first, before the long reading, so
 * no job judges a call before its ban is known. Anything whose quoted words
 * aren't on the page it names is dropped.
 *
 * A call longer than one ask is read in parts (ADR 0030): the details of
 * every part first, merged, then the items of every part, merged once per
 * number and text. A part whose answer is cut short is left out; a stop
 * that holds for every part, such as the monthly limit, ends the reading
 * with what the parts before it gave.
 */
import { z } from "zod";
import { GrantCall } from "../../../../document-models/grant-call/index.js";
import {
  askModel,
  type Material,
  type MissedQuote,
  type OnPage,
  type StopReason,
} from "../ask-model.js";
import {
  READING,
  READING_OF_PORTAL_CALL,
  planDates,
  type WantedDate,
} from "../dates.js";
import {
  leftOutAfter,
  planReading,
  type LeftOut,
  type PartFile,
} from "../call-material.js";
import { TYPES, read, type CallState } from "../documents.js";
import type { Doc, Ports } from "../ports.js";
import { refreshWhere, type Refreshed } from "../refresh.js";
import { instantIn, isDay, isTime, isZone, midnightUtc } from "../time.js";
import { WriteRejected, write } from "../write.js";

type CallFile = CallState["files"][number];
type CallAction = ReturnType<
  (typeof GrantCall.actions)[keyof typeof GrantCall.actions]
>;

/** The reader whose source lists the call's dates itself. */
const PORTAL_READER = "EU_PORTAL";

/** Where words were copied from: the block's key, the page, the words. */
/** Text the model may write as a number, such as an item's number 3 or a test's value 50. */
const Text = z
  .union([z.string(), z.number()])
  .transform((value) => String(value));

/** A page the model may write as "2". */
const Page = z
  .union([z.number(), z.string().regex(/^\d+$/)])
  .transform(Number)
  .pipe(z.number().int());

const from = {
  from: z.string(),
  page: Page.nullish(),
  words: z.string().min(1),
};

const QuotedNumber = z.object({ value: z.number(), ...from });

/** A detail of an item that may be missing. A value of the wrong shape is dropped, not the item. */
const maybe = <T extends z.ZodType>(detail: T) => detail.nullish().catch(null);

const AI_RULES = ["NOT_STATED", "ALLOWED", "DISCLOSE", "BANNED"] as const;

const Facts = z.object({
  aiRule: z.object({
    rule: z.enum(AI_RULES),
    from: z.string().nullish(),
    page: z.number().int().nullish(),
    words: z.string().nullish(),
  }),
  title: z.string().nullish(),
  funder: z.string().nullish(),
  programme: z.string().nullish(),
  summary: z.string().nullish(),
  languages: z.array(z.string()).nullish(),
  rolling: z.boolean().nullish(),
  currency: z.string().nullish(),
  amountMin: QuotedNumber.nullish(),
  amountMax: QuotedNumber.nullish(),
  fundingRate: QuotedNumber.nullish(),
  threshold: QuotedNumber.nullish(),
  dates: z.array(
    z.object({
      kind: z.enum(["OPENS", "CUT_OFF", "RESULT"]),
      day: z.string(),
      time: z.string().nullish(),
      timeZone: z.string().nullish(),
      ...from,
    }),
  ),
});

const Condition = z.object({
  number: Text.pipe(z.string().min(1)),
  text: z.string().min(1),
  appliesTo: z.enum(["EVERYONE", "LEAD", "PARTNER"]),
  checkedBy: z.enum(["REGISTER", "DECLARATION", "DOCUMENT", "FUNDER_RECORDS"]),
  group: maybe(z.string()),
  test: maybe(
    z.object({
      fact: z.enum([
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
      ]),
      year: z.number().int().nullish(),
      op: z.enum(["ONE_OF", "NONE_OF", "AT_LEAST", "AT_MOST", "BETWEEN"]),
      values: z.array(Text),
    }),
  ),
  ...from,
});

const Requirement = z.object({
  number: Text.pipe(z.string().min(1)),
  text: z.string().min(1),
  kind: z.enum(["ANSWER", "DOCUMENT", "DECLARATION", "BUDGET"]),
  mandatory: z.boolean(),
  /** The key of the block that holds the funder's own form for this item. */
  form: maybe(z.string()),
  limit: maybe(z.number().int().positive()),
  limitUnit: maybe(z.enum(["CHARACTERS", "WORDS", "PAGES"])),
  copies: maybe(z.number().int().positive()),
  maxAgeDays: maybe(z.number().int().positive()),
  formats: maybe(z.array(z.string())),
  ...from,
});

const Criterion = z.object({
  number: Text.pipe(z.string().min(1)),
  name: z.string().min(1),
  maxPoints: maybe(z.number()),
  threshold: maybe(z.number()),
  ...from,
});

/** A list in which an item of the wrong shape becomes null, so one bad item doesn't lose the rest. */
const listOf = <T extends z.ZodType>(item: T) =>
  z.array(item.nullable().catch(null));

const Items = z.object({
  conditions: listOf(Condition),
  requirements: listOf(Requirement),
  criteria: listOf(Criterion),
});

export type ReadCallResult = {
  skipped?: "NO_CALL" | "NOT_ASKED" | "FILES_NOT_READY" | "ALREADY_READING";
  /** Why the reading ended without items. */
  stopped?: StopReason | "NOTHING_TO_READ" | "NO_ITEMS" | "REFUSED";
  /** READ, FAILED, or NOT_READ when the reading will be tried again. */
  reading?: CallState["reading"];
  aiRule?: (typeof AI_RULES)[number];
  items: number;
  /** What the model gave that wasn't kept: the sum of the three counts below. */
  dropped: number;
  /** Quotes, of details, dates or items, whose words weren't on the page they named. */
  notOnPage?: number;
  /** Items of the wrong shape, such as a condition without text. */
  wrongShape?: number;
  /** Items with a number another item of their list already had. */
  repeated?: number;
  /** The files the reading didn't read whole: they didn't fit, or their part wasn't read. */
  leftOut?: LeftOut[];
  /** How many parts the call was read in: one when it fits in one ask. */
  parts?: number;
  /** How many of those parts gave their items. */
  partsRead?: number;
  /** What stopped the reading before its last part, such as the monthly limit. */
  stoppedEarly?: StopReason;
  /** The details on which two parts gave different proven values. The first part's stands, and the call keeps each disagreement. */
  conflicts?: string[];
  /** When no item was kept: the first quotes thrown away, and why. */
  missed?: MissedQuote[];
  refresh: Refreshed;
};

/** A file has arrived when we hold a copy of it, and failed when it has a problem. */
const settled = (file: CallFile) => file.problem != null || file.copy != null;

const keyOfFile = (fileId: string) => `file:${fileId}`;

/** The id of the file a block key names, when it is a file of this call. */
function fileIdOf(
  key: string | null | undefined,
  files: CallFile[],
): string | null {
  return files.find((file) => keyOfFile(file.id) === key)?.id ?? null;
}

const FILE_KEYS = `"from" is the key of the block the words are in, "page" its page, and "words" the exact words, copied as they are, in the language of the call.`;

/** Which part of the call an ask reads. */
type Part = { index: number; count: number };

/** What an ask of one part of several says about it. Nothing when the call is one part. */
function partLine({ index, count }: Part, only: string): string[] {
  return count === 1
    ? []
    : [
        `The material is part ${index + 1} of ${count} of the call's files, which are read one part at a time. ${only}`,
      ];
}

/** The first ask: the rule on AI, the details and the dates. */
async function askFacts(
  ports: Ports,
  call: Doc<CallState>,
  material: Material[],
  part: Part,
) {
  return askModel(ports, {
    purpose: "READ_CALL",
    about: call.id,
    instructions: [
      "The material is a funder's call for applications. Read it and answer with one JSON object.",
      ...partLine(
        part,
        "Answer from this part only: give NOT_STATED, null or an empty list for what it doesn't say.",
      ),
      `"aiRule": what the funder says about using AI to write an application. {"rule", "from", "page", "words"}. "rule" is BANNED when it forbids AI, DISCLOSE when AI is allowed but must be declared, ALLOWED when it is allowed without that, and NOT_STATED when the call says nothing about it. For any rule but NOT_STATED, quote the words that say so. ${FILE_KEYS}`,
      `"title", "funder", "programme" (the series the call belongs to): as the call gives them, or null.`,
      `"summary": two or three sentences in English about who can apply and what is funded.`,
      `"languages": the languages an application may be written in, as two-letter codes. "rolling": true when the call is open all year with no deadline.`,
      `"currency": the three-letter code of the currency of the amounts.`,
      `"amountMin", "amountMax" (the least and most one application can receive), "fundingRate" (the share of costs the funder pays, as a percentage: 70 for 70%), "threshold" (the points needed to pass): each {"value", "from", "page", "words"}, or null when the call doesn't say.`,
      `"dates": every date the call gives for opening (OPENS), for a deadline (CUT_OFF) and for results (RESULT). Each {"kind", "day", "time", "timeZone", "from", "page", "words"}. "day" is YYYY-MM-DD. "time" is HH:MM on a 24-hour clock, or null when the call gives a day without a time. "timeZone" is the funder's zone, such as Europe/Vienna.`,
    ].join("\n"),
    material,
    shape: Facts,
    checkQuotes: (answer, onPage) => {
      const kept = <
        T extends { from: string; page?: number | null; words: string },
      >(
        quoted: T | null | undefined,
      ) =>
        quoted != null &&
        onPage({ key: quoted.from, page: quoted.page, words: quoted.words })
          ? quoted
          : null;
      const { rule, from: key, page, words } = answer.aiRule;
      const proven =
        key != null &&
        words != null &&
        words !== "" &&
        onPage({ key, page, words });
      return {
        ...answer,
        aiRule: proven ? answer.aiRule : { rule },
        amountMin: kept(answer.amountMin),
        amountMax: kept(answer.amountMax),
        fundingRate: kept(answer.fundingRate),
        threshold: kept(answer.threshold),
        dates: answer.dates.filter((date) => kept(date) !== null),
      };
    },
  });
}

/** The second ask: the numbered items. `wrongShape` counts the items the shape check threw away. */
async function askItems(
  ports: Ports,
  call: Doc<CallState>,
  material: Material[],
  part: Part,
) {
  let wrongShape = 0;
  const onItsPage =
    (onPage: OnPage) =>
    <T extends { from: string; page?: number | null; words: string }>(
      items: (T | null)[],
    ) =>
      items.map((item) =>
        item !== null &&
        onPage({ key: item.from, page: item.page, words: item.words })
          ? item
          : null,
      );
  const asked = await askModel(ports, {
    purpose: "READ_CALL",
    about: call.id,
    instructions: [
      "The material is a funder's call for applications. List what it asks of an applicant, as one JSON object with three lists. Leave nothing out and add nothing.",
      ...partLine(
        part,
        "List only the items in this part, with empty lists when it has none.",
      ),
      `Every item has "number" (as printed in the call, such as "4.2.5"; if the call prints none, number the items of a list 1, 2, 3), and its source: ${FILE_KEYS} Write each item's text in the language of the call.`,
      `"conditions": what the applicant must be or have. {"number", "text", "appliesTo", "checkedBy", "group", "test", "from", "page", "words"}. "appliesTo" is EVERYONE, LEAD or PARTNER. "checkedBy" is how the funder checks it: REGISTER, DECLARATION, DOCUMENT or FUNDER_RECORDS. "group" is a name shared by calls that exclude each other, or null.`,
      `"test" is null unless the condition is a plain test of one fact. Then it is {"fact", "year", "op", "values"}: "fact" is COUNTRY, REGION, LEGAL_FORM, REGISTERED_ON, MAIN_ACTIVITY, SIZE, EMPLOYEES, TURNOVER, BALANCE_SHEET_TOTAL, SHARE_CAPITAL, RESEARCH_STAFF or EARLIER_AWARD; "op" is ONE_OF, NONE_OF, AT_LEAST, AT_MOST or BETWEEN; "values" are texts, with a day as YYYY-MM-DD, a size as MICRO, SMALL, MEDIUM or LARGE, and a country as two capital letters.`,
      `"requirements": what the applicant must send. {"number", "text", "kind", "mandatory", "form", "limit", "limitUnit", "copies", "maxAgeDays", "formats", "from", "page", "words"}. "kind" is ANSWER, DOCUMENT, DECLARATION or BUDGET. "form" is the key of the block that holds the funder's own form for it, or null. "limitUnit" is CHARACTERS, WORDS or PAGES. "formats" are file types such as "pdf".`,
      `"criteria": what the funder scores. {"number", "name", "maxPoints", "threshold", "from", "page", "words"}.`,
    ].join("\n"),
    material,
    shape: Items,
    checkQuotes: (answer, onPage) => {
      const check = onItsPage(onPage);
      wrongShape = [
        ...answer.conditions,
        ...answer.requirements,
        ...answer.criteria,
      ].filter((item) => item === null).length;
      return {
        conditions: check(answer.conditions),
        requirements: check(answer.requirements),
        criteria: check(answer.criteria),
      };
    },
  });
  return { ...asked, wrongShape };
}

/** A text to compare two items by: lower case, single spaces, no closing stop. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.;:]$/, "");

/**
 * The items of every part, the first of each number. An item a later part
 * repeats under another number, with the same text, is left out too: a
 * call's explanations often say again what the call says. Within one part
 * only the number counts, as two items of one list may share a text.
 * @param sameAs what makes two items of the list the same
 */
function onceEach<T extends { number: string }>(
  parts: (T | null)[][],
  sameAs: (item: T) => string,
): T[] {
  const numbers = new Set<string>();
  const earlier = new Set<string>();
  const kept: T[] = [];
  for (const items of parts) {
    const these: string[] = [];
    for (const item of items) {
      if (item === null) continue;
      const number = item.number.trim();
      if (numbers.has(number) || earlier.has(sameAs(item))) continue;
      numbers.add(number);
      these.push(sameAs(item));
      kept.push(item);
    }
    for (const each of these) earlier.add(each);
  }
  return kept;
}

type FactsAnswer = z.infer<typeof Facts>;
type AiRuleAnswer = FactsAnswer["aiRule"];

/** The strictness of a rule a part proves: a ban before a duty to say so before a permission. */
const BY_STRICTNESS = ["BANNED", "DISCLOSE", "ALLOWED"] as const;

/**
 * One rule on AI from every part's. A ban in any part wins, with its quote
 * when a part proved it, because a ban holds even without proof. Otherwise
 * a proven rule beats a part that says nothing, the strictest first. A rule
 * no part proves is no rule.
 */
function mergeAiRule(rules: AiRuleAnswer[], files: CallFile[]): AiRuleAnswer {
  const proven = (rule: AiRuleAnswer) =>
    rule.words != null &&
    rule.words !== "" &&
    fileIdOf(rule.from, files) !== null;
  const bans = rules.filter((rule) => rule.rule === "BANNED");
  if (bans.length > 0) return bans.find(proven) ?? bans[0];
  for (const strictness of BY_STRICTNESS) {
    const found = rules.find(
      (rule) => rule.rule === strictness && proven(rule),
    );
    if (found !== undefined) return found;
  }
  return { rule: "NOT_STATED" };
}

/** The quoted numbers of the details, which a part proves with its words. */
const QUOTED = ["amountMin", "amountMax", "fundingRate", "threshold"] as const;

type Quoted = z.infer<typeof QuotedNumber>;

/** A detail two parts gave different proven values for: the first part's, and the others once each. */
type Conflict = {
  field: (typeof QUOTED)[number];
  kept: Quoted;
  others: Quoted[];
};

/** A disagreement as the call keeps it (ADR 0030). */
type CallConflict = NonNullable<
  Parameters<typeof GrantCall.actions.recordReading>[0]["conflicts"]
>[number];

/**
 * One answer from every part's details, in the parts' order. The call's
 * own page and its guides come first, so for each detail the first part
 * that gives one wins. A proven value beats none, and a later part's other
 * proven value is a conflict: the first stands, and the call keeps the
 * others, once each, so a person can check them.
 * Dates are all kept, once each.
 */
function mergeFacts(
  answers: FactsAnswer[],
  files: CallFile[],
): { answer: FactsAnswer; conflicts: Conflict[] } {
  const first = <T>(values: (T | null | undefined)[]) =>
    values.find(
      (value) =>
        value != null &&
        value !== "" &&
        !(Array.isArray(value) && value.length === 0),
    ) ?? null;
  const conflicts: Conflict[] = [];
  const quoted = Object.fromEntries(
    QUOTED.map((field) => {
      const given = answers.flatMap((answer) => answer[field] ?? []);
      const others = given.filter(
        (each, index) =>
          each.value !== given[0].value &&
          given.findIndex((other) => other.value === each.value) === index,
      );
      if (others.length > 0) conflicts.push({ field, kept: given[0], others });
      return [field, given.at(0) ?? null];
    }),
  ) as Pick<FactsAnswer, (typeof QUOTED)[number]>;
  const seen = new Set<string>();
  const dates = answers
    .flatMap((answer) => answer.dates)
    .filter((date) => {
      const key = `${date.kind}|${date.day}|${date.time ?? ""}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return {
    answer: {
      aiRule: mergeAiRule(
        answers.map((answer) => answer.aiRule),
        files,
      ),
      title: first(answers.map((answer) => answer.title)),
      funder: first(answers.map((answer) => answer.funder)),
      programme: first(answers.map((answer) => answer.programme)),
      summary: first(answers.map((answer) => answer.summary)),
      languages: first(answers.map((answer) => answer.languages)),
      rolling: first(answers.map((answer) => answer.rolling)),
      currency: first(answers.map((answer) => answer.currency)),
      ...quoted,
      dates,
    },
    conflicts,
  };
}

/** Stops that hold for every part, so the parts after one aren't asked. */
const ENDS_THE_READING: readonly StopReason[] = [
  "SPENDING_LIMIT",
  "MODEL_REFUSED",
  "NOT_READABLE",
  "AI_RULE",
  "SAME_MODEL",
];

type Stopped = { ok: false; stopped: StopReason };

/**
 * Asks each part in turn. A part whose answer is bad, or that quotes a kept
 * text, is skipped and the next is asked; a stop that holds for every part
 * ends the asking.
 */
async function askEachPart<R extends { ok: true } | Stopped>(
  count: number,
  ask: (index: number) => Promise<R>,
): Promise<{
  /** Each part's answer, or null when it gave none or wasn't asked. */
  answered: (Extract<R, { ok: true }> | null)[];
  /** Why the first part that gave no answer gave none. */
  first: StopReason | null;
  /** The stop that ended the asking before the last part. */
  ended: StopReason | null;
  /** The part that stop came at, or the number of parts. */
  endedAt: number;
}> {
  const isAnswer = (asked: R): asked is Extract<R, { ok: true }> => asked.ok;
  const answered: (Extract<R, { ok: true }> | null)[] = [];
  let first: StopReason | null = null;
  for (let index = 0; index < count; index += 1) {
    const asked = await ask(index);
    if (isAnswer(asked)) {
      answered.push(asked);
      continue;
    }
    const { stopped } = asked as Stopped;
    answered.push(null);
    first ??= stopped;
    if (ENDS_THE_READING.includes(stopped)) {
      return { answered, first, ended: stopped, endedAt: index };
    }
  }
  return { answered, first, ended: null, endedAt: count };
}

const present = <T>(value: T | null): value is T => value !== null;

/** The details worth storing. A value that can't be right is left out. */
function detailsOf(answer: FactsAnswer) {
  const text = (value: string | null | undefined) => value?.trim() || undefined;
  const amount = (quoted: { value: number } | null | undefined) =>
    quoted != null && quoted.value >= 0 ? quoted.value : undefined;
  let amountMin = amount(answer.amountMin);
  let amountMax = amount(answer.amountMax);
  if (
    amountMin !== undefined &&
    amountMax !== undefined &&
    amountMin > amountMax
  ) {
    amountMin = undefined;
    amountMax = undefined;
  }
  const rate = amount(answer.fundingRate);
  const languages = (answer.languages ?? [])
    .map((language) => language.trim().toLowerCase())
    .filter(Boolean);
  const currency = text(answer.currency)?.toUpperCase();
  const details = {
    title: text(answer.title),
    funder: text(answer.funder),
    programme: text(answer.programme),
    summary: text(answer.summary),
    languages: languages.length > 0 ? languages : undefined,
    rolling: answer.rolling ?? undefined,
    currency:
      currency !== undefined && /^[A-Z]{3}$/.test(currency)
        ? currency
        : undefined,
    amountMin,
    amountMax,
    fundingRate: rate !== undefined && rate <= 100 ? rate : undefined,
    threshold: amount(answer.threshold),
  };
  return Object.fromEntries(
    Object.entries(details).filter(([, value]) => value !== undefined),
  ) as Partial<typeof details>;
}

/**
 * The disagreements the call keeps. One whose kept value isn't stored, such
 * as a lowest amount above the highest, is left out: nothing was kept.
 */
function conflictsToKeep(
  conflicts: Conflict[],
  details: ReturnType<typeof detailsOf>,
  files: CallFile[],
): CallConflict[] {
  const valueOf = (quoted: Quoted): CallConflict["kept"] | null => {
    const fileId = fileIdOf(quoted.from, files);
    if (fileId === null) return null;
    return {
      value: quoted.value,
      source: { fileId, page: quoted.page ?? null, words: quoted.words },
    };
  };
  return conflicts.flatMap(({ field, kept, others }) => {
    const keptValue = valueOf(kept);
    const otherValues = others.map(valueOf).filter(present);
    if (
      details[field] !== kept.value ||
      keptValue === null ||
      otherValues.length === 0
    ) {
      return [];
    }
    return [{ field, kept: keptValue, others: otherValues }];
  });
}

function datesOf(answer: FactsAnswer, files: CallFile[]): WantedDate[] {
  return answer.dates.flatMap((date) => {
    const fileId = fileIdOf(date.from, files);
    if (!isDay(date.day) || fileId === null) return [];
    const zone =
      date.timeZone != null && isZone(date.timeZone) ? date.timeZone : null;
    const timed = zone !== null && date.time != null && isTime(date.time);
    return [
      {
        kind: date.kind,
        // Without a time, or without a zone to read it in, only the day is known.
        at: timed
          ? instantIn(date.day, date.time ?? "", zone)
          : midnightUtc(date.day),
        timeKnown: timed,
        timeZone: zone ?? "UTC",
        source: { fileId, page: date.page ?? null, words: date.words },
      },
    ];
  });
}

export async function readCall(
  ports: Ports,
  callId: string,
  /** The workflow run, so a second run for the same request stops before the model. */
  runId: string = ports.ids.next(),
): Promise<ReadCallResult> {
  const none: Refreshed = { refreshed: [], failed: [] };
  const call = await read(ports, TYPES.call, callId);
  if (call === null)
    return { skipped: "NO_CALL", items: 0, dropped: 0, refresh: none };
  const { files, readAskedAt, sourceId, fetchWaitsFor } = call.state;
  if (readAskedAt == null) {
    return { skipped: "NOT_ASKED", items: 0, dropped: 0, refresh: none };
  }
  // A fetch that is still running may bring a newer text, so the reading waits for it.
  if (fetchWaitsFor.length > 0 || !files.every(settled)) {
    return { skipped: "FILES_NOT_READY", items: 0, dropped: 0, refresh: none };
  }

  const run = (...actions: CallAction[]) =>
    write(ports, { do: "RUN", on: call, actions });
  const refresh = () =>
    refreshWhere(ports, (application) => application.state.callId === call.id);
  /** The files this reading sends only in part, or not at all. Known once the pages are loaded. */
  let leftOut: LeftOut[] | undefined;
  /** The details its parts disagreed on. Known once the details are merged. */
  let conflicts: CallConflict[] | undefined;
  /** Ends a reading that gave no items. With `tryAgain` the call goes back to not read. */
  const fail = async (
    stopped: NonNullable<ReadCallResult["stopped"]>,
    more: Partial<ReadCallResult> = {},
  ): Promise<ReadCallResult> => {
    // Our limit or our model account stopped it, not the call, so it's read again later.
    const tryAgain =
      stopped === "SPENDING_LIMIT" || stopped === "MODEL_REFUSED";
    await run(
      GrantCall.actions.failReading({
        tryAgain,
        why: stopped,
        askedAt: readAskedAt,
        leftOut,
        conflicts,
      }),
    );
    return {
      stopped,
      reading: tryAgain ? "NOT_READ" : "FAILED",
      items: 0,
      dropped: 0,
      ...(leftOut === undefined ? {} : { leftOut }),
      ...more,
      refresh: await refresh(),
    };
  };

  // A file's arrival and the request can each start a run; the first to claim reads.
  try {
    await run(
      GrantCall.actions.startReading({ askedAt: readAskedAt, run: runId }),
    );
  } catch (error) {
    if (!(error instanceof WriteRejected)) throw error;
    return { skipped: "ALREADY_READING", items: 0, dropped: 0, refresh: none };
  }

  const readable = files.filter(
    (file) => file.copy != null && (file.pages ?? 0) > 0,
  );
  if (readable.length === 0) return fail("NOTHING_TO_READ");
  const loaded = [];
  for (const file of readable) {
    loaded.push({
      id: file.id,
      name: file.name,
      url: file.url,
      pages: await ports.pages.read(call.id, file.id, file.pages ?? 0),
    });
  }
  // A reading asks in bounded parts, the call's own page and guides first (ADR 0029, 0030).
  const plan = planReading(loaded, call.state.url);
  leftOut = plan.leftOut;
  if (plan.parts.length === 0) return fail("NOTHING_TO_READ");
  const count = plan.parts.length;
  const materialOf = (part: PartFile[]): Material[] =>
    part.map((file) => ({
      kind: "CALL_FILE",
      callId: call.id,
      fileId: file.id,
      name: file.name,
      firstPage: file.firstPage,
      pages: file.pages,
    }));

  const factsPass = await askEachPart(count, (index) =>
    askFacts(ports, call, materialOf(plan.parts[index]), { index, count }),
  );
  const factsAnswered = factsPass.answered.filter(present);
  if (factsAnswered.length === 0) {
    return fail(factsPass.first ?? "BAD_ANSWER");
  }
  const factsNotOnPage = factsAnswered.reduce(
    (sum, each) => sum + each.notOnPage,
    0,
  );
  const facts = mergeFacts(
    factsAnswered.map((each) => each.answer),
    files,
  );

  // The rule on AI goes in first, on its own, before anything else is stored.
  const { rule, from: ruleKey, page, words } = facts.answer.aiRule;
  const ruleFileId = fileIdOf(ruleKey, files);
  const proven = ruleFileId !== null && words != null;
  // A ban holds even when its quote can't be found. A permission without proof is no permission.
  const aiRule = proven || rule === "BANNED" ? rule : "NOT_STATED";
  await run(
    GrantCall.actions.setCallAiRule({
      rule: aiRule,
      source:
        proven && aiRule !== "NOT_STATED"
          ? { fileId: ruleFileId, page: page ?? null, words }
          : undefined,
    }),
  );

  const details = detailsOf(facts.answer);
  conflicts = conflictsToKeep(facts.conflicts, details, files);
  if (Object.keys(details).length > 0) {
    await run(GrantCall.actions.setCallDetails(details));
  }
  const source =
    sourceId == null ? null : await read(ports, TYPES.source, sourceId);
  const role =
    source?.state.reader === PORTAL_READER ? READING_OF_PORTAL_CALL : READING;
  const dates = planDates(
    call.state.dates,
    datesOf(facts.answer, files),
    role,
    () => ports.ids.next(),
  );
  await run(...dates.set.map((date) => GrantCall.actions.setCallDate(date)));

  // The parts from a stop that holds for every part on aren't asked for their items either.
  const itemsPass = await askEachPart(factsPass.endedAt, (index) =>
    askItems(ports, call, materialOf(plan.parts[index]), { index, count }),
  );
  const answered = itemsPass.answered.filter(present);
  if (answered.length === 0) {
    return fail(itemsPass.first ?? factsPass.first ?? "BAD_ANSWER", {
      aiRule,
      dropped: factsNotOnPage,
      notOnPage: factsNotOnPage,
    });
  }
  // A part counts as read when it gave its items.
  const partRead = plan.parts.map(
    (_, index) => itemsPass.answered[index] != null,
  );
  leftOut = leftOutAfter(loaded, plan.parts, partRead);
  const stoppedEarly = itemsPass.ended ?? factsPass.ended ?? undefined;

  const sum = (of: (each: (typeof answered)[number]) => number) =>
    answered.reduce((total, each) => total + of(each), 0);
  const given = sum(
    (each) =>
      each.answer.conditions.length +
      each.answer.requirements.length +
      each.answer.criteria.length,
  );
  const conditions = onceEach(
    answered.map((each) => each.answer.conditions),
    (item) => `${item.appliesTo}|${plain(item.text)}`,
  );
  const requirements = onceEach(
    answered.map((each) => each.answer.requirements),
    (item) => `${item.kind}|${plain(item.text)}`,
  );
  const criteria = onceEach(
    answered.map((each) => each.answer.criteria),
    (item) => plain(item.name),
  );
  const kept = conditions.length + requirements.length + criteria.length;
  const itemsWrongShape = sum((each) => each.wrongShape);
  const itemsNotOnPage = sum((each) => each.notOnPage);
  const counts = {
    notOnPage: factsNotOnPage + itemsNotOnPage,
    wrongShape: itemsWrongShape,
    repeated: given - kept - itemsWrongShape - itemsNotOnPage,
  };
  const parts = {
    parts: count,
    partsRead: partRead.filter(Boolean).length,
    ...(stoppedEarly === undefined ? {} : { stoppedEarly }),
    ...(facts.conflicts.length > 0
      ? { conflicts: facts.conflicts.map((each) => each.field) }
      : {}),
  };
  const dropped = counts.notOnPage + counts.wrongShape + counts.repeated;
  // A reading without a single item is no reading: a person enters the items instead.
  if (kept === 0) {
    return fail("NO_ITEMS", {
      aiRule,
      dropped,
      ...counts,
      missed: answered.flatMap((each) => each.missed).slice(0, 3),
      ...parts,
    });
  }

  const sourceOf = (item: {
    from: string;
    page?: number | null;
    words: string;
  }) => ({
    // The quote was found on a page of this file, so the file is one of the call's.
    fileId: fileIdOf(item.from, files) ?? "",
    page: item.page ?? null,
    words: item.words,
  });
  try {
    await run(
      GrantCall.actions.recordReading({
        conditions: conditions.map((item) => ({
          id: ports.ids.next(),
          number: item.number.trim(),
          text: item.text,
          appliesTo: item.appliesTo,
          checkedBy: item.checkedBy,
          group: item.group?.trim() || undefined,
          test: item.test ?? undefined,
          source: sourceOf(item),
        })),
        requirements: requirements.map((item) => ({
          id: ports.ids.next(),
          number: item.number.trim(),
          text: item.text,
          kind: item.kind,
          mandatory: item.mandatory,
          formFileId: fileIdOf(item.form, files) ?? undefined,
          limit: item.limit ?? undefined,
          limitUnit: item.limitUnit ?? undefined,
          copies: item.copies ?? undefined,
          maxAgeDays: item.maxAgeDays ?? undefined,
          formats: item.formats ?? [],
          source: sourceOf(item),
        })),
        criteria: criteria.map((item) => ({
          id: ports.ids.next(),
          number: item.number.trim(),
          name: item.name,
          maxPoints: item.maxPoints ?? undefined,
          threshold: item.threshold ?? undefined,
          source: sourceOf(item),
        })),
        readWith: answered[0].model,
        askedAt: readAskedAt,
        leftOut,
        conflicts,
      }),
    );
  } catch (error) {
    if (!(error instanceof WriteRejected)) throw error;
    return fail("REFUSED", { aiRule, dropped, ...counts, ...parts });
  }
  return {
    reading: "READ",
    aiRule,
    items: kept,
    dropped,
    ...counts,
    leftOut,
    ...parts,
    refresh: await refresh(),
  };
}
