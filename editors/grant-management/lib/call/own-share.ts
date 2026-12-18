/**
 * What we would pay ourselves. The funder pays a share of the eligible
 * costs, the funding rate, up to the call's largest grant. The rest is our
 * own share. With a project cost from the brief the sum is for that
 * project. Without one it is for the largest grant the call gives.
 *
 * A call may set the rate by company size instead (ADR 0031). Those are
 * the most the funder pays, so the screen says "up to", and our own share
 * at that rate is the least we pay.
 */
import { checkBudget } from "../../kit/rules/check-budget.js";
import { COMPANY_SIZES } from "../../kit/rules/funding-rate.js";
import type {
  CompanySizeValue,
  FundingRateFor,
} from "../../kit/rules/funding-rate.js";
import { strings } from "../../ui/strings.js";
import { companySizes } from "../../ui/vocabulary.js";
import { fill } from "./text.js";

const text = strings.call;

export type OwnShare = {
  /** Where the project cost comes from: the brief, or the largest grant at the funding rate. */
  basis: "BRIEF" | "LARGEST_GRANT";
  /** The funding rate as a percentage: 70 means the funder pays 70%. */
  rate: number;
  cost: number;
  /** What the funder would pay. */
  grant: number;
  /** What we would pay. */
  own: number;
  /** True when the call's largest grant is less than the rate would give. */
  capped: boolean;
};

const cents = (amount: number) => Math.round(amount * 100);

export function ownShare(input: {
  fundingRate: number | null | undefined;
  amountMax: number | null | undefined;
  /** The project's cost from the brief, when there is one. */
  cost?: number | null;
}): OwnShare | null {
  const rate = input.fundingRate ?? null;
  if (rate === null || rate <= 0 || rate > 100) return null;
  const largest = input.amountMax ?? null;
  const cost = input.cost ?? null;

  if (cost !== null && cost > 0) {
    // The rule that checks a budget also says what the rate allows, so both give one answer.
    const byRate = checkBudget({
      lines: [{ id: "cost", amount: cost, eligible: true }],
      requested: null,
      call: { fundingRate: rate },
    }).maxRequest;
    /* v8 ignore next -- a rate was given, so the rule always answers */
    if (byRate === null) return null;
    const capped = largest !== null && largest < byRate;
    const grant = capped ? largest : byRate;
    return {
      basis: "BRIEF",
      rate,
      cost,
      grant,
      own: (cents(cost) - cents(grant)) / 100,
      capped,
    };
  }

  if (largest === null || largest <= 0) return null;
  const costCents = Math.round((cents(largest) * 100) / rate);
  return {
    basis: "LARGEST_GRANT",
    rate,
    cost: costCents / 100,
    grant: largest,
    own: (costCents - cents(largest)) / 100,
    capped: false,
  };
}

/**
 * The sentence under the sums: how the own share was worked out, or why it
 * can't be. Without it a person sees only "Not known yet".
 * @param company the name of the company the call is considered for, or null when none is chosen
 */
export function ownShareNote(
  share: OwnShare | null,
  found: FundingRateFor,
  company: string | null,
): string {
  if (share === null) {
    if (found.kind === "SIZE_UNKNOWN") {
      return company === null
        ? text.ownShareNoCompanyBySize
        : fill(text.ownShareSizeUnknown, { company });
    }
    if (found.kind === "NO_RATE_FOR_SIZE") {
      return fill(text.ownShareNoRateForSize, {
        size: text.sizeInSentence[found.size],
      });
    }
    return found.kind === "BY_SIZE" && found.rate > 0
      ? text.ownShareNeedsLargest
      : text.ownShareUnknown;
  }
  const values = { rate: share.rate, own: 100 - share.rate };
  if (found.kind === "BY_SIZE") {
    const size = text.sizeInSentence[found.size];
    if (share.rate >= 100)
      return fill(text.ownShareFullyFundedBySize, { size });
    return fill(
      share.basis === "BRIEF"
        ? text.ownShareFromBriefBySize
        : text.ownShareFromLargestBySize,
      { ...values, size },
    );
  }
  if (share.rate >= 100) return text.ownShareFullyFunded;
  return fill(
    share.basis === "BRIEF" ? text.ownShareFromBrief : text.ownShareFromLargest,
    values,
  );
}

export type SizeRateLine = {
  size: CompanySizeValue;
  /** The size as the Company screen names it. */
  name: string;
  /** Such as "up to 45%". */
  rate: string;
  /** The size of the company the call is considered for. */
  ours: boolean;
};

/** The call's rates by size, smallest size first, the company's marked. Empty for a call with one rate. */
export function sizeRateLines(found: FundingRateFor): SizeRateLine[] {
  if (found.kind === "ONE" || found.kind === "NONE") return [];
  const ours = found.kind === "SIZE_UNKNOWN" ? null : found.size;
  return COMPANY_SIZES.flatMap((size) => {
    const given = found.rates.find((each) => each.size === size);
    return given === undefined
      ? []
      : [
          {
            size,
            name: companySizes[size][0],
            rate: fill(text.rateUpTo, { rate: given.rate }),
            ours: size === ours,
          },
        ];
  });
}
