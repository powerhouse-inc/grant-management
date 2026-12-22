/**
 * The reading of the call: its numbered conditions, required items and
 * criteria. A job records a reading, and a person corrects or adds items.
 * A new reading matches items on their number, keeps their ids, marks a
 * missing one gone, and leaves a person's items as they are. Any change to
 * an item raises the call's version, and the item remembers that version.
 */
import { signatureOf } from "../../../signature.js";
import { ph, type InputOf, type SourceOf } from "document-model";
import {
  AppliesTo,
  CallPointInput,
  CheckedBy,
  type Condition,
  ConditionInput,
  type Criterion,
  CriterionInput,
  DetailConflictInput,
  FactTestInput,
  LeftOutFileInput,
  LimitUnit,
  QuoteInput,
  type Requirement,
  RequirementInput,
  RequirementKind,
  SizeRateInput,
  grantCallModel,
} from "../definition.js";
import {
  DuplicateId,
  DuplicateNumber,
  DuplicateSize,
  FileNotFound,
  InvalidRate,
  ItemNotFound,
  MissingWords,
  NoFileToRead,
  NoSigner,
  NotAsked,
  ReadingTaken,
} from "../errors.js";
import { hasWords, same, sizeRatesOf, toQuote } from "../values.js";

/** What every item carries besides its content. */
type Marks = {
  id: string;
  corrected: boolean;
  gone: boolean;
  changedIn: number;
};
type Numbered = { number: string };
/** An item from an input: the id it gets if it's new, and its content. */
type Read<Content extends Numbered> = { id: string; content: Content };
type Items = {
  conditions: Marks[];
  requirements: Marks[];
  criteria: Marks[];
};
type ConditionContent = Omit<SourceOf<typeof Condition>, keyof Marks>;
type RequirementContent = Omit<SourceOf<typeof Requirement>, keyof Marks>;
type CriterionContent = Omit<SourceOf<typeof Criterion>, keyof Marks>;

function testOrNull(test: InputOf<typeof FactTestInput> | null | undefined) {
  if (test == null) return null;
  return {
    fact: test.fact,
    year: test.year ?? null,
    op: test.op,
    values: [...test.values],
  };
}

function readCondition(
  given: InputOf<typeof ConditionInput>,
): Read<ConditionContent> {
  return {
    id: given.id,
    content: {
      number: given.number,
      text: given.text,
      appliesTo: given.appliesTo,
      test: testOrNull(given.test),
      checkedBy: given.checkedBy,
      group: given.group ?? null,
      source: toQuote(given.source),
    },
  };
}

function readRequirement(
  given: InputOf<typeof RequirementInput>,
): Read<RequirementContent> {
  return {
    id: given.id,
    content: {
      number: given.number,
      text: given.text,
      kind: given.kind,
      mandatory: given.mandatory,
      formFileId: given.formFileId ?? null,
      limit: given.limit ?? null,
      limitUnit: given.limitUnit ?? null,
      copies: given.copies ?? null,
      maxAgeDays: given.maxAgeDays ?? null,
      formats: [...given.formats],
      source: toQuote(given.source),
    },
  };
}

function readCriterion(
  given: InputOf<typeof CriterionInput>,
): Read<CriterionContent> {
  return {
    id: given.id,
    content: {
      number: given.number,
      name: given.name,
      maxPoints: given.maxPoints ?? null,
      threshold: given.threshold ?? null,
      source: toQuote(given.source),
    },
  };
}

function assertWords(
  reads: Read<Numbered & { source: { words: string } }>[],
): void {
  const wordless = reads.find((each) => !hasWords(each.content.source));
  if (wordless !== undefined) {
    throw new MissingWords(
      `The source of item ${wordless.content.number} quotes no words of the call.`,
    );
  }
}

/** Refuses a number that two of the given items share. */
function assertOneOfEach(reads: Read<Numbered>[], what: string): void {
  const numbers = reads.map((each) => each.content.number);
  const repeated = numbers.find(
    (number, index) => numbers.indexOf(number) !== index,
  );
  if (repeated !== undefined) {
    throw new DuplicateNumber(`Two ${what} are numbered ${repeated}.`);
  }
}

