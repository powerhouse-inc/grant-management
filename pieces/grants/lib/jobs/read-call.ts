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
 *
 * A new reading keeps what people built on (ADR 0032): an item or a date
 * the call holds stays while the funder's words for it are still there, or
 * while the part that holds them wasn't read; a model's new wording of an
 * unchanged item is no change. Only the run that holds the claim writes,
 * and every way a run can end lets go of the request.
 */
import { z } from "zod";
import { quoteIsOnPage } from "../../../../editors/grant-management/kit/rules/quote-is-on-page.js";
import { needsBrowser } from "../../../../editors/grant-management/kit/files/unfilled-page.js";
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
  type FileToRead,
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

/** A number the model may write as text, such as "20000". */
const Num = z.union([
  z.number(),
  z
    .string()
    .trim()
    .regex(/^-?\d+(\.\d+)?$/)
    .transform(Number),
]);

const QuotedNumber = z.object({ value: Num, ...from });

/** A detail that may be missing. A value of the wrong shape is dropped, not the item or the answer. */
const maybe = <T extends z.ZodType>(detail: T) => detail.nullish().catch(null);

/** A list in which an item of the wrong shape becomes null, so one bad item doesn't lose the rest. */
const listOf = <T extends z.ZodType>(item: T) =>
  z.array(item.nullable().catch(null));

const AI_RULES = ["NOT_STATED", "ALLOWED", "DISCLOSE", "BANNED"] as const;

/** A company's size, as a company's SIZE fact gives it. */
const SIZES = ["MICRO", "SMALL", "MEDIUM", "LARGE"] as const;
type Size = (typeof SIZES)[number];

/** The highest rate a call allows for one company size. */
const SizeRate = z.object({ size: z.enum(SIZES), value: z.number(), ...from });

const FactDate = z.object({
  kind: z.enum(["OPENS", "CUT_OFF", "RESULT"]),
  day: z.string(),
  time: maybe(z.string()),
  timeZone: maybe(z.string()),
  ...from,
});
type FactDate = z.infer<typeof FactDate>;

/**
 * The details of a call. The rule on AI must be there: an answer without
 * one isn't an answer to this ask. Every other detail of the wrong shape is
 * dropped on its own, as an item's details are, so one sloppy value doesn't
 * lose the answer (ADR 0032).
 */
