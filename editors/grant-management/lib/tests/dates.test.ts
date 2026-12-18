import { describe, expect, it } from "vitest";
import {
  currentMonthUtc,
  dayHere,
  dayPart,
  diffDaysUtc,
  formatDay,
  formatDayHere,
  isDayString,
  toMidnightUtc,
  todayAsDay,
  todayUtc,
} from "../dates.js";

describe("dates", () => {
  it("validates calendar days and rejects impossible dates", () => {
    expect(isDayString("2026-11-01")).toBe(true);
    expect(isDayString("2024-02-29")).toBe(true);
    expect(isDayString("2026-02-29")).toBe(false);
    expect(isDayString("2026-13-01")).toBe(false);
    expect(isDayString("not-a-date")).toBe(false);
  });

  it("converts days to midnight UTC", () => {
    expect(toMidnightUtc("2026-11-01")).toBe("2026-11-01T00:00:00.000Z");
    expect(toMidnightUtc("2026-11-01T15:30:00.000Z")).toBe(
      "2026-11-01T00:00:00.000Z",
    );
    expect(() => toMidnightUtc("2026-02-30")).toThrow("Invalid day");
  });

  it("extracts and formats the UTC day without local timezone conversion", () => {
    expect(dayPart("2026-11-01T00:00:00.000Z")).toBe("2026-11-01");
    expect(dayPart("2026-11-01T23:59:59.000Z")).toBe("2026-11-01");
    expect(dayPart(null)).toBe("");
    expect(formatDay("2026-11-01T00:00:00.000Z")).toBe("1 Nov 2026");
    expect(formatDay("2026-01-15")).toBe("15 Jan 2026");
    expect(formatDay(undefined)).toBe("");
  });

  it("computes UTC day differences and current UTC date/month", () => {
    expect(diffDaysUtc("2026-12-01", "2026-12-31T00:00:00.000Z")).toBe(30);
    expect(diffDaysUtc("2026-12-17", "2026-12-16")).toBe(-1);
    expect(diffDaysUtc("2026-12-17", "bad")).toBeNull();
    const fixed = new Date("2026-12-17T23:45:00.000Z");
    expect(todayUtc(fixed)).toBe("2026-12-17");
    expect(currentMonthUtc(fixed)).toBe("2026-12");
  });

  it("shows a stored day as it is and a moment as the day where we are", () => {
    expect(dayHere("2026-10-10T00:00:00.000Z")).toBe("2026-10-10");
    expect(dayHere("2026-10-10T00:00:00.000Z", "America/New_York")).toBe(
      "2026-10-10",
    );
    // Half past midnight in Ljubljana is still the day before in UTC.
    expect(dayHere("2026-12-17T23:30:00.000Z")).toBe("2026-12-18");
    expect(formatDayHere("2026-12-17T23:30:00.000Z")).toBe("18 Dec 2026");
    expect(formatDayHere("2026-12-17T12:00:00.000Z")).toBe("17 Dec 2026");
    expect(dayHere("2026-11-01")).toBe("2026-11-01");
    expect(dayHere(null)).toBe("");
    expect(dayHere("not a day")).toBe("");
  });

  it("stores today where we are as midnight UTC", () => {
    const lateEvening = new Date("2026-03-08T23:30:00.000Z");
    expect(todayAsDay(lateEvening, "Europe/Ljubljana")).toBe(
      "2026-03-09T00:00:00.000Z",
    );
    expect(todayAsDay(lateEvening, "America/Los_Angeles")).toBe(
      "2026-03-08T00:00:00.000Z",
    );
  });
});