/** Refuses a number that an item of the list already carries. */
function assertFreeNumbers(
  held: Numbered[],
  reads: Read<Numbered>[],
  what: string,
): void {
  const taken = reads.find((each) => !isNew(held, each));
  if (taken !== undefined) {
    throw new DuplicateNumber(
      `One of the ${what} is already numbered ${taken.content.number}.`,
    );
  }
}

/** Refuses an id that an item already has, or that two new items share. */
function assertNewIds(state: Items, ids: string[]): void {
  const held = [
    ...state.conditions,
    ...state.requirements,
    ...state.criteria,
  ].map((item) => item.id);
  const repeated = ids.find(
    (id, index) => held.includes(id) || ids.indexOf(id) !== index,
  );
  if (repeated !== undefined) {
    throw new DuplicateId(`An item of the call already has id ${repeated}.`);
  }
}

function isNew(held: Numbered[], read: Read<Numbered>): boolean {
  return !held.some((item) => item.number === read.content.number);
}

function newIds(held: Numbered[], reads: Read<Numbered>[]): string[] {
  return reads.filter((each) => isNew(held, each)).map((each) => each.id);
}

function sameContent(held: object, content: object): boolean {
  return Object.keys(content).every((key) =>
    same(Reflect.get(held, key), Reflect.get(content, key)),
  );
}

/**
 * Brings one list up to a new reading. Returns whether anything changed.
 * A person's items stay as they are.
 */
function merge<Content extends Numbered>(
  held: (Content & Marks)[],
  reads: Read<Content>[],
  version: number,
): boolean {
  let changed = false;
  const added = reads.filter((each) => isNew(held, each));
  for (const item of held) {
    if (item.corrected) continue;
    const read = reads.find((each) => each.content.number === item.number);
    if (read === undefined) {
      if (item.gone) continue;
      Object.assign(item, { gone: true, changedIn: version });
      changed = true;
    } else if (item.gone || !sameContent(item, read.content)) {
      Object.assign(item, read.content, { gone: false, changedIn: version });
      changed = true;
    }
  }
  for (const read of added) {
    held.push({
      ...read.content,
      id: read.id,
      corrected: false,
      gone: false,
      changedIn: version,
    });
    changed = true;
  }
  return changed;
}

/** Adds a person's items to one list. */
function add<Content extends Numbered>(
  held: (Content & Marks)[],
  reads: Read<Content>[],
  version: number,
): void {
  for (const read of reads) {
    held.push({
      ...read.content,
      id: read.id,
      corrected: true,
      gone: false,
      changedIn: version,
    });
  }
}

/** A required field of a correction: a missing value keeps the held one. */
function keep<Value>(given: Value | null | undefined, held: Value): Value {
  return given ?? held;
}

/** An optional field of a correction: left out keeps it, null empties it. */
function orEmpty<Value>(
  given: Value | null | undefined,
  held: Value | null | undefined,
): Value | null | undefined {
  return given === undefined ? held : given;
}

export const CorrectItemInput = ph.input({
  fields: {
    id: ph.OID({ required: true }),
    number: ph.String(),
    text: ph.String({ description: "Of a condition or a required item." }),
    name: ph.String({ description: "Of a criterion." }),
    source: ph.ref(QuoteInput),
    gone: ph.Boolean(),
    appliesTo: ph.ref(AppliesTo, { description: "Of a condition." }),
    test: ph.ref(FactTestInput, { description: "Of a condition." }),
    checkedBy: ph.ref(CheckedBy, { description: "Of a condition." }),
    group: ph.String({ description: "Of a condition." }),
    kind: ph.ref(RequirementKind, { description: "Of a required item." }),
    mandatory: ph.Boolean({ description: "Of a required item." }),
    formFileId: ph.OID({ description: "Of a required item." }),
    limit: ph.Int({ description: "Of a required item." }),
    limitUnit: ph.ref(LimitUnit, { description: "Of a required item." }),
    copies: ph.Int({ description: "Of a required item." }),
    maxAgeDays: ph.Int({ description: "Of a required item." }),
    formats: ph.list(ph.String({ required: true }), {
      description: "Of a required item.",
    }),
    maxPoints: ph.Float({ description: "Of a criterion." }),
    threshold: ph.Float({ description: "Of a criterion." }),
  },
});
type Correction = InputOf<typeof CorrectItemInput>;

