import { describe, expect, it } from "vitest";
import { fundingRateFor, rateIn } from "../funding-rate.js";

const bySize = [
  { size: "MICRO" as const, rate: 45 },
  { size: "SMALL" as const, rate: 45 },
  { size: "MEDIUM" as const, rate: 35 },
];

describe("The funding rate for a company", () => {
  it("is the call's one rate when it has one, whatever the company's size", () => {
    expect(
      fundingRateFor({ fundingRate: 70, fundingRatesBySize: bySize }, "LARGE"),
    ).toEqual({ kind: "ONE", rate: 70 });
    expect(fundingRateFor({ fundingRate: 0 }, null)).toEqual({
      kind: "ONE",
      rate: 0,
    });
  });

  it("is the rate for the company's size when the call sets rates by size", () => {
    expect(
      fundingRateFor(
        { fundingRate: null, fundingRatesBySize: bySize },
        " medium ",
      ),
    ).toEqual({ kind: "BY_SIZE", size: "MEDIUM", rate: 35, rates: bySize });
  });

  it("says when the company's size isn't known, with the call's rates", () => {
    for (const size of [null, undefined, "", "huge"]) {
      expect(
        fundingRateFor({ fundingRate: null, fundingRatesBySize: bySize }, size),
      ).toEqual({ kind: "SIZE_UNKNOWN", rates: bySize });
    }
  });

  it("says when the call sets no rate for the company's size", () => {
    expect(
      fundingRateFor(
        { fundingRate: null, fundingRatesBySize: bySize },
        "LARGE",
      ),
    ).toEqual({ kind: "NO_RATE_FOR_SIZE", size: "LARGE", rates: bySize });
  });

  it("is none when the call gives no rate at all", () => {
    for (const fundingRatesBySize of [null, undefined, []]) {
      expect(
        fundingRateFor({ fundingRate: null, fundingRatesBySize }, "SMALL"),
      ).toEqual({ kind: "NONE" });
    }
  });

  it("gives the rate to work with, or null", () => {
    expect(rateIn({ kind: "ONE", rate: 70 })).toBe(70);
    expect(
      rateIn({ kind: "BY_SIZE", size: "SMALL", rate: 45, rates: bySize }),
    ).toBe(45);
    expect(rateIn({ kind: "SIZE_UNKNOWN", rates: bySize })).toBeNull();
    expect(rateIn({ kind: "NONE" })).toBeNull();
  });
});