const Facts = z.object({
  aiRule: z.object({
    rule: z
      .string()
      .transform((rule) => rule.trim().toUpperCase())
      .pipe(z.enum(AI_RULES)),
    from: maybe(z.string()),
    page: maybe(Page),
    words: maybe(z.string()),
  }),
  title: maybe(z.string()),
  funder: maybe(z.string()),
  programme: maybe(z.string()),
  summary: maybe(z.string()),
  languages: maybe(listOf(z.string())),
  rolling: maybe(z.boolean()),
  currency: maybe(z.string()),
  amountMin: maybe(QuotedNumber),
  amountMax: maybe(QuotedNumber),
  fundingRate: maybe(QuotedNumber),
  /** One entry per size. An entry of the wrong shape is dropped, and a list of the wrong shape is none. */
  fundingRatesBySize: z
    .array(SizeRate.nullable().catch(null))
    .nullish()
    .catch(null),
  threshold: maybe(QuotedNumber),
  /** A date of the wrong shape, such as one of a kind we don't know, is dropped. */
  dates: maybe(listOf(FactDate)),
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

const Items = z.object({
  conditions: listOf(Condition),
  requirements: listOf(Requirement),
  criteria: listOf(Criterion),
});

export type ReadCallResult = {
  skipped?: "NO_CALL" | "NOT_ASKED" | "FILES_NOT_READY" | "ALREADY_READING";
  /**
   * Why the reading ended without items. TAKEN_OVER: another run read the
   * call while this one asked, so this one wrote nothing more.
   */
  stopped?:
    | StopReason
    | "NOTHING_TO_READ"
    | "NEEDS_BROWSER"
    | "NO_ITEMS"
    | "REFUSED"
    | "TAKEN_OVER";
  /** READ, FAILED, or NOT_READ when the reading will be tried again. A call read before stays READ. */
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
  /** The first quotes thrown away, of details, dates or items, and why. */
  missed?: MissedQuote[];
  /** How many dates the reading gave whose quotes were on their pages. */
  dates?: number;
  /** Items the call held that this reading didn't give, kept because their words are still there or weren't read. */
  keptHeld?: number;
  /** How many points about what the funder wants were kept. Missing when no part gave an answer. */
  points?: number;
  /** Writes of details or dates the call refused; the reading went on without them. */
  refused?: string[];
  refresh: Refreshed;
};

/**
 * A file has arrived when we hold a copy of it and the files processor has
 * reported on it, and failed when it has a problem. A copy a person uploaded
 * waits for its pages: until then the reading would leave it out.
 */
const settled = (file: CallFile) =>
  file.problem != null ||
  (file.copy != null && (file.pages != null || file.copiedAt != null));

/** How long a fetch of the files may run before a reading stops waiting for it (ADR 0015). */
const FETCH_LASTS_MS = 3600 * 1000;

const keyOfFile = (fileId: string) => `file:${fileId}`;

/** The id of the file a block key names, when it is a file of this call. */
function fileIdOf(
  key: string | null | undefined,
  files: CallFile[],
): string | null {
  return files.find((file) => keyOfFile(file.id) === key)?.id ?? null;
}

const SOURCE = `"words" are the exact words, in the call's language, "from" the key of their block and "page" its page.`;

const POINT_KINDS = [
  "AIM",
  "FUNDED",
  "NOT_FUNDED",
  "HOW_DECIDED",
  "PAST_WINNER",
  "TECHNOLOGY",
] as const;

/** What the funder wants is on its own page and in its guides, which come first. */
const POINTS_PARTS_MOST = 2;

/** The most points of one kind a call keeps, so a long call stays readable. */
const POINTS_OF_A_KIND = 8;

const Points = z.object({
  points: listOf(
    z.object({ kind: z.enum(POINT_KINDS), text: z.string().min(1), ...from }),
  ),
});

/** Which part of the call an ask reads. */
type Part = { index: number; count: number };

/** What an ask of one part of several says about it. Nothing when the call is one part. */
function partLine({ index, count }: Part, only: string): string[] {
  return count === 1
    ? []
    : [`The material is part ${index + 1} of ${count} of the call. ${only}`];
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
      "Read a funder's call for applications.",
      ...partLine(
        part,
        "Answer from this part only: NOT_STATED, null or an empty list for what it doesn't say.",
      ),
      `${SOURCE} Null for what the call doesn't say.`,
      `"aiRule": {"rule", "from", "page", "words"}, on using AI to write an application: BANNED, DISCLOSE (allowed, but must be declared), ALLOWED or NOT_STATED.`,
      `"title", "funder", "programme": as the call gives them.`,
      `"summary": two or three English sentences on who can apply and what is funded.`,
      `"languages": two-letter codes an application may be written in. "rolling": true when open with no deadline. "currency": its three-letter code.`,
      `"amountMin", "amountMax" (what one application can receive), "fundingRate" (the percentage paid: 70 for 70%), "threshold" (points needed to pass): each {"value", "from", "page", "words"}.`,
      `"fundingRatesBySize": only when the rate depends on company size, and "fundingRate" is then null. The highest rate, one entry per size: {"size", "value", "from", "page", "words"}. "size" is MICRO, SMALL, MEDIUM or LARGE. Words that cover several sizes give an entry for each.`,
      `"dates": each {"kind", "day", "time", "timeZone", "from", "page", "words"}. "kind" is OPENS, CUT_OFF (a deadline) or RESULT. "day" is YYYY-MM-DD, "time" HH:MM or null, "timeZone" the funder's, such as Europe/Vienna.`,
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
        fundingRatesBySize: (answer.fundingRatesBySize ?? []).filter(
          (each) => kept(each) !== null,
        ),
        threshold: kept(answer.threshold),
        dates: (answer.dates ?? []).filter(
          (date) => date !== null && kept(date) !== null,
        ),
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
      "List all that a funder's call asks of an applicant, also where running text only says who or what it is for. Add nothing.",
      ...partLine(
        part,
        "List only the items in this part, with empty lists when it has none.",
      ),
      `Every item has "number", as the call prints it, such as "4.2.5", or 1, 2, 3 in each list when it prints none, and its text in the call's language. ${SOURCE}`,
      `"conditions", what the applicant must be or have: {"number", "text", "appliesTo", "checkedBy", "group", "test", "from", "page", "words"}. "appliesTo" is EVERYONE, LEAD or PARTNER. "checkedBy" is REGISTER, DECLARATION, DOCUMENT or FUNDER_RECORDS. "group" is a name shared by calls that exclude each other, or null.`,
      `"test" is for a plain test of one fact, else null: {"fact", "year", "op", "values"}. "fact" is COUNTRY, REGION, LEGAL_FORM, REGISTERED_ON, MAIN_ACTIVITY, SIZE, EMPLOYEES, TURNOVER, BALANCE_SHEET_TOTAL, SHARE_CAPITAL, RESEARCH_STAFF or EARLIER_AWARD. "op" is ONE_OF, NONE_OF, AT_LEAST, AT_MOST or BETWEEN. "values" are texts: a day as YYYY-MM-DD, a size as MICRO, SMALL, MEDIUM or LARGE, a country as two capital letters.`,
      `"requirements", what the applicant must send: {"number", "text", "kind", "mandatory", "form", "limit", "limitUnit", "copies", "maxAgeDays", "formats", "from", "page", "words"}. "kind" is ANSWER, DOCUMENT, DECLARATION or BUDGET. "form" is the key of the block with the funder's form, or null. "limitUnit" is CHARACTERS, WORDS or PAGES. "formats" are file types such as "pdf".`,
      `"criteria", what the funder scores or weighs: {"number", "name", "maxPoints", "threshold", "from", "page", "words"}.`,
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

/** The third ask: what the funder wants, which no numbered item says. */
async function askPoints(
  ports: Ports,
  call: Doc<CallState>,
  material: Material[],
  part: Part,
) {
  return askModel(ports, {
    purpose: "READ_CALL",
    about: call.id,
    instructions: [
      `Say what this funder wants: {"points": [{"kind", "text", "from", "page", "words"}]}.`,
      ...partLine(part, "Give only what this part says."),
      `"kind" is AIM (what it wants to change, and for whom), FUNDED or NOT_FUNDED (work, projects or costs it does or doesn't pay for), HOW_DECIDED (who chooses, in which steps, on what), PAST_WINNER (a project it funded and what it does) or TECHNOLOGY (its product, network or tool a project must or should work with).`,
      `"text" is one plain English sentence that says no more than the words do. At most 8 of a kind, the most telling first. From a bare list of winners, say what kinds of project won in one point and name them in others.`,
      `Leave out slogans, praise, who may apply and what to send. ${SOURCE}`,
    ].join("\n"),
    material,
    shape: Points,
    checkQuotes: (answer, onPage) => ({
      points: answer.points.map((point) =>
        point !== null &&
        onPage({ key: point.from, page: point.page, words: point.words })
          ? point
          : null,
      ),
    }),
  });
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
 * One rule on AI from every part's. A proven rule wins, the strictest
 * first, so a proven ban in any part wins. A ban no part proves is a
 * model's guess: it loses to a rule another part proves, and stands only
 * when no part proves any rule (ADR 0032). Any other rule no part proves
 * is no rule.
 */
function mergeAiRule(rules: AiRuleAnswer[], files: CallFile[]): AiRuleAnswer {
  const proven = (rule: AiRuleAnswer) =>
    rule.words != null &&
    rule.words !== "" &&
    fileIdOf(rule.from, files) !== null;
  for (const strictness of BY_STRICTNESS) {
    const found = rules.find(
      (rule) => rule.rule === strictness && proven(rule),
    );
    if (found !== undefined) return found;
  }
  return rules.some((rule) => rule.rule === "BANNED")
    ? { rule: "BANNED" }
    : { rule: "NOT_STATED" };
}

/** The quoted numbers of the details, which a part proves with its words. */
const QUOTED = ["amountMin", "amountMax", "fundingRate", "threshold"] as const;

type Quoted = z.infer<typeof QuotedNumber>;

/** A detail two parts gave different proven values for: the first part's, and the others once each. */
type Conflict = {
  /** A quoted detail, or the rate for one size, such as fundingRatesBySize.SMALL. */
  field: (typeof QUOTED)[number] | `fundingRatesBySize.${Size}`;
  kept: Quoted;
  others: Quoted[];
};

/** The first of the proven values, and the other values once each, in the parts' order. */
function firstAndOthers(given: Quoted[]): {
  first: Quoted | null;
  others: Quoted[];
} {
  return {
    first: given.at(0) ?? null,
    others: given.filter(
      (each, index) =>
        each.value !== given[0].value &&
        given.findIndex((other) => other.value === each.value) === index,
    ),
  };
}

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
      const { first: kept, others } = firstAndOthers(given);
      if (kept !== null && others.length > 0) {
        conflicts.push({ field, kept, others });
      }
      return [field, kept];
    }),
  ) as Pick<FactsAnswer, (typeof QUOTED)[number]>;
  // Each size on its own, as a detail of its own: the first proven rate wins.
  const fundingRatesBySize = SIZES.flatMap((size) => {
    const given = answers.flatMap((answer) =>
      (answer.fundingRatesBySize ?? []).filter(
        (each): each is z.infer<typeof SizeRate> => each?.size === size,
      ),
    );
    const { first: kept, others } = firstAndOthers(given);
    if (kept === null) return [];
    if (others.length > 0) {
      conflicts.push({ field: `fundingRatesBySize.${size}`, kept, others });
    }
    return [{ ...kept, size }];
  });
  const seen = new Set<string>();
  const dates = answers
    .flatMap((answer) => (answer.dates ?? []).filter(present))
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
      fundingRatesBySize,
      dates,
    },
    conflicts,
  };
}