function correctedSource<Source>(given: Correction, held: Source) {
  return given.source == null ? held : toQuote(given.source);
}

function correctedCondition(
  held: ConditionContent,
  given: Correction,
): ConditionContent {
  return {
    number: keep(given.number, held.number),
    text: keep(given.text, held.text),
    appliesTo: keep(given.appliesTo, held.appliesTo),
    test: given.test === undefined ? held.test : testOrNull(given.test),
    checkedBy: keep(given.checkedBy, held.checkedBy),
    group: orEmpty(given.group, held.group),
    source: correctedSource(given, held.source),
  };
}

function correctedRequirement(
  held: RequirementContent,
  given: Correction,
): RequirementContent {
  return {
    number: keep(given.number, held.number),
    text: keep(given.text, held.text),
    kind: keep(given.kind, held.kind),
    mandatory: keep(given.mandatory, held.mandatory),
    formFileId: orEmpty(given.formFileId, held.formFileId),
    limit: orEmpty(given.limit, held.limit),
    limitUnit: orEmpty(given.limitUnit, held.limitUnit),
    copies: orEmpty(given.copies, held.copies),
    maxAgeDays: orEmpty(given.maxAgeDays, held.maxAgeDays),
    formats: given.formats == null ? held.formats : [...given.formats],
    source: correctedSource(given, held.source),
  };
}

function correctedCriterion(
  held: CriterionContent,
  given: Correction,
): CriterionContent {
  return {
    number: keep(given.number, held.number),
    name: keep(given.name, held.name),
    maxPoints: orEmpty(given.maxPoints, held.maxPoints),
    threshold: orEmpty(given.threshold, held.threshold),
    source: correctedSource(given, held.source),
  };
}

/**
 * Applies a person's correction to the item of the list that has the id.
 * Returns false when the list has no such item.
 */
function correctIn<Content extends Numbered>(
  state: { version: number },
  list: (Content & Marks)[],
  given: Correction,
  corrected: (held: Content & Marks, given: Correction) => Content,
): boolean {
  const held = list.find((item) => item.id === given.id);
  if (held === undefined) return false;
  const content = corrected(held, given);
  const gone = keep(given.gone, held.gone);
  if (
    list.some((item) => item.id !== held.id && item.number === content.number)
  ) {
    throw new DuplicateNumber(
      `Another item is already numbered ${content.number}.`,
    );
  }
  const changed = !sameContent(held, content) || held.gone !== gone;
  Object.assign(held, content, { gone, corrected: true });
  if (changed) {
    state.version += 1;
    held.changedIn = state.version;
  }
  return true;
}

/**
 * Closes the request a reading answers. Each request replaces the one
 * before, so a request with another time was made after the reading
 * started: it stays open, and the call is read again. The times come from
 * different clocks, so they are compared for a difference, not for order.
 */
function closeRequest(
  state: {
    readAskedAt?: string | null;
    readingBy?: { askedAt: string; run: string } | null;
  },
  answered: string | null | undefined,
): void {
  const newer =
    answered != null &&
    state.readAskedAt != null &&
    Date.parse(state.readAskedAt) !== Date.parse(answered);
  releaseClaim(state, answered);
  if (!newer) state.readAskedAt = null;
}

/** The claim on the answered request ends with it; a claim on a newer one stays. */
function releaseClaim(
  state: { readingBy?: { askedAt: string; run: string } | null },
  answered: string | null | undefined,
): void {
  const claim = state.readingBy ?? null;
  if (
    claim !== null &&
    (answered == null || Date.parse(claim.askedAt) === Date.parse(answered))
  ) {
    state.readingBy = null;
  }
}

