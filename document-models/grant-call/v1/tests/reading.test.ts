import { describe, expect, it } from "vitest";
import {
  DuplicateId,
  DuplicateNumber,
  ItemNotFound,
  MissingWords,
  NoFileToRead,
  NotAsked,
  ReadingTaken,
} from "../errors.js";
import {
  COPY_B,
  MONDAY,
  TUESDAY,
  WEDNESDAY,
  actions,
  condition,
  criterion,
  guide,
  last,
  nothingRead,
  quote,
  readCall,
  requirement,
  run,
  utils,
} from "./fixtures.js";

/** What the marks of an item are right after the first reading. */
const firstRead = { corrected: false, gone: false, changedIn: 1 };

describe("Grant Call v1 reading: asking and failing", () => {
  it("asks for a reading once the call has a file", () => {
    const none = run(actions.requestReading({ at: MONDAY }));
    expect(NoFileToRead.is(last(none))).toBe(true);
    expect(none.state.global.readAskedAt).toBeNull();

    const asked = run(
      actions.addCallFile(guide),
      actions.requestReading({ at: MONDAY }),
    );
    expect(asked.state.global.readAskedAt).toBe(MONDAY);
    expect(asked.state.global.reading).toBe("NOT_READ");
  });

  it("goes back to not read when a failed reading is tried again", () => {
    const document = run(
      readCall(),
      actions.requestReading({ at: TUESDAY }),
      actions.failReading({ tryAgain: true }),
    );
    expect(document.state.global.reading).toBe("NOT_READ");
    expect(document.state.global.readAskedAt).toBeNull();
    expect(document.state.global.conditions).toHaveLength(2);
  });

  it("marks the reading failed when it isn't tried again", () => {
    const document = run(
      actions.addCallFile(guide),
      actions.requestReading({ at: MONDAY }),
      actions.failReading({ tryAgain: false }),
    );
    expect(document.state.global.reading).toBe("FAILED");
    expect(document.state.global.readAskedAt).toBeNull();
  });
});

describe("Grant Call v1 reading: a request made while the call is read", () => {
  /** A read call asked for a reading on Tuesday, then given a new copy on Wednesday. */
  const askedTwice = () =>
    run(
      readCall(),
      actions.requestReading({ at: TUESDAY }),
      actions.setFileCopy({ id: guide.id, copy: COPY_B, copiedAt: WEDNESDAY }),
    );

  it("keeps the newer request when a reading answers the older one", () => {
    expect(askedTwice().state.global.readAskedAt).toBe(WEDNESDAY);
    const document = run(
      askedTwice(),
      actions.recordReading({ ...nothingRead, askedAt: TUESDAY }),
    );
    expect(last(document)?.error).toBeUndefined();
    expect(document.state.global.reading).toBe("READ");
    expect(document.state.global.readAskedAt).toBe(WEDNESDAY);
  });

  it("leaves the call to the newer request when a failed reading answers the older one", () => {
    for (const tryAgain of [true, false]) {
      const document = run(
        askedTwice(),
        actions.failReading({ tryAgain, askedAt: TUESDAY }),
      );
      expect(document.state.global.reading).toBe("READ");
      expect(document.state.global.readAskedAt).toBe(WEDNESDAY);
    }
  });

  it("keeps the reading of the run that answered first when a parallel run fails", () => {
    const asked = run(readCall(), actions.requestReading({ at: TUESDAY }));
    const document = run(
      asked,
      actions.recordReading({ ...nothingRead, askedAt: TUESDAY }),
      actions.failReading({ tryAgain: false, askedAt: TUESDAY }),
    );
    expect(document.state.global.reading).toBe("READ");
    expect(document.state.global.readAskedAt).toBeNull();
  });

  it("keeps a request whose time is earlier, because the clocks differ", () => {
    const document = run(
      readCall(),
      actions.requestReading({ at: WEDNESDAY }),
      actions.requestReading({ at: TUESDAY }),
      actions.recordReading({ ...nothingRead, askedAt: WEDNESDAY }),
    );
    expect(document.state.global.readAskedAt).toBe(TUESDAY);
  });

  it("closes the request a reading names, however the time is written", () => {
    const recorded = run(
      askedTwice(),
      actions.recordReading({ ...nothingRead, askedAt: WEDNESDAY }),
    );
    expect(recorded.state.global.readAskedAt).toBeNull();

    const failed = run(
      askedTwice(),
      actions.failReading({ tryAgain: true, askedAt: "2027-03-03T09:00:00Z" }),
    );
    expect(failed.state.global.readAskedAt).toBeNull();
  });

  it("closes any request when the reading names none", () => {
    const recorded = run(askedTwice(), actions.recordReading(nothingRead));
    expect(recorded.state.global.readAskedAt).toBeNull();
    const failed = run(askedTwice(), actions.failReading({ tryAgain: false }));
    expect(failed.state.global.readAskedAt).toBeNull();
  });

  it("leaves no request when none was open", () => {
    const document = run(
      readCall(),
      actions.recordReading({ ...nothingRead, askedAt: MONDAY }),
    );
    expect(document.state.global.readAskedAt).toBeNull();
  });
});

