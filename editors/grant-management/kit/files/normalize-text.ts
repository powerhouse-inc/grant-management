/**
 * Cleans text read from a file, so the same words always come out as the
 * same characters. It keeps line breaks, tabs, hyphens, quotes and letter
 * case as the file has them: the quote check compares against this text, and
 * a person reads it beside the file.
 */

/** The letters behind the seven joined letter forms that start at this code point, such as "fi" drawn as one. */
const FIRST_LIGATURE = 0xfb00;
const LIGATURES = ["ff", "fi", "fl", "ffi", "ffl", "st", "st"];
const LIGATURE = new RegExp(
  `[${String.fromCodePoint(FIRST_LIGATURE)}-${String.fromCodePoint(FIRST_LIGATURE + LIGATURES.length - 1)}]`,
  "g",
);

/** A soft hyphen, a zero-width space, a word joiner and a byte order mark: none can be seen, and each would split a word for a search. */
const UNSEEN = new RegExp(
  `[${String.fromCodePoint(0xad, 0x200b, 0x2060, 0xfeff)}]`,
  "g",
);

export function normalizeText(text: string): string {
  return (
    text
      // One encoding for č, š and ž, whether the file composed them or not.
      .normalize("NFC")
      .replace(
        LIGATURE,
        (ligature) => LIGATURES[ligature.charCodeAt(0) - FIRST_LIGATURE],
      )
      .replace(/\r\n?|[\f\v\p{Zl}\p{Zp}]/gu, "\n")
      .replace(UNSEEN, "")
      .replace(/[^\P{Cc}\n\t]/gu, "")
      .replace(/[^\S\n\t]+/g, " ")
      .replace(/ ?\t ?/g, "\t")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n +/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
  );
}
