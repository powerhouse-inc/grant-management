import { describe, expect, it } from "vitest";
import { testInWords } from "../test-words.js";

describe("a condition's test in words", () => {
  it.each([
    [
      { fact: "COUNTRY", op: "ONE_OF", values: ["SI", "AT"], year: null },
      "Code checks: Country one of SI, AT",
    ],
    [
      { fact: "EMPLOYEES", op: "AT_MOST", values: ["250"], year: null },
      "Code checks: Employees at most 250",
    ],
    [
      { fact: "TURNOVER", op: "BETWEEN", values: ["1000", "5000"], year: 2025 },
      "Code checks: Turnover in 2025 between 1000 and 5000",
    ],
    [
      {
        fact: "BALANCE_SHEET_TOTAL",
        op: "AT_MOST",
        values: ["43000000"],
        year: 2025,
      },
      "Code checks: Balance sheet total in 2025 at most 43000000",
    ],
    [
      { fact: "SIZE", op: "NONE_OF", values: ["LARGE"], year: null },
      "Code checks: Size of the company none of LARGE",
    ],
  ] as const)("says %o as %j", (test, words) => {
    expect(testInWords({ ...test, values: [...test.values] })).toBe(words);
  });
});