describe("Grant Call v1 reading: recording", () => {
  it("records the first reading as version 1", () => {
    const state = readCall().state.global;
    expect(state.version).toBe(1);
    expect(state.reading).toBe("READ");
    expect(state.readWith).toBe("reader-model-1");
    expect(state.readAskedAt).toBeNull();
    expect(state.conditions).toStrictEqual([
      { ...condition("1.1"), test: null, group: null, ...firstRead },
      { ...condition("1.2"), test: null, group: null, ...firstRead },
    ]);
    expect(state.requirements[0]).toStrictEqual({
      ...requirement("2.1"),
      formFileId: null,
      limit: null,
      limitUnit: null,
      copies: null,
      maxAgeDays: null,
      ...firstRead,
    });
    expect(state.criteria[1]).toStrictEqual({
      ...criterion("3.2"),
      maxPoints: null,
      threshold: null,
      ...firstRead,
    });
  });

  it("keeps ids, marks a missing item gone, changes one and adds one", () => {
    const second = run(
      readCall(),
      actions.requestReading({ at: TUESDAY }),
      actions.recordReading({
        conditions: [
          { ...condition("1.1", "Condition 1.1, reworded"), id: "another-id" },
          { ...condition("1.3"), id: "condition-new" },
        ],
        requirements: [
          { ...requirement("2.1"), id: "another-id-2" },
          { ...requirement("2.2"), id: "another-id-3" },
        ],
        criteria: [criterion("3.1"), criterion("3.2")],
        readWith: "reader-model-2",
      }),
    );
    expect(last(second)?.error).toBeUndefined();
    const state = second.state.global;
    expect(state.version).toBe(2);
    expect(state.readWith).toBe("reader-model-2");
    expect(state.readAskedAt).toBeNull();
    expect(state.conditions).toStrictEqual([
      {
        ...condition("1.1", "Condition 1.1, reworded"),
        test: null,
        group: null,
        corrected: false,
        gone: false,
        changedIn: 2,
      },
      {
        ...condition("1.2"),
        test: null,
        group: null,
        corrected: false,
        gone: true,
        changedIn: 2,
      },
      {
        ...condition("1.3"),
        id: "condition-new",
        test: null,
        group: null,
        corrected: false,
        gone: false,
        changedIn: 2,
      },
    ]);
    expect(state.requirements.map((each) => each.id)).toStrictEqual([
      "requirement-2.1",
      "requirement-2.2",
    ]);
    expect(state.requirements.map((each) => each.changedIn)).toStrictEqual([
      1, 1,
    ]);
    expect(state.criteria.map((each) => each.changedIn)).toStrictEqual([1, 1]);
  });

  it("revives a gone item that a later reading has again", () => {
    const gone = run(
      readCall(),
      actions.recordReading({
        ...nothingRead,
        conditions: [condition("1.1")],
      }),
    );
    expect(gone.state.global.version).toBe(2);
    expect(gone.state.global.conditions[1]).toMatchObject({
      gone: true,
      changedIn: 2,
    });
    expect(
      gone.state.global.requirements.map((each) => each.gone),
    ).toStrictEqual([true, true]);

    const stillGone = run(
      gone,
      actions.recordReading({ ...nothingRead, conditions: [condition("1.1")] }),
    );
    expect(stillGone.state.global.version).toBe(2);
    expect(stillGone.state.global.conditions[1].changedIn).toBe(2);

    const back = run(
      stillGone,
      actions.recordReading({
        ...nothingRead,
        conditions: [condition("1.1"), { ...condition("1.2"), id: "fresh" }],
      }),
    );
    expect(back.state.global.version).toBe(3);
    expect(back.state.global.conditions[1]).toStrictEqual({
      ...condition("1.2"),
      test: null,
      group: null,
      corrected: false,
      gone: false,
      changedIn: 3,
    });
    expect(back.state.global.conditions[0].changedIn).toBe(1);
  });

  it("raises the version only when a reading changes something", () => {
    const first = readCall();
    const reading = {
      conditions: [condition("1.1"), condition("1.2")],
      requirements: [requirement("2.1"), requirement("2.2")],
      criteria: [criterion("3.1"), criterion("3.2")],
      readWith: "reader-model-2",
    };
    const same = run(
      first,
      actions.requestReading({ at: TUESDAY }),
      actions.recordReading(reading),
    );
    expect(same.state.global.version).toBe(1);
    expect(same.state.global.readWith).toBe("reader-model-2");
    expect(same.state.global.readAskedAt).toBeNull();
    expect(same.state.global.conditions).toStrictEqual(
      first.state.global.conditions,
    );

    const onlyCriterion = run(
      same,
      actions.recordReading({
        ...reading,
        criteria: [criterion("3.1"), { ...criterion("3.2"), maxPoints: 30 }],
      }),
    );
    expect(onlyCriterion.state.global.version).toBe(2);
    expect(onlyCriterion.state.global.criteria[1]).toMatchObject({
      maxPoints: 30,
      changedIn: 2,
    });
    expect(onlyCriterion.state.global.conditions[0].changedIn).toBe(1);
  });

  it("sees a change inside a test, a list or a source", () => {
    const tested = {
      ...condition("1.1"),
      test: { fact: "SIZE" as const, op: "ONE_OF" as const, values: ["MICRO"] },
    };
    const listed = { ...requirement("2.1"), formats: ["pdf"] };
    const first = run(
      actions.recordReading({
        ...nothingRead,
        conditions: [tested],
        requirements: [listed],
      }),
      actions.recordReading({
        ...nothingRead,
        conditions: [tested],
        requirements: [listed],
      }),
    );
    expect(first.state.global.version).toBe(1);

    const changed = run(
      first,
      actions.recordReading({
        ...nothingRead,
        conditions: [
          { ...tested, test: { ...tested.test, values: ["MICRO", "SMALL"] } },
        ],
        requirements: [{ ...listed, formats: ["pdf", "docx"] }],
      }),
    );
    expect(changed.state.global.version).toBe(2);
    expect(changed.state.global.conditions[0].test?.values).toStrictEqual([
      "MICRO",
      "SMALL",
    ]);
    expect(changed.state.global.requirements[0].formats).toStrictEqual([
      "pdf",
      "docx",
    ]);

    const untested = run(
      changed,
      actions.recordReading({
        ...nothingRead,
        conditions: [{ ...tested, test: null }],
        requirements: [
          { ...listed, formats: ["pdf", "docx"], source: quote("Moved.", 7) },
        ],
      }),
    );
    expect(untested.state.global.version).toBe(3);
    expect(untested.state.global.conditions[0].test).toBeNull();
    expect(untested.state.global.requirements[0].source.page).toBe(7);
  });

  it("leaves a corrected item and an added item as they are", () => {
    const byPerson = run(
      readCall(),
      actions.correctItem({
        id: "condition-1.1",
        text: "As the person put it.",
      }),
      actions.correctItem({ id: "condition-1.2", gone: true }),
      actions.addItem({ requirement: requirement("2.9", "Added by hand.") }),
    );
    expect(byPerson.state.global.version).toBe(4);

    const reading = run(
      byPerson,
      actions.recordReading({
        conditions: [
          condition("1.1", "As the reader put it."),
          condition("1.2"),
        ],
        requirements: [requirement("2.1"), requirement("2.2")],
        criteria: [criterion("3.1"), criterion("3.2")],
        readWith: "reader-model-2",
      }),
    );
    expect(last(reading)?.error).toBeUndefined();
    expect(reading.state.global.version).toBe(4);
    expect(reading.state.global.conditions).toStrictEqual(
      byPerson.state.global.conditions,
    );
    expect(reading.state.global.requirements).toStrictEqual(
      byPerson.state.global.requirements,
    );
    expect(reading.state.global.requirements[2]).toMatchObject({
      number: "2.9",
      corrected: true,
      gone: false,
      changedIn: 4,
    });
  });

  it.each([
    {
      list: "conditions",
      reading: { conditions: [condition("1.1"), condition("1.1", "Again")] },
      message: "Two conditions are numbered 1.1.",
    },
    {
      list: "required items",
      reading: {
        requirements: [requirement("2.1"), requirement("2.1", "Again")],
      },
      message: "Two required items are numbered 2.1.",
    },
    {
      list: "criteria",
      reading: { criteria: [criterion("3.1"), criterion("3.1", "Again")] },
      message: "Two criteria are numbered 3.1.",
    },
  ])("refuses a reading that repeats a number in its $list", (each) => {
    const before = readCall();
    const after = run(
      before,
      actions.recordReading({ ...nothingRead, ...each.reading }),
    );
    expect(DuplicateNumber.is(last(after))).toBe(true);
    expect(last(after)?.error).toBe(each.message);
    expect(after.state.global).toStrictEqual(before.state.global);
  });

  it("accepts the same number in two different lists", () => {
    const document = run(
      actions.recordReading({
        ...nothingRead,
        conditions: [condition("1")],
        requirements: [requirement("1")],
        criteria: [criterion("1")],
      }),
    );
    expect(last(document)?.error).toBeUndefined();
    expect(document.state.global.version).toBe(1);
  });

  it("refuses a reading with an item that quotes no words", () => {
    const before = readCall();
    const after = run(
      before,
      actions.requestReading({ at: TUESDAY }),
      actions.recordReading({
        ...nothingRead,
        conditions: [condition("1.1")],
        criteria: [{ ...criterion("3.4"), source: quote(" \n") }],
      }),
    );
    expect(MissingWords.is(last(after))).toBe(true);
    expect(last(after)?.error).toBe(
      "The source of item 3.4 quotes no words of the call.",
    );
    expect(after.state.global).toStrictEqual({
      ...before.state.global,
      readAskedAt: TUESDAY,
    });
  });

  it("refuses a reading whose new item takes an id already in use", () => {
    const before = readCall();
    const taken = run(
      before,
      actions.recordReading({
        ...nothingRead,
        requirements: [{ ...requirement("2.7"), id: "condition-1.1" }],
      }),
    );
    expect(DuplicateId.is(last(taken))).toBe(true);
    expect(last(taken)?.error).toBe(
      "An item of the call already has id condition-1.1.",
    );
    expect(taken.state.global).toStrictEqual(before.state.global);

    const shared = run(
      actions.recordReading({
        ...nothingRead,
        conditions: [{ ...condition("1.1"), id: "item-1" }],
        criteria: [{ ...criterion("3.1"), id: "item-1" }],
      }),
    );
    expect(DuplicateId.is(last(shared))).toBe(true);
    expect(shared.state.global).toStrictEqual(
      utils.createDocument().state.global,
    );
  });
});

