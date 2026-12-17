/**
 * Whether a text quotes something a person kept from AI models. A text
 * quotes a kept item when it shares eight or more words in a row with it.
 * Letter case, punctuation, line breaks and the way an accented letter is
 * encoded don't count as differences. A different letter does.
 *
 * A kept text shorter than eight words can never share eight, so it counts
 * as quoted when all of its words appear in a row.
 */

/** Shared words in a row before a text counts as quoting a kept item. */
export const QUOTE_WORDS = 8;

export type KeptText = { id: string; text?: string | null };

/** `start` and `end` are character offsets in the checked text. `end` is exclusive. */
export type KeptFinding = {
  itemId: string;
  words: number;
  start: number;
  end: number;
};

type Word = { word: string; start: number; end: number };

function wordsOf(text: string): Word[] {
  // Marks are part of a word, so a letter written as a base and an accent stays whole.
  return [
    ...text.matchAll(/[\p{L}\p{N}\p{M}]+(?:['’][\p{L}\p{N}\p{M}]+)*/gu),
  ].map((match) => ({
    word: match[0].normalize("NFC").toLowerCase().replace(/’/g, "'"),
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/** How many words in a row the text, from `i`, shares with the item, from `j`. */
function runLength(text: Word[], i: number, item: Word[], j: number): number {
  let length = 0;
  while (
    i + length < text.length &&
    j + length < item.length &&
    text[i + length].word === item[j + length].word
  ) {
    length++;
  }
  return length;
}

function findingsFor(text: Word[], item: KeptText): KeptFinding[] {
  const itemWords = wordsOf(item.text ?? "");
  if (itemWords.length === 0) return [];
  const needed = Math.min(QUOTE_WORDS, itemWords.length);
  const found: KeptFinding[] = [];
  let covered = -1;
  for (let i = 0; i < text.length; i++) {
    let best = 0;
    for (let j = 0; j < itemWords.length; j++) {
      best = Math.max(best, runLength(text, i, itemWords, j));
    }
    // A run that ends inside one already reported is the same quote again.
    if (best < needed || i + best - 1 <= covered) continue;
    covered = i + best - 1;
    found.push({
      itemId: item.id,
      words: best,
      start: text[i].start,
      end: text[covered].end,
    });
  }
  return found;
}

/** Every place the text quotes a kept item, in text order. */
export function checkSensitivity(
  text: string,
  kept: readonly KeptText[],
): KeptFinding[] {
  const words = wordsOf(text);
  return kept
    .flatMap((item) => findingsFor(words, item))
    .sort((a, b) => a.start - b.start);
}

/** Whether the text quotes any kept item. */
export function quotesKeptText(
  text: string,
  kept: readonly KeptText[],
): boolean {
  return checkSensitivity(text, kept).length > 0;
}
