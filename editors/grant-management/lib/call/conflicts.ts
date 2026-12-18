/**
 * Where the parts of the last reading disagreed (ADR 0030): a detail two
 * files gave different proven values for. The Call screen says what was
 * kept and what the other files say, with their quotes, until a person sets
 * the detail themselves.
 */
import { strings } from "../../ui/strings.js";
import { settledDetailOf } from "./corrections.js";
import { fill, money, plainAmount, plainNumber } from "./text.js";
import type { CallQuote, CallState } from "./types.js";

const text = strings.call;

/**
 * The details a reading proves with a quote, so two files can disagree on
 * them. A rate for one company size is a detail of its own, such as
 * fundingRatesBySize.SMALL (ADR 0031).
 */
export type ConflictField = keyof typeof text.conflictDetails;

const isConflictField = (field: string): field is ConflictField =>
  Object.hasOwn(text.conflictDetails, field);

export type ConflictSource = {
  quote: CallQuote;
  /** The file's name, or a note when the call no longer lists it. */
  file: string;
  /** The value as the screen writes it. */
  value: string;
};

export type ConflictLine = {
  field: ConflictField;
  /** The detail as a sentence names it, such as "the funding rate". */
  detail: string;
  kept: ConflictSource;
  others: ConflictSource[];
  /** The whole notice in one sentence. */
  sentence: string;
};

function valueText(
  field: ConflictField,
  value: number,
  currency: string | null | undefined,
): string {
  if (field === "fundingRate") {
    return fill(text.conflictRate, { rate: plainNumber(value) });
  }
  // A rate by size is the most the funder pays.
  if (field.startsWith("fundingRatesBySize")) {
    return fill(text.conflictRateUpTo, { rate: plainNumber(value) });
  }
  if (field === "threshold") {
    return fill(text.conflictPoints, { points: plainNumber(value) });
  }
  return (currency ?? "").trim() === ""
    ? plainAmount(value)
    : money(value, currency);
}

function sourceText({ file, quote }: ConflictSource): string {
  return quote.page == null
    ? file
    : fill(text.conflictSource, { file, page: quote.page });
}

/** The disagreements still to check: a detail a person set is theirs, so its notice goes. */
export function detailConflicts(
  call: Pick<CallState, "conflicts" | "files" | "setByPerson" | "currency">,
): ConflictLine[] {
  return (call.conflicts ?? []).flatMap(({ field, kept, others }) => {
    if (
      !isConflictField(field) ||
      call.setByPerson.includes(settledDetailOf(field))
    ) {
      return [];
    }
    const source = (given: {
      value: number;
      source: CallQuote;
    }): ConflictSource => ({
      quote: given.source,
      file:
        call.files.find((file) => file.id === given.source.fileId)?.name ??
        text.unknownFile,
      value: valueText(field, given.value, call.currency),
    });
    const keptSource = source(kept);
    const otherSources = others.map(source);
    const detail = text.conflictDetails[field];
    return [
      {
        field,
        detail,
        kept: keptSource,
        others: otherSources,
        sentence: fill(text.conflictLine, {
          detail,
          value: keptSource.value,
          source: sourceText(keptSource),
          others: otherSources
            .map((other) =>
              fill(text.conflictOther, {
                source: sourceText(other),
                value: other.value,
              }),
            )
            .join("; "),
        }),
      },
    ];
  });
}