describe("Grant Call v1 reading: a person's corrections", () => {
  it("corrects a condition and raises the version", () => {
    const words = "Applicants must be micro or small companies.";
    const document = run(
      readCall(),
      actions.correctItem({
        id: "condition-1.2",
        number: "1.2a",
        text: "Micro or small.",
        appliesTo: "LEAD",
        test: { fact: "SIZE", year: 2026, op: "ONE_OF", values: ["MICRO"] },
        checkedBy: "DOCUMENT",
        group: "small-companies",
        source: { fileId: guide.id, words },
      }),
    );
    expect(document.state.global.conditions[1]).toStrictEqual({
      id: "condition-1.2",
      number: "1.2a",
      text: "Micro or small.",
      appliesTo: "LEAD",
      test: { fact: "SIZE", year: 2026, op: "ONE_OF", values: ["MICRO"] },
      checkedBy: "DOCUMENT",
      group: "small-companies",
      source: { fileId: guide.id, page: null, words },
      corrected: true,
      gone: false,
      changedIn: 2,
    });
    expect(document.state.global.version).toBe(2);
    expect(document.state.global.conditions[0].changedIn).toBe(1);
  });

  it("lets a condition test the balance sheet total a company keeps", () => {
    const test = {
      fact: "BALANCE_SHEET_TOTAL" as const,
      year: 2025,
      op: "AT_MOST" as const,
      values: ["43000000"],
    };
    const document = run(
      readCall(),
      actions.correctItem({ id: "condition-1.1", test }),
    );
    expect(document.state.global.conditions[0]?.test).toStrictEqual(test);
    expect(document.state.global.conditions[0]?.corrected).toBe(true);
  });

  it("corrects a required item and empties what a person sets to null", () => {
    const limited = run(
      readCall(),
      actions.correctItem({
        id: "requirement-2.1",
        text: "A summary.",
        kind: "DOCUMENT",
        mandatory: false,
        formFileId: guide.id,
        limit: 1000,
        limitUnit: "CHARACTERS",
        copies: 3,
        maxAgeDays: 90,
        formats: ["pdf"],
      }),
    );
    expect(limited.state.global.requirements[0]).toStrictEqual({
      id: "requirement-2.1",
      number: "2.1",
      text: "A summary.",
      kind: "DOCUMENT",
      mandatory: false,
      formFileId: guide.id,
      limit: 1000,
      limitUnit: "CHARACTERS",
      copies: 3,
      maxAgeDays: 90,
      formats: ["pdf"],
      source: quote("Required item 2.1"),
      corrected: true,
      gone: false,
      changedIn: 2,
    });

    const unlimited = run(
      limited,
      actions.correctItem({
        id: "requirement-2.1",
        formFileId: null,
        limit: null,
        limitUnit: null,
        copies: null,
        maxAgeDays: null,
        text: null,
        formats: null,
        source: null,
      }),
    );
    expect(unlimited.state.global.requirements[0]).toStrictEqual({
      ...limited.state.global.requirements[0],
      formFileId: null,
      limit: null,
      limitUnit: null,
      copies: null,
      maxAgeDays: null,
      changedIn: 3,
    });
  });

  it("corrects a criterion, and empties a condition's test and group", () => {
    const document = run(
      readCall(),
      actions.correctItem({
        id: "criterion-3.1",
        name: "Innovation",
        maxPoints: 40,
        threshold: 20,
      }),
      actions.correctItem({ id: "criterion-3.1", threshold: null }),
      actions.correctItem({
        id: "condition-1.1",
        test: { fact: "COUNTRY", op: "ONE_OF", values: ["AT"] },
        group: "alpine",
      }),
      actions.correctItem({ id: "condition-1.1", test: null, group: null }),
    );
    expect(document.state.global.criteria[0]).toStrictEqual({
      id: "criterion-3.1",
      number: "3.1",
      name: "Innovation",
      maxPoints: 40,
      threshold: null,
      source: quote("Criterion 3.1"),
      corrected: true,
      gone: false,
      changedIn: 3,
    });
    expect(document.state.global.conditions[0]).toMatchObject({
      test: null,
      group: null,
      changedIn: 5,
    });
    expect(document.state.global.version).toBe(5);
  });

  it("ignores fields that belong to another kind of item", () => {
    const before = readCall();
    const after = run(
      before,
      actions.correctItem({
        id: "criterion-3.2",
        text: "Not a criterion's field.",
        mandatory: false,
        appliesTo: "PARTNER",
      }),
    );
    expect(last(after)?.error).toBeUndefined();
    expect(after.state.global.criteria[1]).toStrictEqual({
      ...before.state.global.criteria[1],
      corrected: true,
    });
    expect(after.state.global.version).toBe(1);
  });

  it("marks an item corrected without a new version when nothing changed", () => {
    const document = run(
      readCall(),
      actions.correctItem({ id: "requirement-2.2", text: "Required item 2.2" }),
    );
    expect(document.state.global.requirements[1]).toMatchObject({
      corrected: true,
      changedIn: 1,
    });
    expect(document.state.global.version).toBe(1);
  });

  it("lets a person mark an item gone and bring it back", () => {
    const gone = run(
      readCall(),
      actions.correctItem({ id: "criterion-3.2", gone: true }),
    );
    expect(gone.state.global.criteria[1]).toMatchObject({
      corrected: true,
      gone: true,
      changedIn: 2,
    });
    const back = run(
      gone,
      actions.correctItem({ id: "criterion-3.2", gone: false }),
    );
    expect(back.state.global.criteria[1]).toMatchObject({
      gone: false,
      changedIn: 3,
    });
  });

  it("refuses a correction of an item the call lacks", () => {
    const before = readCall();
    const after = run(
      before,
      actions.correctItem({ id: "item-none", gone: true }),
    );
    expect(ItemNotFound.is(last(after))).toBe(true);
    expect(last(after)?.error).toBe(
      "No condition, required item or criterion has id item-none.",
    );
    expect(after.state.global).toStrictEqual(before.state.global);
  });

  it("refuses a number another item of the list carries", () => {
    const before = readCall();
    const after = run(
      before,
      actions.correctItem({ id: "requirement-2.2", number: "2.1", text: "x" }),
    );
    expect(DuplicateNumber.is(last(after))).toBe(true);
    expect(last(after)?.error).toBe("Another item is already numbered 2.1.");
    expect(after.state.global).toStrictEqual(before.state.global);

    const otherList = run(
      before,
      actions.correctItem({ id: "requirement-2.2", number: "1.1" }),
    );
    expect(last(otherList)?.error).toBeUndefined();
    expect(otherList.state.global.requirements[1].number).toBe("1.1");
  });

  it("refuses a new source that quotes no words", () => {
    const before = readCall();
    const after = run(
      before,
      actions.correctItem({ id: "condition-1.1", source: quote("") }),
    );
    expect(MissingWords.is(last(after))).toBe(true);
    expect(after.state.global).toStrictEqual(before.state.global);
  });
});

