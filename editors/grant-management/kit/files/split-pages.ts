/**
 * Splits a long text into pages of a bounded size. A Word file, a web page,
 * a sheet or a plain text has no pages of its own, and one long "page" of a
 * contract template can hold a quarter of a million characters. Pages of
 * about a printed page's length give a quote a page number that means
 * something, and let a reading choose how much of a file it sends.
 *
 * A page ends at a paragraph break where it can, else at a line break, the
 * end of a sentence or a space, and only inside a word when there is no
 * space at all. Nothing is added and only the whitespace at a cut is lost.
 */

/** The most characters a page split from a longer text holds: about a printed page. */
export const PAGE_MOST = 5_000;

/** Where to cut, best first: a paragraph break, a line break, the end of a sentence, a space. */
const BREAKS = [/\n\s*\n/g, /\n/g, /[.!?;:](?=\s)/g, /\s/g];

/** The index to cut the text at, at most `most`, and never in the first half when a break can be found later. */
function cutAt(text: string, most: number): number {
  const window = text.slice(0, most + 1);
  const floor = Math.floor(most / 2);
  for (const pattern of BREAKS) {
    let best = -1;
    for (const match of window.matchAll(pattern)) {
      const end = match.index + match[0].length;
      if (match.index >= floor && end <= most + 1) best = match.index + 1;
    }
    if (best !== -1) return Math.min(best, most);
  }
  // No space at all: cut, but never between the two halves of one character.
  const code = text.charCodeAt(most - 1);
  return code >= 0xd800 && code <= 0xdbff ? most - 1 : most;
}

/** One text as pages of at most `most` characters. A short text stays one page. */
export function splitPage(text: string, most: number = PAGE_MOST): string[] {
  if (text.length <= most) return [text];
  const pages: string[] = [];
  let rest = text;
  while (rest.length > most) {
    const cut = cutAt(rest, most);
    const page = rest.slice(0, cut).trimEnd();
    if (page !== "") pages.push(page);
    rest = rest.slice(cut).trimStart();
  }
  if (rest !== "") pages.push(rest);
  return pages;
}

/** Every page of a file split to at most `most` characters, in order. An empty page stays, so page numbers of a scan hold. */
export function splitPages(
  pages: string[],
  most: number = PAGE_MOST,
): string[] {
  return pages.flatMap((page) => splitPage(page, most));
}