/**
 * How long a claim holds: the step limit of the reading job. A run's step
 * ends by then, finished or not, so a claim older than this is left by a
 * run that is gone, such as one a server restart stopped (ADR 0032).
 */
export const CLAIM_LASTS_SECONDS = 3600;

type Claim = { askedAt: string; run: string; at?: string | null };

/**
 * Whether a claim is older than a step can run, at the time a new run
 * gives. A claim made before claims kept their time counts from its
 * request, which came before it. Without a time, no claim is too old.
 */
function outlived(claim: Claim, at: string | null | undefined): boolean {
  if (at == null) return false;
  const since = Date.parse(claim.at ?? claim.askedAt);
  return Date.parse(at) - since >= CLAIM_LASTS_SECONDS * 1000;
}

/**
 * Whether a job's answer may change the call: always when it names no run,
 * as stored operations didn't, and otherwise only while its run holds the
 * claim. A run whose claim another run took, or that another run already
 * answered, is late.
 */
function holdsClaim(
  state: { readingBy?: Claim | null },
  run: string | null | undefined,
): boolean {
  return run == null || state.readingBy?.run === run;
}

const runOfAnswer = {
  run: ph.String({
    description:
      "The workflow run that answers, as it claimed the request with startReading. Given, the answer changes nothing unless that run still holds the claim. Left out, as before.",
  }),
};

/** Whether the request asked at this time is still the open one. */
function isOpen(
  state: { readAskedAt?: string | null },
  askedAt: string,
): boolean {
  return (
    state.readAskedAt != null &&
    Date.parse(state.readAskedAt) === Date.parse(askedAt)
  );
}

const answeredRequest = {
  askedAt: ph.DateTime({
    description:
      "The request this answers: the call's readAskedAt when the reading started. A request made since then stays open. Left out, any request is closed.",
  }),
};

const leftOutOfReading = {
  leftOut: ph.list(ph.ref(LeftOutFileInput, { required: true }), {
    description:
      "The files the reading sent only in part, or not at all, because they didn't fit in one reading.",
  }),
};

const conflictsOfReading = {
  conflicts: ph.list(ph.ref(DetailConflictInput, { required: true }), {
    description:
      "The details on which the parts of the reading gave different proven values: the value kept, and the others with their quotes.",
  }),
};

const ratesOfReading = {
  fundingRatesBySize: ph.list(ph.ref(SizeRateInput, { required: true }), {
    description:
      "The highest funding rate for each company size, when the call sets one by size: one per size, each with its quote. Left alone when a person set them.",
  }),
};

/** Whether a reading may replace the rates by size: not when a person set them. */
const readingSetsRates = (state: { setByPerson: string[] }) =>
  !state.setByPerson.includes("fundingRatesBySize");

type ConflictGiven = InputOf<typeof DetailConflictInput>;

/**
 * The disagreements of a reading, as the state keeps them. One without
 * another value is no disagreement. Every value must quote words.
 */
function conflictsOf(given: readonly ConflictGiven[] | null | undefined) {
  const conflicts = (given ?? []).filter((each) => each.others.length > 0);
  const values = conflicts.flatMap((each) => [each.kept, ...each.others]);
  if (values.some((each) => !hasWords(each.source))) {
    throw new MissingWords(
      "A value of a detail the reading's parts disagreed on quotes no words of the call.",
    );
  }
  const valueOf = (each: ConflictGiven["kept"]) => ({
    value: each.value,
    source: toQuote(each.source),
  });
  return conflicts.map((each) => ({
    field: each.field,
    kept: valueOf(each.kept),
    others: each.others.map(valueOf),
  }));
}

/** The files a reading left out, as the state keeps them. */
function leftOutOf(
  given: readonly { fileId: string; pagesRead: number }[] | null | undefined,
) {
  return (given ?? []).map(({ fileId, pagesRead }) => ({ fileId, pagesRead }));
}