describe("Grant Call v1 reading: a person's own items", () => {
  it("adds a condition, a required item and a criterion", () => {
    const document = run(
      readCall(),
      actions.addItem({ condition: condition("1.9") }),
      actions.addItem({
        requirement: requirement("2.9"),
        criterion: criterion("3.9"),
      }),
    );
    const marks = { corrected: true, gone: false };
    expect(document.state.global.conditions[2]).toStrictEqual({
      ...condition("1.9"),
      test: null,
      group: null,
      ...marks,
      changedIn: 2,
    });
    expect(document.state.global.requirements[2]).toMatchObject({
      id: "requirement-2.9",
      ...marks,
      changedIn: 3,
    });
    expect(document.state.global.criteria[2]).toMatchObject({
      id: "criterion-3.9",
      ...marks,
      changedIn: 3,
    });
    expect(document.state.global.version).toBe(3);
    expect(document.state.global.reading).toBe("READ");
  });

  it("adds items to a call that couldn't be read", () => {
    const document = run(actions.addItem({ criterion: criterion("1") }));
    expect(document.state.global.criteria).toHaveLength(1);
    expect(document.state.global.reading).toBe("NOT_READ");
    expect(document.state.global.version).toBe(1);
  });

  it("changes nothing when no item is given", () => {
    const before = readCall();
    const after = run(before, actions.addItem({}));
    expect(last(after)?.error).toBeUndefined();
    expect(after.state.global).toStrictEqual(before.state.global);
  });

  it.each([
    { list: "conditions", item: { condition: condition("1.2", "Again") } },
    { list: "required items", item: { requirement: requirement("2.2") } },
    { list: "criteria", item: { criterion: criterion("3.2") } },
  ])("refuses a number that one of the $list already carries", (each) => {
    const before = readCall();
    const after = run(before, actions.addItem(each.item));
    expect(DuplicateNumber.is(last(after))).toBe(true);
    expect(last(after)?.error).toBe(
      `One of the ${each.list} is already numbered ${each.list === "conditions" ? "1.2" : each.list === "criteria" ? "3.2" : "2.2"}.`,
    );
    expect(after.state.global).toStrictEqual(before.state.global);
  });

  it("refuses an id already in use, and an item that quotes no words", () => {
    const before = readCall();
    const taken = run(
      before,
      actions.addItem({
        criterion: { ...criterion("3.9"), id: "condition-1.1" },
      }),
    );
    expect(DuplicateId.is(last(taken))).toBe(true);
    expect(taken.state.global).toStrictEqual(before.state.global);

    const shared = run(
      before,
      actions.addItem({
        condition: { ...condition("1.9"), id: "item-9" },
        requirement: { ...requirement("2.9"), id: "item-9" },
      }),
    );
    expect(DuplicateId.is(last(shared))).toBe(true);
    expect(shared.state.global).toStrictEqual(before.state.global);

    const wordless = run(
      before,
      actions.addItem({
        condition: { ...condition("1.9"), source: quote("") },
      }),
    );
    expect(MissingWords.is(last(wordless))).toBe(true);
    expect(wordless.state.global).toStrictEqual(before.state.global);
  });
});

