/**
 * The words of a text that carry meaning. Suggest compares a call with what
 * a company does by them, and Results a call with a funded project.
 */
const BETWEEN_WORDS = /[^\p{L}\p{N}]+/u;

/** Words that say nothing about what a call or a company is about. */
const COMMON = new Set(
  "about also and are been call calls european for from funding grant grants have into more open other programme programmes project projects support that their this through under will with within your".split(
    " ",
  ),
);

/** The words of four letters or more, in lower case, without the common ones. */
export function wordsOf(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(BETWEEN_WORDS)
      .filter((word) => word.length >= 4 && !COMMON.has(word)),
  );
}
