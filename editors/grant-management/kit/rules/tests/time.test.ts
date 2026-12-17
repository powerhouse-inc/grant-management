import { describe, expect, it } from "vitest";
import { deadline } from "../deadline.js";
import { decideByDefault } from "../decide-by-default.js";
import { deleteOn } from "../delete-on.js";

describe("deadline", () => {
  it("shows a summer deadline in both zones, an hour apart from winter", () => {
    const summer = deadline(
      {
        at: "2026-07-01T12:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/London",
      },
      { now: "2026-06-21T08:00:00.000Z", ourZone: "Europe/Ljubljana" },
    );
    expect(summer).toMatchObject({
      kind: "DATED",
      timeGiven: true,
      funder: { day: "2026-07-01", time: "13:00", zone: "Europe/London" },
      ours: { day: "2026-07-01", time: "14:00", zone: "Europe/Ljubljana" },
      daysLeft: 10,
      passed: false,
    });
    const winter = deadline(
      {
        at: "2027-01-03T11:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Amsterdam",
      },
      { now: "2026-12-17T08:00:00.000Z", ourZone: "Europe/Ljubljana" },
    );
    expect(winter).toMatchObject({
      funder: { day: "2027-01-03", time: "12:00" },
      ours: { time: "12:00" },
      daysLeft: 17,
    });
  });

  it("says so when the call gives no time of day", () => {
    const result = deadline(
      {
        at: "2026-03-12T00:00:00.000Z",
        timeKnown: false,
        timeZone: "Europe/Brussels",
      },
      { now: "2026-03-10T23:30:00.000Z", ourZone: "Europe/Ljubljana" },
    );
    expect(result).toMatchObject({
      kind: "DATED",
      timeGiven: false,
      funder: { day: "2026-03-12", time: null },
      ours: { day: "2026-03-12", time: null },
      daysLeft: 1,
      passed: false,
    });
  });

  it("keeps a day without a time open until that day ends where the funder is", () => {
    const cutOff = {
      at: "2026-12-17T00:00:00.000Z",
      timeKnown: false,
      timeZone: "America/Los_Angeles",
    };
    const stillOpen = deadline(cutOff, {
      now: "2026-12-18T07:30:00.000Z",
      ourZone: "Europe/Ljubljana",
    });
    expect(stillOpen).toMatchObject({ passed: false, daysLeft: 0 });
    const over = deadline(cutOff, {
      now: "2026-12-18T08:00:00.000Z",
      ourZone: "Europe/Ljubljana",
    });
    expect(over).toMatchObject({ passed: true });
  });

  it("shows 23:59 Pacific as the next morning here", () => {
    const result = deadline(
      {
        at: "2026-12-18T07:59:00.000Z",
        timeKnown: true,
        timeZone: "America/Los_Angeles",
      },
      { now: "2026-12-17T09:00:00.000Z", ourZone: "Europe/Ljubljana" },
    );
    expect(result).toMatchObject({
      funder: { day: "2026-12-17", time: "23:59" },
      ours: { day: "2026-12-18", time: "08:59" },
      daysLeft: 1,
      passed: false,
    });
  });

  it("reports a passed deadline, and a call with no deadline", () => {
    const passed = deadline(
      {
        at: "2026-12-01T12:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Ljubljana",
      },
      { now: "2026-12-01T12:00:00.000Z", ourZone: "Europe/Ljubljana" },
    );
    expect(passed).toMatchObject({ passed: true, daysLeft: 0 });
    expect(
      deadline(null, {
        now: "2026-12-01T12:00:00.000Z",
        ourZone: "Europe/Ljubljana",
      }),
    ).toStrictEqual({
      kind: "NONE",
    });
  });
});

describe("deadline defaults", () => {
  it("uses our own zone when none is given, for us and for the funder", () => {
    const result = deadline(
      { at: "2027-01-03T11:00:00.000Z" },
      { now: "2026-12-17T08:00:00.000Z" },
    );
    expect(result).toMatchObject({
      timeGiven: true,
      funder: { day: "2027-01-03", time: "12:00", zone: "Europe/Ljubljana" },
      ours: { zone: "Europe/Ljubljana" },
    });
    expect(
      deadline(undefined, { now: "2026-12-17T08:00:00.000Z" }),
    ).toStrictEqual({ kind: "NONE" });
  });
});

