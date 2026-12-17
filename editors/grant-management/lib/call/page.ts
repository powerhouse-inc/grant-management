/**
 * Showing a page of a file with the quoted words marked. Whether the words
 * are on the page is the rule `quoteIsOnPage`. Marking them is only a help
 * for the eye, so it looks for the words with any white space between them
 * and gives up quietly when a line break or a hyphen splits a word.
 */
import { quoteIsOnPage } from "../../kit/rules/quote-is-on-page.js";

export type Marked = { before: string; marked: string; after: string };

/** The page's text split around the quoted words, or null when they can't be marked. */
export function markQuote(pageText: string, words: string): Marked | null {
  const parts = words.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return null;
  const pattern = parts
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  const found = new RegExp(pattern, "i").exec(pageText);
  if (found === null) return null;
  return {
    before: pageText.slice(0, found.index),
    marked: found[0],
    after: pageText.slice(found.index + found[0].length),
  };
}

/** Whether the quoted words are on this one page, by the rule the reading job uses. */
export function isOnPage(pageText: string, words: string): boolean {
  return quoteIsOnPage(words, 1, [pageText]);
}
