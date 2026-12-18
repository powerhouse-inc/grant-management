/**
 * Which funding rate holds for a company (ADR 0031). A call gives one rate
 * for everyone, or the highest rate for each company size. The one rate
 * wins when the call has it; otherwise the rate for the company's size,
 * from its SIZE fact.
 */

export const COMPANY_SIZES = ["MICRO", "SMALL", "MEDIUM", "LARGE"] as const;
export type CompanySizeValue = (typeof COMPANY_SIZES)[number];

/** The highest rate a call allows for one company size, as a percentage. */
export type SizeRateValue = { size: CompanySizeValue; rate: number };

export type FundingRateFor =
  /** The call's one rate, for every applicant. */
  | { kind: "ONE"; rate: number }
  /** The highest rate for the company's size. */
  | {
      kind: "BY_SIZE";
      size: CompanySizeValue;
      rate: number;
      rates: readonly SizeRateValue[];
    }
  /** The call sets rates by size, and the company's size isn't known. */
  | { kind: "SIZE_UNKNOWN"; rates: readonly SizeRateValue[] }
  /** The call sets rates by size, but none for the company's size. */
  | {
      kind: "NO_RATE_FOR_SIZE";
      size: CompanySizeValue;
      rates: readonly SizeRateValue[];
    }
  /** The call gives no rate. */
  | { kind: "NONE" };

/** A size fact's value as a size, or null when it is empty or no size. */
export function sizeOf(
  value: string | null | undefined,
): CompanySizeValue | null {
  const wanted = (value ?? "").trim().toUpperCase();
  return COMPANY_SIZES.find((size) => size === wanted) ?? null;
}

export function fundingRateFor(
  call: {
    fundingRate?: number | null;
    fundingRatesBySize?: readonly SizeRateValue[] | null;
  },
  /** The company's SIZE fact, as it is written. */
  companySize: string | null | undefined,
): FundingRateFor {
  if (call.fundingRate != null) return { kind: "ONE", rate: call.fundingRate };
  const rates = call.fundingRatesBySize ?? [];
  if (rates.length === 0) return { kind: "NONE" };
  const size = sizeOf(companySize);
  if (size === null) return { kind: "SIZE_UNKNOWN", rates };
  const found = rates.find((each) => each.size === size);
  return found === undefined
    ? { kind: "NO_RATE_FOR_SIZE", size, rates }
    : { kind: "BY_SIZE", size, rate: found.rate, rates };
}

/** The rate to work sums out with, or null when none holds for the company. */
export function rateIn(found: FundingRateFor): number | null {
  return found.kind === "ONE" || found.kind === "BY_SIZE" ? found.rate : null;
}
