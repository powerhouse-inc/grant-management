/**
 * ADR 0032: a reading never stays "being read" for good, a late run never
 * overwrites a newer reading, and a failed attempt doesn't hide a good one.
 * Every new rule holds only for an action that gives the new field, so a
 * stored operation replays as it did.
 */
import { describe, expect, it } from "vitest";
import { ReadingTaken } from "../errors.js";
import {
  TUESDAY,
  WEDNESDAY,
  actions,
  condition,
  guide,
  last,
  nothingRead,
  readCall,
  run,
} from "./fixtures.js";

/** A time some minutes after Tuesday's request, by the server's clock. */
const after = (minutes: number) =>
  new Date(Date.parse(TUESDAY) + minutes * 60_000).toISOString();

const asked = () => run(readCall(), actions.requestReading({ at: TUESDAY }));

describe("Grant Call v1 reading: a claim that outlived its step", () => {
  const claimed = () =>
    run(
      asked(),
      actions.startReading({ askedAt: TUESDAY, run: "run-1", at: after(1) }),
    );

  it("keeps when the run claimed, and refuses another run within the hour", () => {
    expect(claimed().state.global.readingBy).toEqual({
      askedAt: TUESDAY,
      run: "run-1",
      at: after(1),
    });
    const second = run(
      claimed(),
      actions.startReading({ askedAt: TUESDAY, run: "run-2", at: after(60) }),
    );
    expect(ReadingTaken.is(last(second))).toBe(true);
    expect(second.state.global.readingBy?.run).toBe("run-1");
  });

  it("lets another run take a claim an hour old, because the step that held it has ended", () => {
    const taken = run(
      claimed(),
      actions.startReading({ askedAt: TUESDAY, run: "run-2", at: after(61) }),
    );
    expect(last(taken)?.error).toBeUndefined();
    expect(taken.state.global.readingBy).toEqual({
      askedAt: TUESDAY,
      run: "run-2",
      at: after(61),
    });
  });

  it("ages a claim made without a time from its request", () => {
    const old = run(
      asked(),
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
    );
    const early = run(
      old,
      actions.startReading({ askedAt: TUESDAY, run: "run-2", at: after(30) }),
    );
    expect(ReadingTaken.is(last(early))).toBe(true);
    const late = run(
      old,
      actions.startReading({ askedAt: TUESDAY, run: "run-2", at: after(60) }),
    );
    expect(late.state.global.readingBy?.run).toBe("run-2");
  });

  it("never lets a run that gives no time take a claim, as before", () => {
    const second = run(
      claimed(),
      actions.startReading({ askedAt: TUESDAY, run: "run-2" }),
    );
    expect(ReadingTaken.is(last(second))).toBe(true);
  });
});

describe("Grant Call v1 reading: only the run that holds the claim writes", () => {
  /** Run 1 claimed Tuesday's request; a person asked again, and run 2 read Wednesday's. */
  const overtaken = () =>
    run(
      asked(),
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
      actions.requestReading({ at: WEDNESDAY }),
      actions.startReading({ askedAt: WEDNESDAY, run: "run-2" }),
      actions.recordReading({
        conditions: [condition("1.1"), condition("1.2", "A newer 1.2")],
        requirements: [],
        criteria: [],
        readWith: "newer-model",
        askedAt: WEDNESDAY,
        run: "run-2",
      }),
    );

  it("records the reading of the run that holds the claim, and ends the claim", () => {
    const call = overtaken().state.global;
    expect(call).toMatchObject({
      reading: "READ",
      readWith: "newer-model",
      readAskedAt: null,
      readingBy: null,
    });
    expect(call.conditions[1]).toMatchObject({ text: "A newer 1.2" });
  });

  it("changes nothing when a late run's reading or failure comes after another run read the call", () => {
    const before = overtaken();
    const late = run(
      before,
      actions.recordReading({
        ...nothingRead,
        readWith: "older-model",
        askedAt: TUESDAY,
        run: "run-1",
      }),
      actions.failReading({
        tryAgain: false,
        why: "BAD_ANSWER",
        askedAt: TUESDAY,
        run: "run-1",
      }),
    );
    expect(late.state.global).toEqual(before.state.global);
  });

  it("changes nothing when a late run writes while another run holds the claim", () => {
    const reading = run(
      asked(),
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
      actions.requestReading({ at: WEDNESDAY }),
      actions.startReading({ askedAt: WEDNESDAY, run: "run-2" }),
    );
    const late = run(
      reading,
      actions.recordReading({ ...nothingRead, run: "run-1" }),
    );
    expect(late.state.global).toEqual(reading.state.global);
  });

  it("changes nothing when the run whose claim was taken fails the request the new run reads", () => {
    const taken = run(
      asked(),
      actions.startReading({ askedAt: TUESDAY, run: "run-1", at: after(1) }),
      actions.startReading({ askedAt: TUESDAY, run: "run-2", at: after(70) }),
    );
    const late = run(
      taken,
      actions.failReading({
        tryAgain: false,
        why: "BAD_ANSWER",
        askedAt: TUESDAY,
        run: "run-1",
      }),
    );
    expect(late.state.global).toEqual(taken.state.global);
    expect(late.state.global.readAskedAt).toBe(TUESDAY);
  });

  it("applies a reading or a failure that names no run, as stored operations did", () => {
    const old = run(
      overtaken(),
      actions.requestReading({ at: TUESDAY }),
      actions.recordReading({ ...nothingRead, readWith: "older-model" }),
    );
    expect(old.state.global.readWith).toBe("older-model");
    expect(old.state.global.conditions.every((each) => each.gone)).toBe(true);
    const failed = run(
      readCall(),
      actions.requestReading({ at: TUESDAY }),
      actions.failReading({ tryAgain: false, why: "BAD_ANSWER" }),
    );
    expect(failed.state.global.reading).toBe("FAILED");
  });
});

