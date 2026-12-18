import { describe, expect, it } from "vitest";
import { DateNotFound, DuplicateId } from "../errors.js";
import { actions, guide, last, quote, run, utils } from "./fixtures.js";

const cutOff = {
  id: "date-cut-off",
  kind: "CUT_OFF" as const,
  at: "2027-06-15T12:00:00.000Z",
  timeKnown: true,
  timeZone: "Europe/Vienna",
  source: quote("Applications close on 15 June 2027 at 14:00."),
  gone: false,
};

describe("Grant Call v1 dates", () => {
  it("adds a date a job read and raises the version", () => {
    const document = run(actions.setCallDate(cutOff));
    expect(document.state.global.dates).toStrictEqual([
      { ...cutOff, corrected: false },
    ]);
    expect(document.state.global.version).toBe(1);
  });

  it("replaces a date only when the job read something else", () => {
    const same = run(actions.setCallDate(cutOff), actions.setCallDate(cutOff));
    expect(same.state.global.version).toBe(1);

    const later = { ...cutOff, at: "2027-06-22T12:00:00.000Z" };
    const moved = run(same, actions.setCallDate(later));
    expect(moved.state.global.dates).toStrictEqual([
      { ...later, corrected: false },
    ]);
    expect(moved.state.global.version).toBe(2);

    const dropped = run(moved, actions.setCallDate({ ...later, gone: true }));
    expect(dropped.state.global.dates[0].gone).toBe(true);
    expect(dropped.state.global.version).toBe(3);
  });

  it("adds no second copy when a parallel reading sends the same date under a new id", () => {
    const twice = run(
      actions.setCallDate(cutOff),
      actions.setCallDate({ ...cutOff, id: "date-cut-off-2" }),
    );
    expect(twice.state.global.dates).toHaveLength(1);
    expect(twice.state.global.version).toBe(1);

    // Another time, or a date that has gone, is no twin.
    const other = run(
      twice,
      actions.setCallDate({
        ...cutOff,
        id: "date-cut-off-3",
        at: "2027-06-22T12:00:00.000Z",
      }),
    );
    expect(other.state.global.dates).toHaveLength(2);
    const back = run(
      actions.setCallDate({ ...cutOff, gone: true }),
      actions.setCallDate({ ...cutOff, id: "date-cut-off-4" }),
    );
    expect(back.state.global.dates).toHaveLength(2);
  });

  it("stores a date without a source, and one whose quote has no words", () => {
    const document = run(
      actions.setCallDate({
        id: "date-opens",
        kind: "OPENS",
        at: "2027-04-01T00:00:00.000Z",
        timeKnown: false,
        timeZone: "Europe/Vienna",
        gone: false,
      }),
      actions.setCallDate({
        ...cutOff,
        source: { fileId: guide.id, words: "" },
      }),
    );
    expect(
      document.state.global.dates.map((date) => date.source),
    ).toStrictEqual([null, null]);
  });

  it("lets a person correct a date, and a job leave it alone", () => {
    const words = "Deadline: 16 June 2027, noon.";
    const byPerson = run(
      actions.setCallDate(cutOff),
      actions.correctDate({
        id: cutOff.id,
        kind: "RESULT",
        at: "2027-06-16T10:00:00.000Z",
        timeKnown: false,
        timeZone: "Europe/Zurich",
        source: quote(words, 2),
      }),
    );
    expect(byPerson.state.global.dates).toStrictEqual([
      {
        id: cutOff.id,
        kind: "RESULT",
        at: "2027-06-16T10:00:00.000Z",
        timeKnown: false,
        timeZone: "Europe/Zurich",
        source: quote(words, 2),
        corrected: true,
        gone: false,
      },
    ]);
    expect(byPerson.state.global.version).toBe(2);

    const byJob = run(byPerson, actions.setCallDate({ ...cutOff, gone: true }));
    expect(last(byJob)?.error).toBeUndefined();
    expect(byJob.state.global).toStrictEqual(byPerson.state.global);
  });

  it("marks a date corrected without a new version when nothing changed", () => {
    const document = run(
      actions.setCallDate(cutOff),
      actions.correctDate({ id: cutOff.id }),
    );
    expect(document.state.global.dates).toStrictEqual([
      { ...cutOff, corrected: true },
    ]);
    expect(document.state.global.version).toBe(1);
  });

  it("lets a person mark a date gone and empty its source", () => {
    const document = run(
      actions.setCallDate(cutOff),
      actions.correctDate({ id: cutOff.id, gone: true, source: null }),
    );
    expect(document.state.global.dates).toStrictEqual([
      { ...cutOff, source: null, corrected: true, gone: true },
    ]);
    expect(document.state.global.version).toBe(2);
  });

  it("refuses a correction of a date the call lacks", () => {
    const document = run(
      actions.correctDate({ id: "date-none", kind: "RESULT", gone: true }),
    );
    expect(DateNotFound.is(last(document))).toBe(true);
    expect(last(document)?.error).toBe("No date of the call has id date-none.");
    expect(document.state.global).toStrictEqual(
      utils.createDocument().state.global,
    );
  });

  it("lets a person add a date, and a job leave it alone", () => {
    const byHand = {
      id: "date-by-hand",
      kind: "CUT_OFF" as const,
      at: "2027-09-30T00:00:00.000Z",
      timeKnown: false,
      timeZone: "Europe/Vienna",
    };
    const added = run(
      actions.setCallDate(cutOff),
      actions.addDate(byHand),
      actions.addDate({
        ...byHand,
        id: "date-result",
        kind: "RESULT",
        source: quote("Results in October 2027.", 3),
      }),
    );
    expect(last(added)?.error).toBeUndefined();
    expect(added.state.global.dates).toStrictEqual([
      { ...cutOff, corrected: false },
      { ...byHand, source: null, corrected: true, gone: false },
      {
        ...byHand,
        id: "date-result",
        kind: "RESULT",
        source: quote("Results in October 2027.", 3),
        corrected: true,
        gone: false,
      },
    ]);
    expect(added.state.global.version).toBe(3);

    const byJob = run(
      added,
      actions.setCallDate({ ...cutOff, id: byHand.id, gone: true }),
    );
    expect(last(byJob)?.error).toBeUndefined();
    expect(byJob.state.global).toStrictEqual(added.state.global);

    const moved = run(
      added,
      actions.correctDate({ id: byHand.id, at: "2027-10-07T00:00:00.000Z" }),
    );
    expect(moved.state.global.dates[1].at).toBe("2027-10-07T00:00:00.000Z");
    expect(moved.state.global.version).toBe(4);
  });

  it("refuses to add a date under an id a date already has", () => {
    const held = run(actions.setCallDate(cutOff));
    const twice = run(
      held,
      actions.addDate({
        id: cutOff.id,
        kind: "RESULT",
        at: "2027-09-30T00:00:00.000Z",
        timeKnown: false,
        timeZone: "Europe/Vienna",
      }),
    );
    expect(DuplicateId.is(last(twice))).toBe(true);
    expect(last(twice)?.error).toBe(
      "A date of the call already has id date-cut-off.",
    );
    expect(twice.state.global).toStrictEqual(held.state.global);
  });
});
