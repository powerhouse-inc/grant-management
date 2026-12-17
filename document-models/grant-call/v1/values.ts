/**
 * Small helpers the Grant Call reducers share: comparing two values, and
 * turning a quote from an input into the quote the state holds.
 */
import type { InputOf, SourceOf } from "document-model";
import type { Quote, QuoteInput } from "./definition.js";

type QuoteValue = SourceOf<typeof Quote>;
type QuoteGiven = InputOf<typeof QuoteInput>;

/**
 * Whether two plain values hold the same data, whatever the order of their
 * keys. A store may hand a document back with its keys in another order.
 */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (
    typeof a !== "object" ||
    typeof b !== "object" ||
    a === null ||
    b === null
  ) {
    return false;
  }
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b, key) && same(Reflect.get(a, key), Reflect.get(b, key)),
    )
  );
}

/** Whether the quote holds any of the call's words. */
export function hasWords(quote: { words: string }): boolean {
  return quote.words.trim() !== "";
}

export function toQuote(quote: QuoteGiven): QuoteValue {
  return {
    fileId: quote.fileId,
    page: quote.page ?? null,
    words: quote.words,
  };
}

/** A quote without words is no source, so it becomes null. */
export function quoteOrNull(
  quote: QuoteGiven | null | undefined,
): QuoteValue | null {
  return quote != null && hasWords(quote) ? toQuote(quote) : null;
}
