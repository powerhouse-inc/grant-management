import { describe, expect, it } from "vitest";
import { readNumber } from "../numbers.js";
import type { NumberKind } from "../numbers.js";

const value = (typed: string, kind: NumberKind) => {
  const read = readNumber(typed, kind);
  return read.ok ? read.value : read.problem;
};

describe("readNumber", () => {
  it.each([
    ["", null],
    ["  ", null],
    ["50000", 50000],
    ["50 000", 50000],
    ["50 000", 50000],
    ["50 000", 50000],
    ["50'000", 50000],
    ["50,000", 50000],
    ["50.000", 50000],
    ["1.000.000", 1000000],
    ["1,000,000", 1000000],
    ["12.500,50", 12500.5],
    ["12,500.50", 12500.5],
    ["12 500,50", 12500.5],
    ["12,5", 12.5],
    ["70", 70],
    ["0.125", "NOT_A_NUMBER"],
    ["12.505", 12505],
    ["1,2345", "NOT_A_NUMBER"],
    ["1,23,456", "NOT_A_NUMBER"],
    ["1.5.5", "NOT_A_NUMBER"],
    ["12.500.50,5,5", "NOT_A_NUMBER"],
    ["-5", "NOT_A_NUMBER"],
    ["1e5", "NOT_A_NUMBER"],
    ["fifty", "NOT_A_NUMBER"],
    ["50,", "NOT_A_NUMBER"],
  ])("reads the amount %j as %j", (typed, expected) => {
    expect(value(typed, "AMOUNT")).toBe(expected);
  });

  it.each([
    ["70", 70],
    ["70.5", 70.5],
    ["70,5", 70.5],
    ["0.125", 0.125],
    ["1,5000", 1.5],
    ["12.500", "AMBIGUOUS"],
    ["12,500", "AMBIGUOUS"],
    ["12,500.5", 12500.5],
    ["1 000", 1000],
    ["1 000,5", 1000.5],
    ["many", "NOT_A_NUMBER"],
  ])("reads the rate or points %j as %j", (typed, expected) => {
    expect(value(typed, "DECIMAL")).toBe(expected);
  });

  it.each([
    ["7", 7],
    ["1,000", 1000],
    ["1 000", 1000],
    ["1.5", "NOT_A_NUMBER"],
    ["2,5", "NOT_A_NUMBER"],
    ["seven", "NOT_A_NUMBER"],
  ])("reads the whole number %j as %j", (typed, expected) => {
    expect(value(typed, "WHOLE")).toBe(expected);
  });
});
