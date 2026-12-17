/**
 * What we would pay ourselves. The funder pays a share of the eligible
 * costs, the funding rate, up to the call's largest grant. The rest is our
 * own share. With a project cost from the brief the sum is for that
 * project. Without one it is for the largest grant the call gives.
 */
import { checkBudget } from "../../kit/rules/check-budget.js";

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