/** The value as a list: empty when it's missing. */
function listOf<Value>(value: Value | null | undefined): Value[] {
  return value == null ? [] : [value];
}

export const grantCallReading = grantCallModel.module("reading", {
  description: "The numbered conditions, required items and criteria",
  operations: ({ global }) => ({
    requestReading: global({
      description:
        "Ask for the call to be read. The reading job acts on it once every file has arrived or failed.",
      input: ph.input({ fields: { at: ph.DateTime({ required: true }) } }),
      errors: [NoFileToRead],
      reduce(state, input, { errors }) {
        if (state.files.length === 0) {
          throw new errors.NoFileToRead(
            "Add a file of the call before asking for a reading.",
          );
        }
        state.readAskedAt = input.at;
      },
    }),

    startReading: global({
      description:
        "A reading job claims the open request before it asks a model, so two runs started by different operations don't both read the call. The same run may claim again when its step is retried. A run that gives the time may take a claim an hour old, because the run that held it has ended.",
      input: ph.input({
        fields: {
          askedAt: ph.DateTime({
            required: true,
            description: "The call's readAskedAt, as the job read it.",
          }),
          run: ph.String({
            required: true,
            description: "The id of the workflow run.",
          }),
          at: ph.DateTime({
            description:
              "When the run claims, by the server's clock. Left out, no claim is too old to take, as before.",
          }),
        },
      }),
      errors: [NotAsked, ReadingTaken],
      reduce(state, input, { errors }) {
        if (!isOpen(state, input.askedAt)) {
          throw new errors.NotAsked(
            "This request was answered or replaced, so there is nothing to read.",
          );
        }
        const claim = state.readingBy ?? null;
        if (
          claim !== null &&
          Date.parse(claim.askedAt) === Date.parse(input.askedAt) &&
          claim.run !== input.run &&
          !outlived(claim, input.at)
        ) {
          throw new errors.ReadingTaken(
            "Another run already reads this request.",
          );
        }
        // A claim without a time keeps the shape stored operations gave it.
        const next: Claim = { askedAt: input.askedAt, run: input.run };
        if (input.at != null) next.at = input.at;
        state.readingBy = next as NonNullable<typeof state.readingBy>;
      },
    }),

    recordReading: global({
      description:
        "A job's reading of the call. Items match on their number within their list and keep their id. An item the reading no longer has is marked gone. Items a person corrected or added stay as they are. It keeps the details its parts disagreed on, and the funding rates by company size unless a person set them, replacing the last reading's. It closes the request it answers, and leaves open one made while the call was being read. With run, a reading from a run that no longer holds the claim changes nothing.",
      input: ph.input({
        fields: {
          conditions: ph.list(ph.ref(ConditionInput, { required: true }), {
            required: true,
          }),
          requirements: ph.list(ph.ref(RequirementInput, { required: true }), {
            required: true,
          }),
          criteria: ph.list(ph.ref(CriterionInput, { required: true }), {
            required: true,
          }),
          readWith: ph.String({
            required: true,
            description: "The model that read the call.",
          }),
          ...answeredRequest,
          ...leftOutOfReading,
          ...conflictsOfReading,
          ...ratesOfReading,
          points: ph.list(ph.ref(CallPointInput, { required: true }), {
            description:
              "What the funder wants, beside the numbered items. Left out when the reading didn't get an answer to that, so what the call holds stays.",
          }),
          ...runOfAnswer,
        },
      }),
      errors: [
        DuplicateNumber.describe(
          "Two items of one list in the reading carry the same number.",
        ),
        MissingWords,
        DuplicateId.describe(
          "A new item's id is already used by another item of the call.",
        ),
        InvalidRate,
        DuplicateSize,
      ],
      reduce(state, input) {
        // A late run's reading is older than the one that took its place.
        if (!holdsClaim(state, input.run)) return;
        const conditions = input.conditions.map(readCondition);
        const requirements = input.requirements.map(readRequirement);
        const criteria = input.criteria.map(readCriterion);
        assertOneOfEach(conditions, "conditions");
        assertOneOfEach(requirements, "required items");
        assertOneOfEach(criteria, "criteria");
        assertWords([...conditions, ...requirements, ...criteria]);
        if (input.points?.some((point) => !hasWords(point.source))) {
          throw new MissingWords("A point of the call quotes no words.");
        }
        const conflicts = conflictsOf(input.conflicts);
        const rates = sizeRatesOf(input.fundingRatesBySize);
        assertNewIds(state, [
          ...newIds(state.conditions, conditions),
          ...newIds(state.requirements, requirements),
          ...newIds(state.criteria, criteria),
        ]);
        const version = state.version + 1;
        const changed = [
          merge(state.conditions, conditions, version),
          merge(state.requirements, requirements, version),
          merge(state.criteria, criteria, version),
        ];
        if (changed.includes(true)) state.version = version;
        state.reading = "READ";
        state.readWith = input.readWith;
        state.readingProblem = null;
        state.leftOut = leftOutOf(input.leftOut);
        state.conflicts = conflicts;
        if (input.points != null) {
          state.points = input.points.map(({ kind, text, source }) => ({
            kind,
            text,
            source: toQuote(source),
          }));
        }
        if (readingSetsRates(state)) state.fundingRatesBySize = rates;
        closeRequest(state, input.askedAt);
      },
    }),

    failReading: global({
      description:
        "A job reports that the reading didn't finish. With tryAgain the call goes back to not read, so it's read again later. Without, the reading has failed, and why says why. Disagreements and funding rates by company size it gives replace the last ones; left out, the last ones stay. It closes the request it answers, and leaves open one made while the call was being read. A failure for a request that is no longer open changes nothing: another run answered it first, or a newer request will be answered. With run, a failure from a run that no longer holds the claim changes nothing, and a call already read stays read: the reading that stands keeps its items and what it left out, and why says why the attempt after it failed. With tryAgain too, that request stays open and only the claim ends, so a later run reads the call again.",
      input: ph.input({
        fields: {
          tryAgain: ph.Boolean({ required: true }),
          why: ph.String({
            description:
              "The reading job's code for why it failed, such as BAD_ANSWER or NO_ITEMS.",
          }),
          ...answeredRequest,
          ...leftOutOfReading,
          ...conflictsOfReading,
          ...ratesOfReading,
          ...runOfAnswer,
        },
      }),
      errors: [
        MissingWords.describe(
          "A value of a detail the reading's parts disagreed on, or a funding rate for a company size, quotes no words.",
        ),
        InvalidRate,
        DuplicateSize,
      ],
      reduce(state, input) {
        // Two runs can answer one request at once; the one that answered first stands.
        if (input.askedAt != null && !isOpen(state, input.askedAt)) return;
        if (!holdsClaim(state, input.run)) return;
        const conflicts =
          input.conflicts == null ? null : conflictsOf(input.conflicts);
        const rates =
          input.fundingRatesBySize == null
            ? null
            : sizeRatesOf(input.fundingRatesBySize);
        // A failed attempt doesn't hide a good reading (ADR 0032).
        const keepsReading = input.run != null && state.reading === "READ";
        if (keepsReading) {
          state.readingProblem = input.why ?? null;
        } else {
          state.reading = input.tryAgain ? "NOT_READ" : "FAILED";
          state.readingProblem = input.tryAgain ? null : (input.why ?? null);
          if (input.leftOut != null) state.leftOut = leftOutOf(input.leftOut);
        }
        // They go with the details the attempt already stored.
        if (conflicts !== null) state.conflicts = conflicts;
        if (rates !== null && readingSetsRates(state)) {
          state.fundingRatesBySize = rates;
        }
        // Our limit or the model service stopped a re-reading, not the call:
        // the request stays open, so a later run reads the text it was for.
        if (keepsReading && input.tryAgain) {
          releaseClaim(state, input.askedAt);
        } else {
          closeRequest(state, input.askedAt);
        }
      },
    }),

    markFileRead: global({
      description:
        "A person says they read a file of the call themselves, such as one the reading left out, and added what matters by hand. Who comes from the signature, so an unsigned action is refused; a job never runs it. One mark per file: a later one replaces it. The call's version doesn't change.",
      input: ph.input({
        fields: {
          fileId: ph.OID({ required: true }),
          at: ph.DateTime({ required: true }),
        },
      }),
      errors: [FileNotFound, NoSigner],
      reduce(state, input, { action, errors }) {
        if (!state.files.some((file) => file.id === input.fileId)) {
          throw new errors.FileNotFound(
            `No file of the call has id ${input.fileId}.`,
          );
        }
        const signer = signatureOf(action)?.user?.address;
        if (!signer) {
          throw new errors.NoSigner(
            "Sign in to say you read a file of the call.",
          );
        }
        state.filesReadByHand = [
          ...(state.filesReadByHand ?? []).filter(
            (mark) => mark.fileId !== input.fileId,
          ),
          { fileId: input.fileId, by: signer.toLowerCase(), at: input.at },
        ];
      },
    }),

    unmarkFileRead: global({
      description:
        "A person takes back the mark that a file of the call was read by hand, such as one set by mistake. Any signed-in person may, so one person can work alone. Who comes from the signature, so an unsigned action is refused; a job never runs it. Nothing happens when the file has no mark.",
      input: ph.input({
        fields: {
          fileId: ph.OID({ required: true }),
        },
      }),
      errors: [NoSigner],
      reduce(state, input, { action, errors }) {
        if (!signatureOf(action)?.user?.address) {
          throw new errors.NoSigner(
            "Sign in to take back a mark on a file of the call.",
          );
        }
        state.filesReadByHand = (state.filesReadByHand ?? []).filter(
          (mark) => mark.fileId !== input.fileId,
        );
      },
    }),

    correctItem: global({
      description:
        "A person changes a condition, a required item or a criterion, and new readings leave it alone from then on. A field left out is not changed, null empties a field that can be empty, and fields of another kind of item are ignored.",
      input: CorrectItemInput,
      errors: [
        ItemNotFound,
        DuplicateNumber.describe(
          "Another item of the same list already carries the new number.",
        ),
        MissingWords.describe("The new source quotes no words of the call."),
      ],
      reduce(state, input, { errors }) {
        if (input.source != null && !hasWords(input.source)) {
          throw new errors.MissingWords(
            "The new source quotes no words of the call.",
          );
        }
        const found =
          correctIn(state, state.conditions, input, correctedCondition) ||
          correctIn(state, state.requirements, input, correctedRequirement) ||
          correctIn(state, state.criteria, input, correctedCriterion);
        if (!found) {
          throw new errors.ItemNotFound(
            `No condition, required item or criterion has id ${input.id}.`,
          );
        }
      },
    }),

    addItem: global({
      description:
        "A person adds a condition, a required item or a criterion the reading missed. New readings leave it alone.",
      input: ph.input({
        fields: {
          condition: ph.ref(ConditionInput),
          requirement: ph.ref(RequirementInput),
          criterion: ph.ref(CriterionInput),
        },
      }),
      errors: [
        DuplicateNumber.describe(
          "An item of the same list already carries the number.",
        ),
        DuplicateId.describe("An item of the call already has the id."),
        MissingWords,
      ],
      reduce(state, input) {
        const conditions = listOf(input.condition).map(readCondition);
        const requirements = listOf(input.requirement).map(readRequirement);
        const criteria = listOf(input.criterion).map(readCriterion);
        const all = [...conditions, ...requirements, ...criteria];
        if (all.length === 0) return;
        assertFreeNumbers(state.conditions, conditions, "conditions");
        assertFreeNumbers(state.requirements, requirements, "required items");
        assertFreeNumbers(state.criteria, criteria, "criteria");
        assertWords(all);
        assertNewIds(
          state,
          all.map((each) => each.id),
        );
        state.version += 1;
        add(state.conditions, conditions, state.version);
        add(state.requirements, requirements, state.version);
        add(state.criteria, criteria, state.version);
      },
    }),
  }),
});
