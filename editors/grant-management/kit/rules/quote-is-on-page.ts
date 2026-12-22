/**
 * Whether quoted words are on the page they are said to be on. What a
 * model changes when it copies, and a reader wouldn't call a different
 * text, doesn't count:
 *
 * - white space of any kind, line breaks, tabs, list marks and bullets, so
 *   "1. 4. 2027" is "1.4.2027";
 * - hyphens and dashes, so a word hyphenated at a line break is one word;
 * - quotation marks, typographic or not, or left out;
 * - footnote marks such as "[6]" or "¹", which a model leaves out;
 * - the marks Markdown puts around words, such as "**" and a link's address,
 *   because the vault's notes are written in it;
 * - whole sentences left out between whole sentences, when every sentence is
 *   on the page, in order;
 * - letter case and the way an accented letter is encoded;
 * - words left out with an ellipsis, when every part is on the page, in
 *   order, and long enough to prove something;
 * - the full stop, comma, semicolon or colon a quote starts or ends with,
 *   so "up to 45% of costs." is on a page that lists "up to 45% of costs,".
 *
 * Every letter, digit and other punctuation still counts: "pravocasno" is
 * not "pravočasno", and "5" is not "3". Words that run on from a page onto
 * the next are on the page they start on.
 */

const QUOTES = /['"‘’‚‛′“”„‟«»″‹›`´]/g;
const DASHES = /[-‐‑‒–—―−]/g;
/** A footnote mark: a number in brackets, or digits written small. */
const FOOTNOTES = /\[\d{1,3}\]|[¹²³⁰-⁹]+/g;
/** List bullets, including those Word draws from a symbol font. */
const BULLETS = /[•●▪◦‣∙■□\uf0a7\uf0b7\uf0d8\uf076]/g;
const ELLIPSIS = /…|\.{3,}/;
/** A Markdown link, of which a reader sees only the words. */
const LINKS = /\[([^\][]+)\]\([^()\s]+\)/g;
/** Where a sentence or a line ends. */
const SENTENCE_END = /(?<=[.!?])\s+|\n+/;
/** The punctuation a quote starts or ends with, which a model changes as it cuts a list or a sentence. */
const EDGES = /^[.,;:]+|[.,;:]+$/g;
/** The least a part of a quote around an ellipsis must hold, so "je … in" proves nothing. */
const PART_LEAST = 8;

/** Text as it is compared: only what a reader would call the words. */
function comparable(text: string): string {
  return text
    .normalize("NFC")
    .replace(/\u00ad/g, "")
    .replace(LINKS, "$1")
    .replace(FOOTNOTES, "")
    .replace(QUOTES, "")
    .replace(/\*/g, "")
    .replace(BULLETS, "")
    .replace(DASHES, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

/**
 * Where the parts start in the text, each after the one before, or -1.
 * One part is the whole quote.
 */
function find(parts: string[], text: string): number {
  let from = 0;
  let start = -1;
  for (const part of parts) {
    const at = text.indexOf(part, from);
    if (at === -1) return -1;
    if (start === -1) start = at;
    from = at + part.length;
  }
  return start;
}

/** Whether the quote starts on this page: on it, or running on onto the next. */
function startsOn(parts: string[], page: string, next: string | undefined) {
  if (find(parts, page) !== -1) return true;
  if (next === undefined) return false;
  const at = find(parts, page + next);
  return at !== -1 && at < page.length;
}

/** The quote as the parts it must be found as, or null when it proves nothing. */
function partsOf(words: string): string[][] | null {
  const whole = comparable(words.replace(/…/g, "...")).replace(EDGES, "");
  if (whole.replace(/\./g, "") === "") return null;
  const ways = [[whole]];
  for (const cut of [ELLIPSIS, SENTENCE_END]) {
    const parts = words
      .split(cut)
      .map((part) => comparable(part).replace(EDGES, ""))
      .filter((part) => part !== "");
    if (parts.length > 1 && parts.every((part) => part.length >= PART_LEAST)) {
      ways.push(parts);
    }
  }
  return ways;
}

/**
 * @param words the quoted words
 * @param page the page number, from 1, or null to search every page
 * @param pages the text of each page of the file, in order
 */
export function quoteIsOnPage(
  words: string,
  page: number | null | undefined,
  pages: string[],
): boolean {
  const ways = partsOf(words);
  if (ways === null) return false;
  const texts = new Map<number, string>();
  const textOf = (index: number) => {
    if (index >= pages.length) return undefined;
    const text =
      texts.get(index) ?? comparable(pages[index].replace(/…/g, "..."));
    texts.set(index, text);
    return text;
  };
  const on = (index: number) =>
    ways.some((parts) =>
      startsOn(parts, textOf(index) ?? "", textOf(index + 1)),
    );
  if (page == null) return pages.some((_, index) => on(index));
  return page >= 1 && page <= pages.length && on(page - 1);
}
