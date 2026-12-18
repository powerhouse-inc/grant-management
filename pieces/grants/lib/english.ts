/**
 * Whether a text reads as English, and a fingerprint of what a translation
 * translates (ADR 0040). Code settles only the clear case: a text that reads
 * as English isn't sent. Any other text goes to a model, which names its
 * language and translates it; its "en" is stored too, so a text is asked
 * about once.
 */
import type { CallState, CompanyState } from "./documents.js";

/** English words that carry no meaning of their own, and no other language here uses. */
const ENGLISH = new Set(
  "the and of for to with on is are by an this that be will from or as at which their its can into our these those has have was were not all than such also between within must should may".split(
    " ",
  ),
);

/**
 * The same kind of word in the languages calls come in: Slovenian, Croatian,
 * German, French, Italian and Spanish. Words English shares are left out.
 */
const OTHER = new Set(
  [
    "za na je ki se pri ali tudi od kot ter ne bo lahko iz po v z s k",
    "i u koji koja koje su ili",
    "und der die das für mit von zu ist den des im auf eine ein nicht sich bei nach oder dem",
    "le la les et du pour une dans avec sur par est aux au",
    "il di della del con che delle dei gli alla nel",
    "el los las y para por que una como",
  ]
    .join(" ")
    .split(" "),
);

const ACCENTED = /[čšžćđäöüßéèêëàâçñõóòíìúùăîșțłńśźżąęřůěýœæ]/u;

/** Below this many words, a text can't be told by its words. */
const FEWEST_WORDS = 6;

export function readsAsEnglish(text: string): boolean {
  const words = text
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word !== "");
  if (words.length < FEWEST_WORDS) return false;
  const english = words.filter((word) => ENGLISH.has(word)).length;
  const other = words.filter(
    (word) => OTHER.has(word) || ACCENTED.test(word),
  ).length;
  return english / words.length >= 0.1 && english > 2 * other;
}

/** A short fingerprint of some texts: when one changes, it changes. */
export function fingerprint(
  texts: readonly (string | null | undefined)[],
): string {
  // FNV-1a, 32 bits. Only equality matters, not secrecy.
  let hash = 0x811c9dc5;
  for (const char of texts.map((each) => each ?? "").join("\u0000")) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/** What a call's English translates: its title and summary. */
export const callTexts = (call: Pick<CallState, "title" | "summary">) => [
  call.title ?? null,
  call.summary ?? null,
];

/** What a company's English translates: what it does, and its projects. */
export function companyTexts(
  company: Pick<CompanyState, "facts" | "awards">,
): string[] {
  return [
    ...company.facts
      .filter((fact) => RANKED_FACTS.includes(fact.key))
      .map((fact) => fact.value),
    ...company.awards.map((award) => award.project),
  ];
}

/** The facts ranking compares with a call's words. */
export const RANKED_FACTS: readonly string[] = ["MAIN_ACTIVITY", "OTHER"];

/** The call's English title and summary, when there are some and they still match it. */
export function callEnglish(
  call: Pick<CallState, "title" | "summary"> & {
    english?: CallState["english"];
  },
): string[] {
  const english = call.english ?? null;
  if (english === null || english.from === "en") return [];
  if (english.basis !== fingerprint(callTexts(call))) return [];
  return [english.title ?? "", english.summary ?? ""];
}

/** What the company does in English, when there is a translation and it still matches. */
export function companyEnglish(
  company: Pick<CompanyState, "facts" | "awards"> & {
    english?: CompanyState["english"];
  },
): string {
  const english = company.english ?? null;
  if (english === null || english.from === "en") return "";
  return english.basis === fingerprint(companyTexts(company))
    ? english.text
    : "";
}
