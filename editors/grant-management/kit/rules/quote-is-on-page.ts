/**
 * Whether quoted words are on the page they are said to be on. Line breaks,
 * a hyphen at a line break, typographic quotes and dashes, letter case and
 * the way an accented letter is encoded don't count as differences. A
 * different letter does: "pravocasno" is not "pravočasno".
 */

const QUOTES = /[‘’‚‛′]/g;
const DOUBLE_QUOTES = /[“”„‟«»″]/g;
const DASHES = /[‐‑‒–—―−]/g;

function normalize(text: string): string {
  return text
    .normalize("NFC")
    .replace(/­/g, "")
    .replace(QUOTES, "'")
    .replace(DOUBLE_QUOTES, '"')
    .replace(DASHES, "-")
    .replace(/-[ \t]*\r?\n[ \t]*/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** The text with every hyphen gone, so "start-up", "startup" and "start-" + line break + "up" are one word. */
const unhyphenated = (text: string) =>
  text.replace(/-/g, "").replace(/\s+/g, " ").trim();

function onPage(words: string, pageText: string): boolean {
  const page = normalize(pageText);
  if (page.includes(words)) return true;
  // A real hyphen that fell at a line break was removed with the break. Compare without hyphens.
  return unhyphenated(page).includes(unhyphenated(words));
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
  const wanted = normalize(words);
  if (wanted === "" || unhyphenated(wanted) === "") return false;
  if (page == null) return pages.some((each) => onPage(wanted, each));
  return page >= 1 && page <= pages.length && onPage(wanted, pages[page - 1]);
}