describe("decideByDefault", () => {
  const ours = "Europe/Ljubljana";

  it("is three weeks before the deadline", () => {
    expect(
      decideByDefault(
        { at: "2027-01-03T11:00:00.000Z" },
        { now: "2026-11-01T10:00:00.000Z", ourZone: ours },
      ),
    ).toBe("2026-12-13T00:00:00.000Z");
    expect(
      decideByDefault(
        { at: "2026-12-22T11:00:00.000Z" },
        { now: "2026-12-01T10:00:00.000Z", ourZone: ours },
      ),
    ).toBe("2026-12-01T00:00:00.000Z");
  });

  it("is two days from today when less than three weeks are left", () => {
    expect(
      decideByDefault(
        { at: "2026-12-30T11:00:00.000Z" },
        { now: "2026-12-17T10:00:00.000Z", ourZone: ours },
      ),
    ).toBe("2026-12-19T00:00:00.000Z");
  });

  it("is never after the deadline's own day", () => {
    expect(
      decideByDefault(
        { at: "2026-12-18T11:00:00.000Z" },
        { now: "2026-12-17T10:00:00.000Z", ourZone: ours },
      ),
    ).toBe("2026-12-18T00:00:00.000Z");
  });

  it("reads a deadline without a time as the day the call names", () => {
    const cutOff = {
      at: "2027-01-22T00:00:00.000Z",
      timeKnown: false,
      timeZone: "America/Los_Angeles",
    };
    expect(decideByDefault(cutOff, { now: "2026-12-17T10:00:00.000Z" })).toBe(
      "2027-01-01T00:00:00.000Z",
    );
    expect(
      decideByDefault(undefined, { now: "2026-12-17T10:00:00.000Z" }),
    ).toBeNull();
  });

  it("is nothing when there is no deadline, so the screen asks", () => {
    expect(
      decideByDefault(null, { now: "2026-12-17T10:00:00.000Z", ourZone: ours }),
    ).toBeNull();
  });

  it("counts days where we are, not in UTC", () => {
    // 23:30 UTC on the 16th is already the 17th in Ljubljana.
    expect(
      decideByDefault(
        { at: "2026-12-30T11:00:00.000Z" },
        { now: "2026-12-16T23:30:00.000Z", ourZone: ours },
      ),
    ).toBe("2026-12-19T00:00:00.000Z");
  });
});

describe("deleteOn", () => {
  const file = { personal: true, addedAt: "2025-03-10T09:00:00.000Z" };
  const day = (value: string) => `${value}T00:00:00.000Z`;
  const closed = (closedOn: string) => ({
    applicationId: closedOn,
    closedOn: day(closedOn),
    funded: false,
    keepFilesUntil: null,
  });

  it("is twelve months after the last application that used the file closed", () => {
    expect(
      deleteOn(file, [closed("2026-01-15"), closed("2026-04-30")]),
    ).toStrictEqual({
      kind: "ON",
      day: day("2027-04-30"),
    });
  });

  it("is twelve months after a file was added when no application ever used it", () => {
    expect(deleteOn(file, [])).toStrictEqual({
      kind: "ON",
      day: day("2026-03-10"),
    });
    expect(
      deleteOn({ personal: true, addedAt: "2024-02-29T22:00:00.000Z" }, []),
    ).toStrictEqual({
      kind: "ON",
      day: day("2025-02-28"),
    });
  });

  it("keeps the file while one application is still open", () => {
    const open = {
      applicationId: "app-open",
      closedOn: null,
      funded: false,
      keepFilesUntil: null,
    };
    expect(deleteOn(file, [closed("2026-01-15"), open])).toStrictEqual({
      kind: "KEEP",
      applicationId: "app-open",
    });
  });

  it("keeps the file after a win without a contract date, and asks for the date", () => {
    const won = {
      applicationId: "app-won",
      closedOn: day("2026-02-01"),
      funded: true,
      keepFilesUntil: null,
    };
    expect(deleteOn(file, [closed("2026-01-15"), won])).toStrictEqual({
      kind: "ASK_CONTRACT_DATE",
      applicationId: "app-won",
    });
  });

  it("keeps the file as long as the grant contract requires after a win", () => {
    const won = {
      applicationId: "app-won",
      closedOn: day("2026-02-01"),
      funded: true,
      keepFilesUntil: day("2031-12-31"),
    };
    expect(deleteOn(file, [closed("2026-04-30"), won])).toStrictEqual({
      kind: "ON",
      day: day("2031-12-31"),
    });
    const shortContract = { ...won, keepFilesUntil: day("2026-06-30") };
    expect(deleteOn(file, [shortContract])).toStrictEqual({
      kind: "ON",
      day: day("2027-02-01"),
    });
  });

  it("has nothing to say about a file that isn't personal", () => {
    expect(
      deleteOn({ personal: false, addedAt: file.addedAt }, []),
    ).toStrictEqual({ kind: "NOT_PERSONAL" });
  });
});
