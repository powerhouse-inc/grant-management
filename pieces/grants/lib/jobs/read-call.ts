/**
 * Read call: turns a call's files into its rule on AI, its details and
 * dates, and its numbered conditions, required items and criteria. It
 * starts on `REQUEST_READING` and on `SET_FILE_COPY`, and stops unless a
 * reading is asked for and every file has arrived or failed.
 *
 * The rule on AI is asked for and stored first, before the long reading, so
 * no job judges a call before its ban is known. Anything whose quoted words
 * aren't on the page it names is dropped.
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
  group: z.string().nullish(),
  test: z
    .object({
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
    })
    .nullish(),
  ...from,
});

const Requirement = z.object({
  number: Text.pipe(z.string().min(1)),
  text: z.string().min(1),
  kind: z.enum(["ANSWER", "DOCUMENT", "DECLARATION", "BUDGET"]),
  mandatory: z.boolean(),
  /** The key of the block that holds the funder's own form for this item. */
  form: z.string().nullish(),
  limit: z.number().int().positive().nullish(),
  limitUnit: z.enum(["CHARACTERS", "WORDS", "PAGES"]).nullish(),
  copies: z.number().int().positive().nullish(),
  maxAgeDays: z.number().int().positive().nullish(),
  formats: z.array(z.string()).nullish(),
  ...from,
});

const Criterion = z.object({
  number: Text.pipe(z.string().min(1)),
  name: z.string().min(1),
  maxPoints: z.number().nullish(),
  threshold: z.number().nullish(),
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
  /** What the model gave that wasn't kept: words not on the page, or the wrong shape. */
  dropped: number;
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

/** The first ask: the rule on AI, the details and the dates. */
async function askFacts(
  ports: Ports,
  call: Doc<CallState>,
  material: Material[],
) {
  return askModel(ports, {
    purpose: "READ_CALL",
    about: call.id,
    instructions: [
      "The material is a funder's call for applications. Read it and answer with one JSON object.",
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

/** The second ask: the numbered items. */
async function askItems(
  ports: Ports,
  call: Doc<CallState>,
  material: Material[],
) {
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
  return askModel(ports, {
    purpose: "READ_CALL",
    about: call.id,
    instructions: [
      "The material is a funder's call for applications. List what it asks of an applicant, as one JSON object with three lists. Leave nothing out and add nothing.",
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
      return {
        conditions: check(answer.conditions),
        requirements: check(answer.requirements),
        criteria: check(answer.criteria),
      };
    },
  });
}

/** The first item of each number: a repeated number would be refused. */
function oncePerNumber<T extends { number: string }>(items: (T | null)[]): T[] {
  const seen = new Set<string>();
  return items.flatMap((item) => {
    if (item === null || seen.has(item.number.trim())) return [];
    seen.add(item.number.trim());
    return [item];
  });
}

type FactsAnswer = z.infer<typeof Facts>;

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
  /** Ends a reading that gave no items. With `tryAgain` the call goes back to not read. */
  const fail = async (
    stopped: NonNullable<ReadCallResult["stopped"]>,
    more: Partial<ReadCallResult> = {},
  ): Promise<ReadCallResult> => {
    // Our limit or our model account stopped it, not the call, so it's read again later.
    const tryAgain =
      stopped === "SPENDING_LIMIT" || stopped === "MODEL_REFUSED";
    await run(
      GrantCall.actions.failReading({ tryAgain, askedAt: readAskedAt }),
    );
    return {
      stopped,
      reading: tryAgain ? "NOT_READ" : "FAILED",
      items: 0,
      dropped: 0,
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
  const material: Material[] = [];
  for (const file of readable) {
    material.push({
      kind: "CALL_FILE",
      callId: call.id,
      fileId: file.id,
      name: file.name,
      pages: await ports.pages.read(call.id, file.id, file.pages ?? 0),
    });
  }

  const facts = await askFacts(ports, call, material);
  if (!facts.ok) return fail(facts.stopped);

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

  const items = await askItems(ports, call, material);
  if (!items.ok)
    return fail(items.stopped, { aiRule, dropped: facts.notOnPage });

  const given =
    items.answer.conditions.length +
    items.answer.requirements.length +
    items.answer.criteria.length;
  const conditions = oncePerNumber(items.answer.conditions);
  const requirements = oncePerNumber(items.answer.requirements);
  const criteria = oncePerNumber(items.answer.criteria);
  const kept = conditions.length + requirements.length + criteria.length;
  const dropped = facts.notOnPage + (given - kept);
  // A reading without a single item is no reading: a person enters the items instead.
  if (kept === 0) {
    return fail("NO_ITEMS", { aiRule, dropped, missed: items.missed });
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
        readWith: items.model,
        askedAt: readAskedAt,
      }),
    );
  } catch (error) {
    if (!(error instanceof WriteRejected)) throw error;
    return fail("REFUSED", { aiRule, dropped });
  }
  return {
    reading: "READ",
    aiRule,
    items: kept,
    dropped,
    refresh: await refresh(),
  };
}
