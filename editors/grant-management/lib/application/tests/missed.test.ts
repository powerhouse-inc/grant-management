import { describe, expect, it } from "vitest";
import { laterCutOffs, missedNeedsReason, reopenDecideBy } from "../missed.js";
import { aCall } from "./fixtures.js";

const cutOff = (dateId: string, at: string) => ({
  dateId,
  at,
  timeKnown: true,
  timeZone: "Europe/Brussels",
});
const call = aCall({
  cutOffs: [
    cutOff("d1", "2027-03-01T15:00:00.000Z"),
    cutOff("d2", "2027-06-01T15:00:00.000Z"),
  ],
});

describe("laterCutOffs", () => {
  it("offers only the deadlines after the one that was missed", () => {
    expect(
      laterCutOffs(call, call.cutOffs[0]).map((each) => each.dateId),
    ).toEqual(["d2"]);
    expect(laterCutOffs(call, call.cutOffs[1])).toEqual([]);
  });

  it("offers every deadline when none was missed, and none without the call", () => {
    expect(laterCutOffs(call, null)).toHaveLength(2);
    expect(laterCutOffs(null, call.cutOffs[0])).toEqual([]);
  });
});

describe("reopenDecideBy", () => {
  it("is three weeks before the new deadline, as a day", () => {
    expect(reopenDecideBy(call.cutOffs[1], "2027-03-10T09:00:00.000Z")).toBe(
      "2027-05-11T00:00:00.000Z",
    );
    expect(reopenDecideBy(null, "2027-03-10T09:00:00.000Z")).toBeNull();
  });
});

describe("missedNeedsReason", () => {
  it("asks why only once, and only for a missed application", () => {
    expect(missedNeedsReason({ stage: "MISSED", missedWhy: null })).toBe(true);
    expect(missedNeedsReason({ stage: "MISSED", missedWhy: "Late." })).toBe(
      false,
    );
    expect(missedNeedsReason({ stage: "PREPARING", missedWhy: null })).toBe(
      false,
    );
  });
});
