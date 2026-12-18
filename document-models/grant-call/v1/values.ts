/**
 * Small helpers the Grant Call reducers share: comparing two values,
 * turning a quote from an input into the quote the state holds, and
 * checking the funding rates a call sets by company size.
 */
import type { InputOf, SourceOf } from "document-model";
import type {
  Quote,
  QuoteInput,
  SizeRate,
  SizeRateInput,
} from "./definition.js";
import { DuplicateSize, InvalidRate, MissingWords } from "./errors.js";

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

/**
 * The funding rates by company size, as the state keeps them. Refuses a
 * rate outside 0 to 100, two rates for one size and a quote without words.
 */
export function sizeRatesOf(
  given: readonly InputOf<typeof SizeRateInput>[] | null | undefined,
): SourceOf<typeof SizeRate>[] {
  const rates = given ?? [];
  const outside = rates.find((each) => !(each.rate >= 0 && each.rate <= 100));
  if (outside !== undefined) {
    throw new InvalidRate(
      `The funding rate for ${outside.size} companies, ${outside.rate}%, is not between 0% and 100%.`,
    );
  }
  const sizes = rates.map((each) => each.size);
  const twice = sizes.find((size, index) => sizes.indexOf(size) !== index);
  if (twice !== undefined) {
    throw new DuplicateSize(
      `Two funding rates are given for ${twice} companies.`,
    );
  }
  if (rates.some((each) => !hasWords(each.source))) {
    throw new MissingWords(
      "A funding rate for a company size quotes no words of the call.",
    );
  }
  return rates.map((each) => ({
    size: each.size,
    rate: each.rate,
    source: toQuote(each.source),
  }));
}
