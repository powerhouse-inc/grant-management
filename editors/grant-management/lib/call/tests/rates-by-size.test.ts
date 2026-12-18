/**
 * A call that sets its funding rate by company size, on the Call screen
 * (ADR 0031): reading it, the own share and its note, the rates listed with
 * the company's marked, a disagreement on one size, and the correction.
 */
import { describe, expect, it } from "vitest";
import { fundingRateFor } from "../../../kit/rules/funding-rate.js";
import { strings } from "../../../ui/strings.js";
import { detailConflicts } from "../conflicts.js";
import {
  detailsCorrection,
  detailsFormOf,
  settledDetailOf,
} from "../corrections.js";
import { ownShare, ownShareNote, sizeRateLines } from "../own-share.js";
import { readCallState } from "../read-call.js";
import { GUIDE, aCall, quote } from "./fixtures.js";

const text = strings.call;
const words = quote("micro and small up to 45%, medium-sized up to 35%", 6);
const rates = [
  { size: "MICRO" as const, rate: 45, source: words },
  { size: "SMALL" as const, rate: 45, source: words },
  { size: "MEDIUM" as const, rate: 35, source: words },
];
const bySizeCall = () =>
  aCall({ fundingRate: null, fundingRatesBySize: rates });

describe("Reading a call's rates by company size", () => {
  it("reads each rate with its quote, and none on a call that has none", () => {
    expect(
      readCallState({
        fundingRatesBySize: [
          ...rates,
          { size: "HUGE", rate: 10, source: words },
          { size: "LARGE", rate: "25", source: words },
          { size: "LARGE", rate: 25 },
        ],
      })?.fundingRatesBySize,
    ).toEqual(rates);
    expect(readCallState({})?.fundingRatesBySize).toBeNull();
  });
});

describe("The own share of a call with rates by company size", () => {
  it("works the share out at the company's rate, and says it is the most the funder pays", () => {
    const found = fundingRateFor(bySizeCall(), "SMALL");
    const share = ownShare({ fundingRate: 45, amountMax: 45000 });
    expect(share).toMatchObject({ cost: 100000, own: 55000 });
    expect(ownShareNote(share, found, "Acme Tools")).toBe(
      "For the largest grant, as a small company: the funder pays up to 45% of the cost and we pay at least the other 55%.",
    );
    const fromBrief = ownShare({
      fundingRate: 45,
      amountMax: 45000,
      cost: 1000,
    });
    expect(ownShareNote(fromBrief, found, "Acme Tools")).toBe(
      "As a small company, the funder pays up to 45% of the project's cost in the brief. We pay at least the other 55%.",
    );
    const whole = ownShare({ fundingRate: 100, amountMax: 45000 });
    expect(
      ownShareNote(
        whole,
        { kind: "BY_SIZE", size: "SMALL", rate: 100, rates },
        "Acme Tools",
      ),
    ).toBe(text.ownShareFullyFundedBySize.replace("{size}", "small"));
  });

  it("says why there is no own share, and points to where the size is set", () => {
    const unknown = fundingRateFor(bySizeCall(), null);
    expect(ownShareNote(null, unknown, "Acme Tools")).toBe(
      "The call's funding rate depends on company size, and the size of Acme Tools isn't set. Set it on the Company screen to work out our own share.",
    );
    expect(ownShareNote(null, unknown, null)).toBe(
      text.ownShareNoCompanyBySize,
    );
    expect(
      ownShareNote(null, fundingRateFor(bySizeCall(), "LARGE"), "Acme Tools"),
    ).toBe(
      "The call sets no funding rate for large companies, so our own share can't be worked out.",
    );
    expect(
      ownShareNote(null, fundingRateFor(bySizeCall(), "MEDIUM"), "Acme Tools"),
    ).toBe(text.ownShareNeedsLargest);
  });

  it("keeps the notes of a call with one rate as they were", () => {
    const one = fundingRateFor(aCall(), "SMALL");
    expect(ownShareNote(null, one, "Acme Tools")).toBe(text.ownShareUnknown);
    expect(ownShareNote(null, { kind: "NONE" }, null)).toBe(
      text.ownShareUnknown,
    );
    const share = ownShare({ fundingRate: 70, amountMax: 70000 });
    expect(ownShareNote(share, one, "Acme Tools")).toBe(
      "For the largest grant: the funder pays 70% of the cost and we pay the other 30%.",
    );
    expect(
      ownShareNote(
        ownShare({ fundingRate: 100, amountMax: 70000 }),
        { kind: "ONE", rate: 100 },
        null,
      ),
    ).toBe(text.ownShareFullyFunded);
    expect(
      ownShareNote(
        ownShare({ fundingRate: 70, amountMax: 70000, cost: 1000 }),
        one,
        null,
      ),
    ).toBe(
      "The funder pays 70% of the project's cost in the brief. We pay the other 30%.",
    );
  });

  it("lists the rates smallest size first, each as up to, with the company's marked", () => {
    expect(sizeRateLines(fundingRateFor(bySizeCall(), "small"))).toEqual([
      { size: "MICRO", name: "Micro", rate: "up to 45%", ours: false },
      { size: "SMALL", name: "Small", rate: "up to 45%", ours: true },
      { size: "MEDIUM", name: "Medium", rate: "up to 35%", ours: false },
    ]);
    expect(
      sizeRateLines(fundingRateFor(bySizeCall(), null)).map(
        (each) => each.ours,
      ),
    ).toEqual([false, false, false]);
    expect(sizeRateLines(fundingRateFor(aCall(), "SMALL"))).toEqual([]);
  });
});