/** Stops that hold for every part, so the parts after one aren't asked. */
const ENDS_THE_READING: readonly StopReason[] = [
  "SPENDING_LIMIT",
  "MODEL_REFUSED",
  // The adapter already tried three times: the next part would wait as long.
  "MODEL_FAILED",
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

/** The amounts the call holds, and which of them a person set. */
type HeldAmounts = Pick<CallState, "amountMin" | "amountMax" | "setByPerson">;

/**
 * The details worth storing. A value that can't be right is left out: a
 * lowest amount above the highest, and an amount that would cross the one
 * the call keeps, which the call would refuse (ADR 0032).
 */
function detailsOf(answer: FactsAnswer, held: HeldAmounts) {
  const text = (value: string | null | undefined) => value?.trim() || undefined;
  const amount = (quoted: { value: number } | null | undefined) =>
    quoted != null && Number.isFinite(quoted.value) && quoted.value >= 0
      ? quoted.value
      : undefined;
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
  // As the call sees it: a person's amount stays, and a missing one is left alone.
  const sets = (field: "amountMin" | "amountMax", value: number | undefined) =>
    value !== undefined && !held.setByPerson.includes(field);
  const lowest = sets("amountMin", amountMin) ? amountMin : held.amountMin;
  const highest = sets("amountMax", amountMax) ? amountMax : held.amountMax;
  if (lowest != null && highest != null && lowest > highest) {
    if (sets("amountMin", amountMin)) amountMin = undefined;
    if (sets("amountMax", amountMax)) amountMax = undefined;
  }
  const rate = amount(answer.fundingRate);
  const languages = (answer.languages ?? [])
    .filter(present)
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

/** A rate for a company size as the call keeps it (ADR 0031). */
type CallSizeRate = NonNullable<
  Parameters<typeof GrantCall.actions.recordReading>[0]["fundingRatesBySize"]
>[number];

/** The rates by size worth storing: one per size, a rate from 0 to 100, from a file of the call. */
function ratesOf(answer: FactsAnswer, files: CallFile[]): CallSizeRate[] {
  return (answer.fundingRatesBySize ?? []).flatMap((each) => {
    const fileId = each === null ? null : fileIdOf(each.from, files);
    if (each === null || fileId === null) return [];
    if (!(each.value >= 0 && each.value <= 100)) return [];
    return [
      {
        size: each.size,
        rate: each.value,
        source: { fileId, page: each.page ?? null, words: each.words },
      },
    ];
  });
}

/**
 * The rates this reading gives, and each rate the call holds for a size it
 * doesn't give while its words are still in the call's text: a re-reading
 * that misses a rate takes nothing away, as with items (ADR 0032). A rate
 * whose file wasn't loaded stays, because nothing shows its words are gone.
 */
function ratesWithHeld(
  read: CallSizeRate[],
  held: readonly CallSizeRate[] | null | undefined,
  loaded: readonly FileToRead[],
): CallSizeRate[] {
  const kept = (held ?? []).filter((rate) => {
    if (read.some((each) => each.size === rate.size)) return false;
    const file = loaded.find((each) => each.id === rate.source.fileId);
    return (
      file === undefined || quoteIsOnPage(rate.source.words, null, file.pages)
    );
  });
  return [
    ...read,
    ...kept.map(({ size, rate, source }) => ({
      size,
      rate,
      source: {
        fileId: source.fileId,
        page: source.page ?? null,
        words: source.words,
      },
    })),
  ];
}

/** The points worth storing: once each, a bounded number of each kind, in the parts' order. */
function pointsOf(
  given: NonNullable<z.infer<typeof Points>["points"][number]>[],
  files: CallFile[],
) {
  const seen = new Set<string>();
  const taken = new Map<string, number>();
  return given.flatMap(({ kind, text, from: key, page, words }) => {
    const fileId = fileIdOf(key, files);
    const same = `${kind}|${plain(text)}`;
    const count = taken.get(kind) ?? 0;
    if (fileId === null || seen.has(same) || count >= POINTS_OF_A_KIND)
      return [];
    seen.add(same);
    taken.set(kind, count + 1);
    return [{ kind, text, source: { fileId, page: page ?? null, words } }];
  });
}

/**
 * The disagreements the call keeps. One whose kept value isn't stored, such
 * as a lowest amount above the highest, is left out: nothing was kept.
 */
function conflictsToKeep(
  conflicts: Conflict[],
  details: ReturnType<typeof detailsOf>,
  rates: CallSizeRate[],
  files: CallFile[],
): CallConflict[] {
  const stored = (field: Conflict["field"]) =>
    field.startsWith("fundingRatesBySize.")
      ? rates.find((each) => `fundingRatesBySize.${each.size}` === field)?.rate
      : details[field as (typeof QUOTED)[number]];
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
      stored(field) !== kept.value ||
      keptValue === null ||
      otherValues.length === 0
    ) {
      return [];
    }
    return [{ field, kept: keptValue, others: otherValues }];
  });
}

