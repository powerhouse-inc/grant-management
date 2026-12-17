import { describe, expect, it } from "vitest";
import {
  PORTAL,
  READING,
  READING_OF_PORTAL_CALL,
  planDates,
  type CallDate,
  type WantedDate,
} from "../dates.js";
import {
  dayOf,
  instantIn,
  isDay,
  isTime,
  isZone,
  midnightUtc,
} from "../time.js";

const held = (over: Partial<CallDate> = {}): CallDate => ({
  id: "d1",
  kind: "CUT_OFF",
  at: "2027-06-10T00:00:00.000Z",
  timeKnown: false,
  timeZone: "Europe/Brussels",
  source: null,
  corrected: false,
  gone: false,
  ...over,
});

const want = (over: Partial<WantedDate> = {}): WantedDate => ({
  kind: "CUT_OFF",
  at: "2027-06-10T00:00:00.000Z",
  timeKnown: false,
  timeZone: "Europe/Brussels",
  source: null,
  ...over,
});

const quote = { fileId: "f1", page: 2, words: "10 June 2027 at 17:00" };
const at17 = want({
  at: "2027-06-10T15:00:00.000Z",
  timeKnown: true,
  source: quote,
});
let next = 0;
const newId = () => `new-${++next}`;

describe("time", () => {
  it("knows a day, a time and a zone", () => {
    expect([
      isDay("2027-06-10"),
      isDay("2027-13-10"),
      isDay("10 June"),
    ]).toEqual([true, false, false]);
    expect([isTime("17:00"), isTime("24:00"), isTime("5pm")]).toEqual([
      true,
      false,
      false,
    ]);
    expect([isZone("Europe/Brussels"), isZone("Mars/Olympus")]).toEqual([
      true,
      false,
    ]);
    expect(midnightUtc("2027-06-10")).toBe("2027-06-10T00:00:00.000Z");
  });

  it("finds the instant of a local time, in summer and in winter", () => {
    expect(instantIn("2027-06-10", "17:00", "Europe/Brussels")).toBe(
      "2027-06-10T15:00:00.000Z",
    );
    expect(instantIn("2027-01-10", "17:00", "Europe/Brussels")).toBe(
      "2027-01-10T16:00:00.000Z",
    );
    expect(instantIn("2026-12-17", "23:59", "America/Los_Angeles")).toBe(
      "2026-12-18T07:59:00.000Z",
    );
  });

  it("gives the funder's day of a stored date", () => {
    expect(
      dayOf({
        at: "2026-12-18T07:59:00.000Z",
        timeKnown: true,
        timeZone: "America/Los_Angeles",
      }),
    ).toBe("2026-12-17");
    expect(
      dayOf({
        at: "2027-06-10T00:00:00.000Z",
        timeKnown: false,
        timeZone: "America/Los_Angeles",
      }),
    ).toBe("2027-06-10");
    expect(
      dayOf({
        at: "2027-06-10T15:00:00.000Z",
        timeKnown: true,
        timeZone: "Nowhere",
      }),
    ).toBe("2027-06-10");
  });
});

describe("planDates", () => {
  it("adds a date the call doesn't hold", () => {
    expect(planDates([], [want()], PORTAL, newId)).toEqual({
      set: [{ ...want(), id: "new-1", gone: false }],
      changes: [
        { what: "Date added", before: null, after: "CUT_OFF 2027-06-10" },
      ],
    });
  });

  it("changes nothing when the day is the same", () => {
    expect(planDates([held()], [want()], PORTAL, newId)).toEqual({
      set: [],
      changes: [],
    });
    expect(planDates([held()], [want()], READING, newId)).toEqual({
      set: [],
      changes: [],
    });
  });

  it("the portal leaves the time a reading found on the same day", () => {
    const read = held({ at: at17.at, timeKnown: true, source: quote });
    expect(planDates([read], [want()], PORTAL, newId)).toEqual({
      set: [],
      changes: [],
    });
  });

  it("a reading adds the time and the quote to the portal's date, and nothing else", () => {
    const other = want({ at: "2027-09-01T00:00:00.000Z" });
    expect(
      planDates([held()], [at17, other], READING_OF_PORTAL_CALL, newId),
    ).toEqual({
      set: [{ ...at17, id: "d1", gone: false }],
      changes: [],
    });
  });

  it("a reading of a portal call doesn't bring back a date the portal dropped", () => {
    expect(
      planDates(
        [held({ gone: true })],
        [want()],
        READING_OF_PORTAL_CALL,
        newId,
      ),
    ).toEqual({
      set: [],
      changes: [],
    });
  });

  it("moves a date to its new day and keeps its id", () => {
    const moved = want({ at: "2027-06-24T00:00:00.000Z" });
    expect(planDates([held()], [moved], PORTAL, newId)).toEqual({
      set: [{ ...moved, id: "d1", gone: false }],
      changes: [
        {
          what: "Date moved",
          before: "CUT_OFF 2027-06-10",
          after: "CUT_OFF 2027-06-24",
        },
      ],
    });
  });

  it("marks a date the source no longer gives as gone", () => {
    expect(planDates([held()], [], READING, newId)).toEqual({
      set: [{ ...want(), id: "d1", gone: true }],
      changes: [
        { what: "Date removed", before: "CUT_OFF 2027-06-10", after: null },
      ],
    });
  });

  it("brings a gone date back when it is listed again", () => {
    expect(planDates([held({ gone: true })], [want()], PORTAL, newId)).toEqual({
      set: [{ ...want(), id: "d1", gone: false }],
      changes: [
        { what: "Date added", before: null, after: "CUT_OFF 2027-06-10" },
      ],
    });
  });

  it("leaves a person's date alone, and adds no second one on its day", () => {
    const person = held({
      corrected: true,
      at: "2027-06-10T10:00:00.000Z",
      timeKnown: true,
    });
    expect(planDates([person], [at17], READING, newId)).toEqual({
      set: [],
      changes: [],
    });
    expect(planDates([person], [], READING, newId)).toEqual({
      set: [],
      changes: [],
    });
  });

  it("pairs each kind on its own, in order of time", () => {
    next = 0;
    const plan = planDates(
      [
        held({ id: "a", at: "2027-03-01T00:00:00.000Z" }),
        held({ id: "b", at: "2027-09-01T00:00:00.000Z" }),
        held({ id: "o", kind: "OPENS", at: "2027-01-01T00:00:00.000Z" }),
      ],
      [
        want({ at: "2027-10-01T00:00:00.000Z" }),
        want({ at: "2027-03-15T00:00:00.000Z" }),
        want({ at: "2027-12-01T00:00:00.000Z" }),
        want({
          kind: "RESULT",
          at: "2028-02-01T12:00:00.000Z",
          timeKnown: true,
        }),
      ],
      READING,
      newId,
    );
    expect(
      plan.set.map((date) => [
        date.id,
        date.kind,
        date.at.slice(0, 10),
        date.gone,
      ]),
    ).toEqual([
      ["o", "OPENS", "2027-01-01", true],
      ["a", "CUT_OFF", "2027-03-15", false],
      ["b", "CUT_OFF", "2027-10-01", false],
      ["new-1", "CUT_OFF", "2027-12-01", false],
      ["new-2", "RESULT", "2028-02-01", false],
    ]);
    expect(plan.changes.at(-1)).toEqual({
      what: "Date added",
      before: null,
      after: "RESULT 2028-02-01T12:00:00.000Z",
    });
  });
});