describe("Where the call's files disagree on a rate by size", () => {
  const small = {
    field: "fundingRatesBySize.SMALL",
    kept: { value: 45, source: quote("small companies up to 45%", 2) },
    others: [{ value: 40, source: quote("small firms up to 40%", 9) }],
  };

  it("names the size and says up to", () => {
    const [line] = detailConflicts(aCall({ conflicts: [small] }));
    expect(line.detail).toBe("the funding rate for small companies");
    expect(line.sentence).toBe(
      "Files disagree on the funding rate for small companies: we kept up to 45% from Guide for applicants, p. 2; Guide for applicants, p. 9 says up to 40%.",
    );
    expect(settledDetailOf(line.field)).toBe("fundingRatesBySize");
    expect(settledDetailOf("amountMax")).toBe("amountMax");
  });

  it("goes once a person set the rates by size", () => {
    expect(
      detailConflicts(
        aCall({ conflicts: [small], setByPerson: ["fundingRatesBySize"] }),
      ),
    ).toEqual([]);
  });
});

describe("Correcting the rates by company size", () => {
  it("fills the form from the call, with the first rate's quote", () => {
    const form = detailsFormOf(bySizeCall());
    expect(form.ratesBySize).toEqual({
      MICRO: "45",
      SMALL: "45",
      MEDIUM: "35",
      LARGE: "",
    });
    expect(form).toMatchObject({
      ratesFileId: GUIDE,
      ratesPage: "6",
      ratesWords: words.words,
    });
    expect(detailsFormOf(aCall())).toMatchObject({
      ratesBySize: { MICRO: "", SMALL: "", MEDIUM: "", LARGE: "" },
      ratesFileId: GUIDE,
      ratesPage: "",
      ratesWords: "",
    });
  });

  it("sends nothing when the rates don't change, and all of them when one does", () => {
    const call = bySizeCall();
    const form = detailsFormOf(call);
    expect(detailsCorrection(call, form)).toEqual({ ok: true, value: null });
    const large = quote("large companies up to 25%", 7);
    const changed = detailsCorrection(call, {
      ...form,
      ratesBySize: { ...form.ratesBySize, SMALL: "", LARGE: "25" },
      ratesPage: "7",
      ratesWords: ` ${large.words} `,
    });
    expect(changed).toEqual({
      ok: true,
      value: {
        fundingRatesBySize: [
          rates[0],
          rates[2],
          { size: "LARGE", rate: 25, source: large },
        ],
      },
    });
  });

  it("sends unchanged rates when they settle a disagreement, and empties them all", () => {
    const call = bySizeCall();
    const form = detailsFormOf(call);
    expect(detailsCorrection(call, form, ["fundingRatesBySize"])).toEqual({
      ok: true,
      value: { fundingRatesBySize: rates },
    });
    expect(
      detailsCorrection(call, {
        ...form,
        ratesBySize: { MICRO: "", SMALL: "", MEDIUM: "", LARGE: "" },
      }),
    ).toEqual({ ok: true, value: { fundingRatesBySize: [] } });
  });

  it("refuses a rate that is no percentage, and a new rate without the funder's words", () => {
    const call = bySizeCall();
    const form = detailsFormOf(call);
    for (const typed of ["120", "lots", "-3"]) {
      expect(
        detailsCorrection(call, {
          ...form,
          ratesBySize: { ...form.ratesBySize, LARGE: typed },
        }),
      ).toEqual({ ok: false, message: text.formRateNeeded });
    }
    expect(
      detailsCorrection(call, {
        ...form,
        ratesBySize: { ...form.ratesBySize, LARGE: "25" },
        ratesWords: "  ",
      }),
    ).toEqual({ ok: false, message: text.formRatesQuoteNeeded });
    expect(
      detailsCorrection(call, {
        ...form,
        ratesBySize: { ...form.ratesBySize, LARGE: "25" },
        ratesPage: "page two",
      }),
    ).toEqual({ ok: false, message: text.formPageNeeded });
    const unclear = detailsCorrection(call, {
      ...form,
      ratesBySize: { ...form.ratesBySize, LARGE: "12.500" },
    });
    expect(unclear.ok).toBe(false);
  });
});