/** A day as YYYY-MM-DD that the calendar has: not 30 February. */
function isRealDay(day: string): boolean {
  if (!isDay(day)) return false;
  const time = Date.parse(midnightUtc(day));
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(day);
}

function datesOf(answer: FactsAnswer, files: CallFile[]): WantedDate[] {
  return (answer.dates ?? []).filter(present).flatMap((date: FactDate) => {
    const fileId = fileIdOf(date.from, files);
    if (!isRealDay(date.day) || fileId === null) return [];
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

/** A quote as the call keeps it. */
type QuoteHeld = { fileId: string; page?: number | null; words: string };

/** What the reading can tell about the funder's words, from the pages it loaded. */
type Words = {
  /** The words are on the page the quote names, as a reading checks a quote. */
  onItsPage: (source: QuoteHeld) => boolean;
  /**
   * The call no longer has them: their file was read whole this time, and
   * the words are on none of its pages. A quote without words goes only
   * when every file was read whole.
   */
  gone: (source: QuoteHeld | null | undefined) => boolean;
};

/**
 * What the funder's words still say, after a pass of the reading.
 * @param answered which parts gave their answer in that pass
 * @param everyFile whether every file of the call was loaded
 */
function wordsAfter(
  loaded: FileToRead[],
  parts: PartFile[][],
  answered: readonly boolean[],
  everyFile: boolean,
): Words {
  const notWhole = new Set(
    leftOutAfter(loaded, parts, answered).map((each) => each.fileId),
  );
  const fileOf = (id: string) => loaded.find((file) => file.id === id);
  return {
    onItsPage: (source) => {
      const file = fileOf(source.fileId);
      return (
        file !== undefined &&
        quoteIsOnPage(source.words, source.page, file.pages)
      );
    },
    gone: (source) => {
      if (source == null) return everyFile && notWhole.size === 0;
      const file = fileOf(source.fileId);
      // Page numbers move when a file is split again, so any page will do.
      return (
        file !== undefined &&
        !notWhole.has(file.id) &&
        !quoteIsOnPage(source.words, null, file.pages)
      );
    },
  };
}

/** Whether two quotes are the same words, as a quote is checked against its page. */
const sameWords = (a: string, b: string) =>
  quoteIsOnPage(a, null, [b]) && quoteIsOnPage(b, null, [a]);

/** An item the call holds: its number, its marks and its quote. */
type Held = {
  number: string;
  corrected: boolean;
  gone: boolean;
  source: QuoteHeld;
};

/**
 * One list of the reading, brought up against what the call holds, so a
 * thin or reworded reading doesn't take away what people built on (ADR
 * 0032):
 * - An item the call holds under the same number stays as it is when its
 *   words are still on its page and the reading quotes the same words or
 *   gives the same text. A model's new wording is no change.
 * - Otherwise an item the call holds under another number, which the reading doesn't
 *   use, and which quotes the same words in the same file, is this item:
 *   a model numbers a call's items its own way from one reading to the
 *   next. It stays as it is, under the number people know.
 * - An item the call holds that the reading lacks stays, unless its file
 *   was read whole and its words are gone from it, or another item of the
 *   list quotes the same words, which makes it the same item twice.
 * A person's items and items already gone are left to the reducer.
 * @returns what to record, and how many held items the reading lacked and kept
 */
function againstHeld<
  Item extends { number: string; source: QuoteHeld },
  H extends Held,
>(
  read: Item[],
  held: H[],
  asRead: (item: H) => Item,
  textOf: (item: Item) => string,
  words: Words,
): { items: Item[]; keptHeld: number } {
  const ours = held.filter((item) => !item.corrected && !item.gone);
  const quotesAlike = (a: QuoteHeld, b: QuoteHeld) =>
    a.fileId === b.fileId && sameWords(a.words, b.words);
  const readNumbers = new Set(read.map((item) => item.number));
  const renumbered = new Set<H>();
  const items = read.map((item) => {
    const before = ours.find((each) => each.number === item.number);
    if (before !== undefined && words.onItsPage(before.source)) {
      const was = asRead(before);
      if (
        sameWords(was.source.words, item.source.words) ||
        plain(textOf(was)) === plain(textOf(item))
      ) {
        return was;
      }
    }
    const same = ours.find(
      (each) =>
        each.number !== item.number &&
        !readNumbers.has(each.number) &&
        !renumbered.has(each) &&
        quotesAlike(each.source, item.source),
    );
    if (same === undefined) return item;
    renumbered.add(same);
    return asRead(same);
  });
  const numbers = new Set(items.map((item) => item.number));
  const kept = ours.filter(
    (item) =>
      !numbers.has(item.number) &&
      !items.some((each) => quotesAlike(each.source, item.source)) &&
      !words.gone(item.source),
  );
  return { items: [...items, ...kept.map(asRead)], keptHeld: kept.length };
}

type Recorded = Parameters<typeof GrantCall.actions.recordReading>[0];

/** A condition the call holds, as a reading gives it. */
const conditionAsRead = (
  held: CallState["conditions"][number],
): Recorded["conditions"][number] => ({
  id: held.id,
  number: held.number,
  text: held.text,
  appliesTo: held.appliesTo,
  checkedBy: held.checkedBy,
  group: held.group ?? undefined,
  test: held.test ?? undefined,
  source: held.source,
});

/** A required item the call holds, as a reading gives it. */
const requirementAsRead = (
  held: CallState["requirements"][number],
): Recorded["requirements"][number] => ({
  id: held.id,
  number: held.number,
  text: held.text,
  kind: held.kind,
  mandatory: held.mandatory,
  formFileId: held.formFileId ?? undefined,
  limit: held.limit ?? undefined,
  limitUnit: held.limitUnit ?? undefined,
  copies: held.copies ?? undefined,
  maxAgeDays: held.maxAgeDays ?? undefined,
  formats: [...held.formats],
  source: held.source,
});

/** A criterion the call holds, as a reading gives it. */
const criterionAsRead = (
  held: CallState["criteria"][number],
): Recorded["criteria"][number] => ({
  id: held.id,
  number: held.number,
  name: held.name,
  maxPoints: held.maxPoints ?? undefined,
  threshold: held.threshold ?? undefined,
  source: held.source,
});

const NONE: Refreshed = { refreshed: [], failed: [] };

export async function readCall(
  ports: Ports,
  callId: string,
  /** The workflow run, so a second run for the same request stops before the model. */
  runId: string = ports.ids.next(),
): Promise<ReadCallResult> {
  const call = await read(ports, TYPES.call, callId);
  if (call === null)
    return { skipped: "NO_CALL", items: 0, dropped: 0, refresh: NONE };
  const { files, readAskedAt, fetchWaitsFor, fetchAskedAt } = call.state;
  if (readAskedAt == null) {
    return { skipped: "NOT_ASKED", items: 0, dropped: 0, refresh: NONE };
  }
  const now = ports.clock.now();
  // A fetch that is still running may bring a newer text, so the reading
  // waits for it. One an hour old won't answer any more (ADR 0015).
  const fetching =
    fetchWaitsFor.length > 0 &&
    !(
      fetchAskedAt != null &&
      Date.parse(now) - Date.parse(fetchAskedAt) >= FETCH_LASTS_MS
    );
  if (fetching || !files.every(settled)) {
    return { skipped: "FILES_NOT_READY", items: 0, dropped: 0, refresh: NONE };
  }

  const run = (...actions: CallAction[]) =>
    write(ports, { do: "RUN", on: call, actions });
  // A file's arrival and the request can each start a run; the first to
  // claim reads. A claim an hour old was left by a run that has ended.
  try {
    await run(
      GrantCall.actions.startReading({
        askedAt: readAskedAt,
        run: runId,
        at: now,
      }),
    );
  } catch (error) {
    if (!(error instanceof WriteRejected)) throw error;
    return { skipped: "ALREADY_READING", items: 0, dropped: 0, refresh: NONE };
  }
  try {
    return await readClaimed(ports, call, readAskedAt, runId);
  } catch (error) {
    // Whatever stopped it, the claim and the request don't stay open, and
    // the call says the reading failed (ADR 0032). The step still fails,
    // so its run says what went wrong.
    try {
      await run(
        GrantCall.actions.failReading({
          tryAgain: false,
          why: "JOB_FAILED",
          askedAt: readAskedAt,
          run: runId,
        }),
      );
    } catch {
      // The error that stopped the reading is the one to report.
    }
    throw error;
  }
}

/** The reading itself, once this run holds the claim on the request. */
async function readClaimed(
  ports: Ports,
  call: Doc<CallState>,
  readAskedAt: string,
  runId: string,
): Promise<ReadCallResult> {
  const { files, sourceId } = call.state;
  const run = (...actions: CallAction[]) =>
    write(ports, { do: "RUN", on: call, actions });
  const refresh = () =>
    refreshWhere(ports, (application) => application.state.callId === call.id);
  /** The files this reading sends only in part, or not at all. Known once the pages are loaded. */
  let leftOut: LeftOut[] | undefined;
  /** The details its parts disagreed on. Known once the details are merged. */
  let conflicts: CallConflict[] | undefined;
  /** The funding rates by company size. Known once the details are merged. */
  let fundingRatesBySize: CallSizeRate[] | undefined;
  /** The writes of details or dates the call refused. */
  const refused: string[] = [];
  /** Ends a reading that gave no items. With `tryAgain` a call not read goes back to not read. */
  const fail = async (
    stopped: NonNullable<ReadCallResult["stopped"]>,
    more: Partial<ReadCallResult> = {},
  ): Promise<ReadCallResult> => {
    // Our limit, our model account or the model service stopped it, not the
    // call, so it's read again later: a call not read goes back to not read,
    // and on a read call the request stays open (ADR 0032).
    const tryAgain =
      stopped === "SPENDING_LIMIT" ||
      stopped === "MODEL_REFUSED" ||
      stopped === "MODEL_FAILED";
    await run(
      GrantCall.actions.failReading({
        tryAgain,
        why: stopped,
        askedAt: readAskedAt,
        leftOut,
        conflicts,
        fundingRatesBySize,
        run: runId,
      }),
    );
    return {
      stopped,
      // A call read before keeps that reading, and the reason beside it.
      reading:
        call.state.reading === "READ"
          ? "READ"
          : tryAgain
            ? "NOT_READ"
            : "FAILED",
      items: 0,
      dropped: 0,
      ...(leftOut === undefined ? {} : { leftOut }),
      ...(refused.length > 0 ? { refused } : {}),
      ...more,
      refresh: await refresh(),
    };
  };
  /** The call as it is now, or null when another run took the request over. */
  const stillOurs = async () => {
    const now = await read(ports, TYPES.call, call.id);
    return now?.state.readingBy?.run === runId ? now : null;
  };
  const takenOver = (more: Partial<ReadCallResult> = {}): ReadCallResult => ({
    stopped: "TAKEN_OVER",
    items: 0,
    dropped: 0,
    ...more,
    refresh: NONE,
  });
  /** Writes details or dates; one the call refuses is left out, and the reading goes on. */
  const tolerated = async (type: string, actions: CallAction[]) => {
    if (actions.length === 0) return;
    try {
      await run(...actions);
    } catch (error) {
      if (!(error instanceof WriteRejected)) throw error;
      refused.push(type);
    }
  };

  const readable = files.filter(
    (file) => file.copy != null && (file.pages ?? 0) > 0,
  );
  if (readable.length === 0)
    return fail(
      files.some((file) => needsBrowser(file.problem, []))
        ? "NEEDS_BROWSER"
        : "NOTHING_TO_READ",
    );
  const loaded: FileToRead[] = [];
  for (const file of readable) {
    loaded.push({
      id: file.id,
      name: file.name,
      url: file.url,
      pages: await ports.pages.read(call.id, file.id, file.pages ?? 0),
    });
  }
  // A page that only a browser fills isn't the call's text: asking a model about it finds nothing.
  if (
    loaded.every((file, index) =>
      needsBrowser(readable[index].problem, file.pages),
    )
  )
    return fail("NEEDS_BROWSER");
  const everyFile = loaded.length === files.length;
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
  // Another run may have read the call while this one asked: then this
  // one's answer is the older, and it stores nothing (ADR 0032).
  const afterFacts = await stillOurs();
  if (afterFacts === null) return takenOver();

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

  const { summary, ...details } = detailsOf(facts.answer, afterFacts.state);
  const wantedDates = datesOf(facts.answer, files);
  // Nothing proves a summary by itself. While nothing else was found it may only
  // say that the text says nothing, which isn't written over a call.
  const isAboutCall =
    proven ||
    wantedDates.length > 0 ||
    details.amountMin !== undefined ||
    details.amountMax !== undefined ||
    details.fundingRate !== undefined;
  fundingRatesBySize = ratesWithHeld(
    ratesOf(facts.answer, files),
    afterFacts.state.fundingRatesBySize,
    loaded,
  );
  conflicts = conflictsToKeep(
    facts.conflicts,
    details,
    fundingRatesBySize,
    files,
  );
  const first =
    isAboutCall && summary !== undefined ? { ...details, summary } : details;
  if (Object.keys(first).length > 0) {
    await tolerated("SET_CALL_DETAILS", [
      GrantCall.actions.setCallDetails(first),
    ]);
  }
  const source =
    sourceId == null ? null : await read(ports, TYPES.source, sourceId);
  const role =
    source?.state.reader === PORTAL_READER ? READING_OF_PORTAL_CALL : READING;
  // A date the answer left out goes only when the call no longer gives it.
  const factWords = wordsAfter(
    loaded,
    plan.parts,
    factsPass.answered.map((each) => each !== null),
    everyFile,
  );
  const dates = planDates(
    afterFacts.state.dates,
    wantedDates,
    role,
    () => ports.ids.next(),
    (date) => factWords.gone(date.source),
  );
  await tolerated(
    "SET_CALL_DATE",
    dates.set.map((date) => GrantCall.actions.setCallDate(date)),
  );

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
  // What a run threw away is kept in its result, so a thin reading explains itself.
  const missedOf = (items: { missed: MissedQuote[] }[]) =>
    [...factsAnswered, ...items].flatMap((each) => each.missed).slice(0, 3);
  const parts = {
    dates: wantedDates.length,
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
      missed: missedOf(answered),
      ...parts,
    });
  }

  // What the funder wants helps judge and write, but a reading stands without it.
  const pointsPass = await askEachPart(
    Math.min(itemsPass.endedAt, POINTS_PARTS_MOST),
    (index) =>
      askPoints(ports, call, materialOf(plan.parts[index]), { index, count }),
  ).catch(() => null);
  const pointsAnswered = pointsPass?.answered.filter(present) ?? [];
  const points =
    pointsAnswered.length === 0
      ? undefined
      : pointsOf(
          pointsAnswered.flatMap((each) => each.answer.points.filter(present)),
          files,
        );

  const beforeRecord = await stillOurs();
  if (beforeRecord === null) {
    return takenOver({ aiRule, dropped, ...counts, ...parts });
  }
  if (!isAboutCall && summary !== undefined)
    await tolerated("SET_CALL_DETAILS", [
      GrantCall.actions.setCallDetails({ summary }),
    ]);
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
  const itemWords = wordsAfter(loaded, plan.parts, partRead, everyFile);
  const held = beforeRecord.state;
  const toRecord = {
    conditions: againstHeld(
      conditions.map((item) => ({
        id: ports.ids.next(),
        number: item.number.trim(),
        text: item.text,
        appliesTo: item.appliesTo,
        checkedBy: item.checkedBy,
        group: item.group?.trim() || undefined,
        test: item.test ?? undefined,
        source: sourceOf(item),
      })),
      held.conditions,
      conditionAsRead,
      (item) => item.text,
      itemWords,
    ),
    requirements: againstHeld(
      requirements.map((item) => ({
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
      held.requirements,
      requirementAsRead,
      (item) => item.text,
      itemWords,
    ),
    criteria: againstHeld(
      criteria.map((item) => ({
        id: ports.ids.next(),
        number: item.number.trim(),
        name: item.name,
        maxPoints: item.maxPoints ?? undefined,
        threshold: item.threshold ?? undefined,
        source: sourceOf(item),
      })),
      held.criteria,
      criterionAsRead,
      (item) => item.name,
      itemWords,
    ),
  };
  const keptHeld =
    toRecord.conditions.keptHeld +
    toRecord.requirements.keptHeld +
    toRecord.criteria.keptHeld;
  try {
    await run(
      GrantCall.actions.recordReading({
        conditions: toRecord.conditions.items,
        requirements: toRecord.requirements.items,
        criteria: toRecord.criteria.items,
        readWith: answered[0].model,
        askedAt: readAskedAt,
        leftOut,
        conflicts,
        fundingRatesBySize,
        points,
        run: runId,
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
    ...(points === undefined ? {} : { points: points.length }),
    keptHeld,
    ...(refused.length > 0 ? { refused } : {}),
    ...(dropped > 0 ? { missed: missedOf(answered) } : {}),
    refresh: await refresh(),
  };
}
