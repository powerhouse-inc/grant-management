/**
 * A call that sets its funding rate by company size (ADR 0031): a reading
 * records the rates, a person corrects them, and a later reading leaves a
 * person's rates alone. The funder and its words are invented.
 */
import { describe, expect, it } from "vitest";
import { ALICE, SERVER, signed } from "../../../../tests/support/signed.js";
import { DuplicateSize, InvalidRate, MissingWords } from "../errors.js";
import {
  MONDAY,
  TUESDAY,
  actions,
  guide,
  last,
  nothingRead,
  quote,
  run,
} from "./fixtures.js";

const words = quote(
  "micro and small companies up to 45%, medium-sized up to 35%, large up to 25% of eligible costs",
  6,
);
const read = [
  { size: "MICRO" as const, rate: 45, source: words },
  { size: "SMALL" as const, rate: 45, source: words },
  { size: "MEDIUM" as const, rate: 35, source: words },
  { size: "LARGE" as const, rate: 25, source: words },
];
const byPerson = [
  {
    size: "SMALL" as const,
    rate: 50,
    source: quote("small companies up to 50%", 7),
  },
];

const asked = (at = MONDAY) =>
  run(actions.addCallFile(guide), actions.requestReading({ at }));

const recorded = (rates = read) =>
  run(
    asked(),
    actions.recordReading({
      ...nothingRead,
      askedAt: MONDAY,
      fundingRatesBySize: rates,
    }),
  );

describe("Grant Call v1: funding rates by company size", () => {
  it("starts with none", () => {
    expect(asked().state.global.fundingRatesBySize).toBeNull();
  });

  it("keeps a reading's rates without a new call version, and a new reading replaces them", () => {
    const first = recorded();
    expect(first.state.global.fundingRatesBySize).toStrictEqual(read);
    expect(first.state.global.version).toBe(0);
    const again = run(
      first,
      actions.requestReading({ at: TUESDAY }),
      actions.recordReading({ ...nothingRead, askedAt: TUESDAY }),
    );
    expect(again.state.global.fundingRatesBySize).toStrictEqual([]);
  });

  it("keeps a failed reading's rates when it gives them, and the last ones when it doesn't", () => {
    const failed = run(
      asked(),
      actions.failReading({
        tryAgain: false,
        why: "NO_ITEMS",
        askedAt: MONDAY,
        fundingRatesBySize: read,
      }),
    );
    expect(failed.state.global.fundingRatesBySize).toStrictEqual(read);
    const later = run(
      failed,
      actions.requestReading({ at: TUESDAY }),
      actions.failReading({ tryAgain: true, askedAt: TUESDAY }),
    );
    expect(later.state.global.fundingRatesBySize).toStrictEqual(read);
  });

  it("refuses a rate below 0% or above 100%", () => {
    for (const rate of [-1, 100.5]) {
      const document = recorded([{ ...read[0], rate }]);
      expect(InvalidRate.is(last(document))).toBe(true);
      expect(document.state.global.fundingRatesBySize).toBeNull();
      expect(document.state.global.reading).toBe("NOT_READ");
    }
    const whole = recorded([
      { ...read[0], rate: 100 },
      { ...read[3], rate: 0 },
    ]);
    expect(last(whole)?.error).toBeUndefined();
  });

  it("refuses two rates for one size", () => {
    const document = recorded([read[1], { ...read[1], rate: 40 }]);
    expect(DuplicateSize.is(last(document))).toBe(true);
    expect(document.state.global.fundingRatesBySize).toBeNull();
  });

  it("refuses a rate whose quote has no words", () => {
    const document = recorded([{ ...read[0], source: quote("  ") }]);
    expect(MissingWords.is(last(document))).toBe(true);
    const failed = run(
      asked(),
      actions.failReading({
        tryAgain: false,
        askedAt: MONDAY,
        fundingRatesBySize: [{ ...read[0], source: quote("") }],
      }),
    );
    expect(MissingWords.is(last(failed))).toBe(true);
    expect(failed.state.global.reading).toBe("NOT_READ");
  });

  it("lets a person correct the rates, and a later reading leaves them alone", () => {
    const corrected = run(
      recorded(),
      actions.correctDetails({ fundingRatesBySize: byPerson }),
    );
    expect(corrected.state.global.fundingRatesBySize).toStrictEqual(byPerson);
    expect(corrected.state.global.setByPerson).toStrictEqual([
      "fundingRatesBySize",
    ]);
    expect(corrected.state.global.version).toBe(0);
    const reread = run(
      corrected,
      actions.requestReading({ at: TUESDAY }),
      actions.recordReading({
        ...nothingRead,
        askedAt: TUESDAY,
        fundingRatesBySize: read,
      }),
      actions.failReading({ tryAgain: false, fundingRatesBySize: read }),
    );
    expect(reread.state.global.fundingRatesBySize).toStrictEqual(byPerson);
  });

  it("lets a person empty the rates, and keeps them empty", () => {
    const emptied = run(
      recorded(),
      actions.correctDetails({ fundingRatesBySize: null }),
      actions.requestReading({ at: TUESDAY }),
      actions.recordReading({
        ...nothingRead,
        askedAt: TUESDAY,
        fundingRatesBySize: read,
      }),
    );
    expect(emptied.state.global.fundingRatesBySize).toStrictEqual([]);
    expect(emptied.state.global.setByPerson).toStrictEqual([
      "fundingRatesBySize",
    ]);
  });

  it("leaves the rates alone when a correction doesn't name them", () => {
    const document = run(
      recorded(),
      actions.correctDetails({ title: "Tools" }),
    );
    expect(document.state.global.fundingRatesBySize).toStrictEqual(read);
    expect(document.state.global.setByPerson).toStrictEqual(["title"]);
  });

  it("checks a person's rates as it checks a reading's", () => {
    const tooHigh = run(
      recorded(),
      actions.correctDetails({
        title: "Tools",
        fundingRatesBySize: [{ ...byPerson[0], rate: 120 }],
      }),
    );
    expect(InvalidRate.is(last(tooHigh))).toBe(true);
    expect(tooHigh.state.global.title).toBeNull();
    const twice = run(
      recorded(),
      actions.correctDetails({
        fundingRatesBySize: [byPerson[0], byPerson[0]],
      }),
    );
    expect(DuplicateSize.is(last(twice))).toBe(true);
    const wordless = run(
      recorded(),
      actions.correctDetails({
        fundingRatesBySize: [{ ...byPerson[0], source: quote(" ") }],
      }),
    );
    expect(MissingWords.is(last(wordless))).toBe(true);
    expect(wordless.state.global.fundingRatesBySize).toStrictEqual(read);
  });

  it("takes a correction unsigned or signed alike, as for every detail of a call", () => {
    const correct = actions.correctDetails({ fundingRatesBySize: byPerson });
    const unsigned = run(recorded(), correct);
    for (const address of [ALICE, SERVER]) {
      const document = run(recorded(), signed(correct, address));
      expect(last(document)?.error).toBeUndefined();
      expect(document.state.global).toStrictEqual(unsigned.state.global);
    }
  });
});