describe("Grant Call v1 reading: one run reads a request", () => {
  const asked = () => run(readCall(), actions.requestReading({ at: TUESDAY }));

  it("lets the first run claim the request and refuses a second", () => {
    const claimed = run(
      asked(),
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
    );
    expect(claimed.state.global.readingBy).toEqual({
      askedAt: TUESDAY,
      run: "run-1",
    });
    const second = run(
      claimed,
      actions.startReading({ askedAt: TUESDAY, run: "run-2" }),
    );
    expect(ReadingTaken.is(last(second))).toBe(true);
    expect(second.state.global.readingBy?.run).toBe("run-1");
    // A retry of the same run may go on.
    const retry = run(
      claimed,
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
    );
    expect(last(retry)?.error).toBeUndefined();
  });

  it("refuses a claim on a request that isn't open", () => {
    const none = run(
      readCall(),
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
    );
    expect(NotAsked.is(last(none))).toBe(true);
    expect(none.state.global.readingBy ?? null).toBeNull();
    const replaced = run(
      asked(),
      actions.requestReading({ at: WEDNESDAY }),
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
    );
    expect(NotAsked.is(last(replaced))).toBe(true);
  });

  it("ends the claim with the answer, and leaves a claim on a newer request", () => {
    const read = run(
      asked(),
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
      actions.recordReading({ ...nothingRead, askedAt: TUESDAY }),
    );
    expect(read.state.global.readingBy).toBeNull();

    const newer = run(
      asked(),
      actions.startReading({ askedAt: TUESDAY, run: "run-1" }),
      actions.requestReading({ at: WEDNESDAY }),
      actions.startReading({ askedAt: WEDNESDAY, run: "run-2" }),
      actions.failReading({ tryAgain: true, askedAt: TUESDAY }),
    );
    expect(newer.state.global.readingBy).toEqual({
      askedAt: WEDNESDAY,
      run: "run-2",
    });
  });
});
