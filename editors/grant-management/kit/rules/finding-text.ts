/**
 * The words of a coded finding. A check gives its code and the values that
 * fill its sentence. A job stores the English sentence these words make, and
 * a finding's id rests on it, so the English here never changes. A screen
 * says the same finding from its own strings file, and falls back to the
 * stored sentence for a finding it has no values for.
 */

export type FindingCheck =
  | "ai.banned-text"
  | "row.missing"
  | "evidence.missing"
  | "evidence.expired"
  | "evidence.no-issue-date"
  | "evidence.too-old"
  | "evidence.unsigned"
  | "evidence.wrong-signer"
  | "evidence.wrong-format"
  | "row.over-limit"
  | "row.too-few-copies"
  | "row.same-supplier"
  | "ai.banned-judgement"
  | "budget.no-request"
  | "budget.over-eligible"
  | "budget.over-rate"
  | "budget.over-max"
  | "budget.below-min"
  | "budget.similar-award";

export type LimitUnit = "CHARACTERS" | "WORDS" | "PAGES";

/**
 * The values that fill a finding's sentence. `number` names the item (none
 * means "this item"), `file` and `personal` name the file, `unit` is a
 * limit's unit, and the money fields are amounts in euros.
 */
export type FindingParams = {
  number?: string | null;
  file?: string | null;
  personal?: boolean;
  unit?: LimitUnit;
  /** Days, as `YYYY-MM-DD`. */
  expires?: string;
  deadline?: string;
  issued?: string;
  days?: number;
  signer?: string;
  formats?: string;
  used?: number;
  limit?: number;
  copies?: number;
  count?: number;
  rate?: number;
  /** Amounts in euros. */
  requested?: number;
  eligible?: number;
  max?: number;
  min?: number;
  programme?: string;
  project?: string;
};

export type FindingWords = {
  /** One sentence per check, with `{blanks}` named as in `FindingParams`, and `{item}` and `{file}`. */
  sentences: Record<FindingCheck, string>;
  /** An item by its number, with `{number}`. */
  item: string;
  thisItem: string;
  aFile: string;
  aPersonalFile: string;
  units: Record<LimitUnit, string>;
  money: (amount: number) => string;
  day: (day: string) => string;
};

/** The English a job stores. Changing a sentence changes the ids of its findings. */
export const FINDING_WORDS: FindingWords = {
  sentences: {
    "ai.banned-text":
      "{item} holds text written by AI, and this funder bans AI.",
    "row.missing": "{item} is required and isn't confirmed.",
    "evidence.missing": "{item} points at a file that is gone.",
    "evidence.expired":
      "{file} expires on {expires}, before the deadline on {deadline}.",
    "evidence.no-issue-date":
      "{file} has no issue date, so its age can't be checked against the {days} days allowed.",
    "evidence.too-old":
      "{file} was issued on {issued}, more than {days} days before the deadline.",
    "evidence.unsigned": "{file} isn't signed.",
    "evidence.wrong-signer":
      "{file} is signed by {signer}, who isn't listed as a signer of the company.",
    "evidence.wrong-format": "{file} must be one of: {formats}.",
    "row.over-limit": "{item} is {used} {unit} long. The limit is {limit}.",
    "row.too-few-copies": "{item} needs {copies} files and has {count}.",
    "row.same-supplier":
      "{item} needs {copies} files from {copies} different issuers.",
    "ai.banned-judgement":
      "A condition was judged by AI, and this funder bans AI.",
    "budget.no-request": "The budget has lines but no amount requested.",
    "budget.over-eligible":
      "The request of {requested} is more than the eligible costs of {eligible}.",
    "budget.over-rate":
      "The request of {requested} is over {rate}% of the eligible costs, which is {max}.",
    "budget.over-max":
      "The request of {requested} is over the call's maximum of {max}.",
    "budget.below-min":
      "The request of {requested} is under the call's minimum of {min}.",
    "budget.similar-award":
      '{programme} already funded "{project}". Check that this budget asks for different work.',
  },
  item: "Item {number}",
  thisItem: "This item",
  aFile: "A file",
  aPersonalFile: "A personal file",
  units: { CHARACTERS: "characters", WORDS: "words", PAGES: "pages" },
  money: (amount) => amount.toFixed(2),
  day: (day) => day.slice(0, 10),
};

const MONEY = new Set(["requested", "eligible", "max", "min"]);
const DAYS = new Set(["expires", "deadline", "issued"]);

function fillIn(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? values[name] : whole,
  );
}

export function isFindingCheck(check: string): check is FindingCheck {
  return Object.hasOwn(FINDING_WORDS.sentences, check);
}

/** A finding's sentence in the given words. */
export function sayFinding(
  check: FindingCheck,
  params: FindingParams,
  words: FindingWords,
): string {
  const values: Record<string, string> = {};
  for (const [name, value] of Object.entries(params)) {
    if (value === undefined || value === null || typeof value === "boolean")
      continue;
    if (MONEY.has(name)) values[name] = words.money(value as number);
    else if (DAYS.has(name)) values[name] = words.day(value as string);
    else if (name === "unit") values[name] = words.units[value as LimitUnit];
    else values[name] = String(value);
  }
  values.item =
    params.number == null
      ? words.thisItem
      : fillIn(words.item, { number: params.number });
  // A personal file is never named: the sentence stays after the file is deleted.
  values.file = params.personal
    ? words.aPersonalFile
    : (params.file ?? words.aFile);
  return fillIn(words.sentences[check], values);
}

/**
 * What to show for a finding: its sentence in the screen's words when the
 * finding carries its values, and the stored sentence otherwise.
 */
export function findingSentence(
  finding: { check: string; text: string; params?: FindingParams | null },
  words: FindingWords,
): string {
  return finding.params != null && isFindingCheck(finding.check)
    ? sayFinding(finding.check, finding.params, words)
    : finding.text;
}
