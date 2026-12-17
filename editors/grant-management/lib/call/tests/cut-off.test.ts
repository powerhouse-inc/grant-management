import { describe, expect, it } from "vitest";
import {
  aimedCutOff,
  cutOffsOf,
  decideByForm,
  defaultDecideBy,
  hasPassed,
  laterCutOffs,
} from "../cut-off.js";
import { aCall, date, NOW } from "./fixtures.js";

const spring = date("spring", { at: "2027-05-14T15:00:00.000Z" });
const autumn = date("autumn", { at: "2027-10-01T15:00:00.000Z" });
const call = aCall({
  dates: [
    autumn,
    spring,
    date("opens", { kind: "OPENS", at: "2027-02-01T08:00:00.000Z" }),
    date("old", { at: "2027-01-10T15:00:00.000Z", gone: true }),
  ],
});

describe("cutOffsOf", () => {
  it("gives the deadlines the call still has, the earliest first", () => {
    expect(cutOffsOf(call).map((each) => each.dateId)).toEqual([
      "spring",
      "autumn",
    ]);
  });
});

describe("aimedCutOff", () => {
  it("picks the next deadline when none was chosen", () => {
    expect(aimedCutOff(call, null, NOW)?.dateId).toBe("spring");
  });

  it("keeps a chosen deadline and takes its time from the call", () => {
    expect(aimedCutOff(call, { dateId: "autumn" }, NOW)).toEqual({
      dateId: "autumn",
      at: autumn.at,
      timeKnown: true,
      timeZone: "Europe/Vienna",
    });
  });

  it("picks again when the chosen deadline is no longer given", () => {
    expect(aimedCutOff(call, { dateId: "old" }, NOW)?.dateId).toBe("spring");
  });

  it("gives the last deadline once all have passed", () => {
    expect(aimedCutOff(call, null, "2028-01-01T00:00:00.000Z")?.dateId).toBe(
      "autumn",
    );
  });

  it("gives none for a call without a deadline", () => {
    expect(aimedCutOff(aCall(), null, NOW)).toBeNull();
  });
});

describe("defaultDecideBy", () => {
  const cutOff = cutOffsOf(call)[0];

  it("is three weeks before the deadline, as midnight UTC", () => {
    expect(defaultDecideBy(cutOff, NOW)).toBe("2027-04-23T00:00:00.000Z");
  });

  it("is two days from today when less than three weeks are left", () => {
    expect(defaultDecideBy(cutOff, "2027-05-01T09:00:00.000Z")).toBe(
      "2027-05-03T00:00:00.000Z",
    );
  });

  it("is never after the deadline's own day", () => {
    expect(defaultDecideBy(cutOff, "2027-05-13T09:00:00.000Z")).toBe(
      "2027-05-14T00:00:00.000Z",
    );
  });

  it("is nothing without a deadline, so the screen asks", () => {
    expect(defaultDecideBy(null, NOW)).toBeNull();
  });
});

describe("laterCutOffs", () => {
  it("gives only the deadlines after the one that was missed", () => {
    expect(
      laterCutOffs(call, { at: spring.at }).map((each) => each.dateId),
    ).toEqual(["autumn"]);
    expect(laterCutOffs(call, { at: autumn.at })).toEqual([]);
  });

  it("gives every deadline when none was aimed for", () => {
    expect(laterCutOffs(call, null)).toHaveLength(2);
  });
});

describe("hasPassed", () => {
  it("follows the deadline rule", () => {
    const cutOff = cutOffsOf(call)[0];
    expect(hasPassed(cutOff, NOW)).toBe(false);
    expect(hasPassed(cutOff, "2027-05-14T15:00:01.000Z")).toBe(true);
    expect(hasPassed(null, NOW)).toBe(false);
  });
});

describe("decideByForm", () => {
  const [first, second] = cutOffsOf(call);
  const aiming = (more: object = {}) => ({
    cutOff: first,
    decideBy: "2027-04-30T00:00:00.000Z",
    decideByChosen: false,
    ...more,
  });
  const picked = { day: "2027-04-30", dateId: "spring" };

  it("lets a person pick the deadline when the call gives more than one", () => {
    expect(decideByForm(aiming(), [first, second], picked).chooseCutOff).toBe(
      true,
    );
    expect(decideByForm(aiming(), [first], picked).chooseCutOff).toBe(false);
  });

  it("lets a person pick the call's one deadline when none is aimed for yet", () => {
    expect(
      decideByForm(aiming({ cutOff: null }), [first], picked).chooseCutOff,
    ).toBe(true);
    expect(
      decideByForm(aiming({ cutOff: null }), [], picked).chooseCutOff,
    ).toBe(false);
  });

  it("lets the usual day be saved as a person's choice", () => {
    expect(decideByForm(aiming(), [first], picked).unchanged).toBe(false);
  });

  it("has nothing to save once a person chose that day for that deadline", () => {
    const chosen = aiming({ decideByChosen: true });
    expect(decideByForm(chosen, [first], picked).unchanged).toBe(true);
    expect(
      decideByForm(chosen, [first], { ...picked, day: "2027-05-01" }).unchanged,
    ).toBe(false);
    expect(
      decideByForm(chosen, [first, second], { ...picked, dateId: "autumn" })
        .unchanged,
    ).toBe(false);
    expect(
      decideByForm(aiming({ decideByChosen: true, decideBy: null }), [], picked)
        .unchanged,
    ).toBe(false);
  });
});
