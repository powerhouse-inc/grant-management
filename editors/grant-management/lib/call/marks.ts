/**
 * Who wrote what the Call screen shows about the call: a reading by AI or a
 * person, and what a job's note on the company's fit is about. An AI-made
 * statement stays marked as AI's, even after a person corrected it.
 */
import { strings } from "../../ui/strings.js";
import type { CallState } from "./types.js";

const text = strings.call;

/** The details a person corrects in the details dialog, by the names it shows. */
const DETAIL_NAMES: Partial<Record<string, string>> = {
  title: text.fieldTitle,
  funder: text.fieldFunder,
  programme: text.fieldProgramme,
  url: text.fieldLink,
  summary: text.fieldSummary,
  status: text.fieldStatus,
  languages: text.fieldLanguages,
  rolling: text.fieldRolling,
  amountMin: text.fieldAmountMin,
  amountMax: text.fieldAmountMax,
  currency: text.fieldCurrency,
  fundingRate: text.fieldFundingRate,
  fundingRatesBySize: text.ratesBySizeHeading,
  threshold: text.fieldThreshold,
};

/**
 * How the call's summary came to be. AI when a reading wrote it and no
 * person set it; AI_CORRECTED when a person corrected a summary a reading
 * wrote; PERSON when a person wrote it on a call never read.
 */
export type SummaryBy = "AI" | "AI_CORRECTED" | "PERSON";

export function summaryBy(
  call: Pick<CallState, "reading" | "readWith" | "setByPerson">,
): SummaryBy {
  const byPerson = call.setByPerson.includes("summary");
  const read = call.reading !== "NOT_READ" || Boolean(call.readWith);
  if (!byPerson) return "AI";
  return read ? "AI_CORRECTED" : "PERSON";
}

/** A job's note on whether the call suits the company. Never a score. */
export type FitNote = {
  fits: boolean;
  because: string;
  /** True when the note was written for an earlier version of the call. */
  older: boolean;
};

export function fitNote(
  fit: { fits: boolean; because: string; callVersion: number } | undefined,
  call: Pick<CallState, "version">,
): FitNote | null {
  if (fit === undefined) return null;
  return {
    fits: fit.fits,
    because: fit.because,
    older: fit.callVersion < call.version,
  };
}

/**
 * The details a person set, by the names the details dialog shows. Ids the
 * person never sees, and the AI rule, which has its own mark, are left out.
 * So is the link while it is still the page the call was added by, which is
 * also one of its files: adding a call by its link corrects nothing.
 */
export function personSetDetails(
  call: Pick<CallState, "setByPerson" | "url" | "files">,
): string[] {
  const addedBy =
    call.url != null && call.files.some((file) => file.url === call.url);
  return call.setByPerson.flatMap((field) => {
    if (field === "url" && addedBy) return [];
    const name = DETAIL_NAMES[field];
    return name === undefined ? [] : [name];
  });
}