describe("Grant Call v1 reading: a failed attempt on a call already read", () => {
  const leftOut = [{ fileId: "file-guide", pagesRead: 3 }];
  const conflicts = [
    {
      field: "fundingRate",
      kept: {
        value: 70,
        source: { fileId: "file-guide", page: 2, words: "pays 70%" },
      },
      others: [
        {
          value: 50,
          source: { fileId: "file-guide", page: 9, words: "pays 50%" },
        },
      ],
    },
  ];
  const attempt = (tryAgain: boolean, why: string) =>
    run(
      asked(),
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
      actions.failReading({
        tryAgain,
        why,
        askedAt: TUESDAY,
        run: "run-1",
        leftOut,
        conflicts,
      }),
    );

  it("keeps the reading and its items, says why the attempt failed, and ends the request", () => {
    const before = asked().state.global;
    const call = attempt(false, "BAD_ANSWER").state.global;
    expect(call).toMatchObject({
      reading: "READ",
      readingProblem: "BAD_ANSWER",
      readAskedAt: null,
      readingBy: null,
      readWith: before.readWith,
      version: before.version,
    });
    expect(call.conditions).toEqual(before.conditions);
    // What was left out belongs to the reading that stands, not the attempt.
    expect(call.leftOut).toEqual(before.leftOut);
    // The disagreements go with the details the attempt already stored.
    expect(call.conflicts).toHaveLength(1);
  });

  it("keeps the reading when the attempt will be tried again, still says why, and leaves the request open", () => {
    expect(attempt(true, "SPENDING_LIMIT").state.global).toMatchObject({
      reading: "READ",
      readingProblem: "SPENDING_LIMIT",
      // The text it was asked for is still to read; the claim is free for the next run.
      readAskedAt: TUESDAY,
      readingBy: null,
    });
    const next = run(
      attempt(true, "MODEL_FAILED"),
      actions.startReading({ askedAt: TUESDAY, run: "run-2" }),
    ).state.global;
    expect(next.readingBy).toMatchObject({ askedAt: TUESDAY, run: "run-2" });
  });

  it("keeps the reading without a reason when the attempt gives none", () => {
    const call = run(
      asked(),
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
      actions.failReading({ tryAgain: false, askedAt: TUESDAY, run: "run-1" }),
    ).state.global;
    expect(call).toMatchObject({ reading: "READ", readingProblem: null });
  });

  it("forgets the failed attempt once a reading succeeds", () => {
    const read = run(
      attempt(false, "BAD_ANSWER"),
      actions.requestReading({ at: WEDNESDAY }),
      actions.startReading({ askedAt: WEDNESDAY, run: "run-2" }),
      actions.recordReading({
        ...nothingRead,
        askedAt: WEDNESDAY,
        run: "run-2",
      }),
    );
    expect(read.state.global.readingProblem).toBeNull();
  });

  it("fails a call not read yet, as before", () => {
    const call = run(
      actions.addCallFile(guide),
      actions.requestReading({ at: TUESDAY }),
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
      actions.failReading({
        tryAgain: false,
        why: "NO_ITEMS",
        askedAt: TUESDAY,
        run: "run-1",
        leftOut,
      }),
    ).state.global;
    expect(call).toMatchObject({
      reading: "FAILED",
      readingProblem: "NO_ITEMS",
      leftOut,
      readingBy: null,
    });
  });
});
