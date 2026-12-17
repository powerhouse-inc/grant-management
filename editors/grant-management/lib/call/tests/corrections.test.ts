import { GrantCall } from "document-models/grant-call";
import { describe, expect, it } from "vitest";
import {
  dateCorrection,
  dateFields,
  dateFormOf,
  detailsCorrection,
  detailsFormOf,
  instantInZone,
  isTimeZone,
  itemCorrection,
  itemFormOf,
  newItem,
  numberTaken,
} from "../corrections.js";
import { readCallState } from "../read-call.js";
import type { CallState } from "../types.js";
import {
  aCall,
  condition,
  criterion,
  date,
  GUIDE,
  requirement,
} from "./fixtures.js";

const { actions, reducer, utils } = GrantCall;
type Doc = ReturnType<typeof utils.createDocument>;
type AnyAction = Parameters<typeof reducer>[1];

/** Applies an action to the real call model and fails on a refusal. */
function apply(document: Doc, ...steps: AnyAction[]): Doc {
  let next = document;
  for (const step of steps) {
    next = reducer(next, step);
    const error = next.operations.global.at(-1)?.error;
    if (error) throw new Error(`${step.type} was refused: ${error}`);
  }
  return next;
}

/** The call as the screen would read it from the server. */
function shownOf(document: Doc): CallState {
  const call = readCallState(structuredClone(document.state.global));
  if (call === null) throw new Error("Not a call");
  return call;
}

const withGuide = () =>
  apply(
    utils.createDocument(),
    actions.addCallFile({
      id: GUIDE,
      name: "Guide for applicants",
      url: "https://northwind.example/guide.pdf",
    }),
  );

function value<T>(
  built: { ok: true; value: T } | { ok: false; message: string },
): T {
  if (!built.ok) throw new Error(built.message);
  return built.value;
}

describe("instantInZone", () => {
  it("gives the moment a clock in the funder's zone shows a time", () => {
    expect(instantInZone("2027-05-14", "17:00", "Europe/Vienna")).toBe(
      "2027-05-14T15:00:00.000Z",
    );
    expect(instantInZone("2027-01-14", "17:00", "Europe/Vienna")).toBe(
      "2027-01-14T16:00:00.000Z",
    );
    expect(instantInZone("2027-05-14", "12:00", "America/New_York")).toBe(
      "2027-05-14T16:00:00.000Z",
    );
  });

  it("refuses what is not a day, a time or a zone", () => {
    expect(instantInZone("14.5.2027", "17:00", "Europe/Vienna")).toBeNull();
    expect(instantInZone("2027-05-14", "25:00", "Europe/Vienna")).toBeNull();
    expect(instantInZone("2027-05-14", "17:00", "Mars/Olympus")).toBeNull();
    expect(isTimeZone("")).toBe(false);
  });
});

describe("dates", () => {
  it("shows a stored date on the funder's clock", () => {
    expect(dateFormOf(date("d1"), "")).toMatchObject({
      kind: "CUT_OFF",
      day: "2027-05-14",
      timeKnown: true,
      time: "17:00",
      timeZone: "Europe/Vienna",
      gone: false,
    });
  });

  it("stores a day without a time as midnight UTC", () => {
    const form = { ...dateFormOf(null, "Europe/Vienna"), day: "2027-06-30" };
    expect(value(dateFields(form))).toEqual({
      kind: "CUT_OFF",
      at: "2027-06-30T00:00:00.000Z",
      timeKnown: false,
      timeZone: "Europe/Vienna",
    });
  });

  it("asks for a day, a zone and a time before anything is sent", () => {
    const form = dateFormOf(null, "Europe/Vienna");
    expect(dateFields(form).ok).toBe(false);
    expect(
      dateFields({ ...form, day: "2027-06-30", timeZone: "Vienna" }).ok,
    ).toBe(false);
    expect(
      dateFields({ ...form, day: "2027-06-30", timeKnown: true, time: "" }).ok,
    ).toBe(false);
  });

  it("adds a date to the real call and corrects it, sending only what changed", () => {
    const form = {
      ...dateFormOf(null, "Europe/Vienna"),
      day: "2027-05-14",
      timeKnown: true,
      time: "17:00",
    };
    let document = apply(
      withGuide(),
      actions.addDate({ id: "d1", ...value(dateFields(form)) }),
    );
    const held = shownOf(document).dates[0];
    expect(held).toMatchObject({
      at: "2027-05-14T15:00:00.000Z",
      corrected: true,
    });

    expect(value(dateCorrection(held, dateFormOf(held, "")))).toBeNull();

    const correction = value(
      dateCorrection(held, { ...dateFormOf(held, ""), day: "2027-05-21" }),
    );
    expect(correction).toEqual({ id: "d1", at: "2027-05-21T15:00:00.000Z" });
    if (correction === null) throw new Error("unreachable");
    document = apply(document, actions.correctDate(correction));
    expect(shownOf(document).dates[0]?.at).toBe("2027-05-21T15:00:00.000Z");
  });

  it("keeps, changes and empties the funder's words a date rests on", () => {
    const form = {
      ...dateFormOf(null, "Europe/Vienna", GUIDE),
      day: "2027-06-30",
      quotePage: "3",
      quoteWords: "Applications close on 30 June.",
    };
    const fields = value(dateFields(form));
    expect(fields.source).toEqual({
      fileId: GUIDE,
      page: 3,
      words: "Applications close on 30 June.",
    });
    let document = apply(withGuide(), actions.addDate({ id: "d9", ...fields }));
    const held = shownOf(document).dates[0];
    expect(held.source?.words).toBe("Applications close on 30 June.");
    expect(dateFormOf(held, "").quoteWords).toBe(
      "Applications close on 30 June.",
    );
    expect(value(dateCorrection(held, dateFormOf(held, "")))).toBeNull();

    const emptied = value(
      dateCorrection(held, { ...dateFormOf(held, ""), quoteWords: " " }),
    );
    expect(emptied).toEqual({ id: "d9", source: null });
    if (emptied === null) throw new Error("unreachable");
    document = apply(document, actions.correctDate(emptied));
    expect(shownOf(document).dates[0]?.source).toBeNull();

    expect(dateFields({ ...form, quoteFileId: "" }).ok).toBe(false);
    expect(dateFields({ ...form, quotePage: "zero" }).ok).toBe(false);
  });

  it("marks a date the call no longer gives", () => {
    const held = date("d1");
    expect(
      value(dateCorrection(held, { ...dateFormOf(held, ""), gone: true })),
    ).toEqual({ id: "d1", gone: true });
  });
});

describe("details", () => {
  const call = aCall({ url: "https://northwind.example/open-tools-3" });

  it("sends nothing when the form changes nothing", () => {
    expect(value(detailsCorrection(call, detailsFormOf(call)))).toBeNull();
  });

  it("sends only the changed fields, and null for an emptied one", () => {
    const form = {
      ...detailsFormOf(call),
      title: "Open Tools Round 4",
      programme: " ",
      fundingRate: "60",
      languages: "en, sl",
      rolling: true,
    };
    expect(value(detailsCorrection(call, form))).toEqual({
      title: "Open Tools Round 4",
      programme: null,
      fundingRate: 60,
      languages: ["en", "sl"],
      rolling: true,
    });
  });

  it("is taken by the real call, which marks the fields as set by a person", () => {
    const correction = value(
      detailsCorrection(aCall(), {
        ...detailsFormOf(aCall()),
        funder: "Northwind Foundation",
        amountMax: "90000",
        currency: "eur",
      }),
    );
    if (correction === null) throw new Error("unreachable");
    const before = shownOf(withGuide());
    const after = shownOf(
      apply(withGuide(), actions.correctDetails(correction)),
    );
    expect(after.funder).toBe("Northwind Foundation");
    expect(after.amountMax).toBe(90000);
    expect(after.setByPerson).toEqual(
      expect.arrayContaining(["funder", "amountMax"]),
    );
    expect(before.setByPerson).toEqual([]);
  });

  it.each([
    ["50000", 50000],
    ["50 000", 50000],
    ["50,000", 50000],
    ["50.000", 50000],
    ["12.500,50", 12500.5],
    ["12,500.50", 12500.5],
  ])("reads the largest grant %j as %j, never as fifty", (typed, amount) => {
    const correction = value(
      detailsCorrection(call, {
        ...detailsFormOf(call),
        amountMin: "",
        amountMax: typed,
      }),
    );
    expect(correction?.amountMax).toBe(amount);
  });

  it("reads a funding rate with a decimal comma, and refuses one that reads two ways", () => {
    const form = detailsFormOf(call);
    expect(
      value(detailsCorrection(call, { ...form, fundingRate: "70,5" }))
        ?.fundingRate,
    ).toBe(70.5);
    const unclear = detailsCorrection(call, { ...form, threshold: "12.500" });
    expect(unclear.ok).toBe(false);
    expect(!unclear.ok && unclear.message).toContain('"12.500"');
  });

  it.each([
    [{ url: "northwind.example" }, "link"],
    [{ currency: "euro" }, "currency"],
    [{ amountMin: "-5" }, "amount"],
    [{ amountMin: "90000", amountMax: "100" }, "smallest"],
    [{ fundingRate: "130" }, "rate"],
    [{ threshold: "many" }, "number"],
  ])("refuses %o in plain words", (changes, word) => {
    const built = detailsCorrection(call, {
      ...detailsFormOf(call),
      ...changes,
    });
    expect(built.ok).toBe(false);
    expect(!built.ok && built.message.toLowerCase()).toContain(word);
  });
});

describe("items", () => {
  const blank = (kind: "CONDITION" | "REQUIREMENT" | "CRITERION") => ({
    ...itemFormOf(kind, null, GUIDE),
    number: "4.2",
    text: "Registered in the region",
    quotePage: "7",
    quoteWords: "Applicants must be registered in the region.",
  });

  it("adds a condition with a test code can run, and the real call takes it", () => {
    const input = value(
      newItem(
        {
          ...blank("CONDITION"),
          testFact: "COUNTRY",
          testOp: "ONE_OF",
          testValues: "SI, AT",
          group: "pilot-2027",
        },
        "condition-new",
      ),
    );
    const call = shownOf(apply(withGuide(), actions.addItem(input)));
    expect(call.conditions[0]).toMatchObject({
      id: "condition-new",
      number: "4.2",
      text: "Registered in the region",
      appliesTo: "EVERYONE",
      group: "pilot-2027",
      test: { fact: "COUNTRY", op: "ONE_OF", values: ["SI", "AT"] },
      source: {
        fileId: GUIDE,
        page: 7,
        words: "Applicants must be registered in the region.",
      },
      corrected: true,
    });
  });

  it("adds a required item and a criterion", () => {
    const required = value(
      newItem(
        {
          ...blank("REQUIREMENT"),
          kind: "DOCUMENT",
          limit: "3",
          limitUnit: "PAGES",
          copies: "2",
          maxAgeDays: "90",
          formats: "PDF, DOCX",
        },
        "requirement-new",
      ),
    );
    const scored = value(
      newItem(
        { ...blank("CRITERION"), maxPoints: "30", threshold: "15.5" },
        "criterion-new",
      ),
    );
    const call = shownOf(
      apply(withGuide(), actions.addItem(required), actions.addItem(scored)),
    );
    expect(call.requirements[0]).toMatchObject({
      kind: "DOCUMENT",
      limit: 3,
      limitUnit: "PAGES",
      copies: 2,
      maxAgeDays: 90,
      formats: ["PDF", "DOCX"],
    });
    expect(call.criteria[0]).toMatchObject({
      name: "Registered in the region",
      maxPoints: 30,
      threshold: 15.5,
    });
  });

  it("corrects an item on the real call, sending only what changed", () => {
    const added = value(newItem(blank("CONDITION"), "condition-new"));
    let document = apply(withGuide(), actions.addItem(added));
    const held = shownOf(document).conditions[0];

    expect(
      value(itemCorrection(held, itemFormOf("CONDITION", held, GUIDE))),
    ).toBeNull();

    const correction = value(
      itemCorrection(held, {
        ...itemFormOf("CONDITION", held, GUIDE),
        text: "Registered in the region for two years",
        appliesTo: "LEAD",
      }),
    );
    expect(correction).toEqual({
      id: "condition-new",
      text: "Registered in the region for two years",
      appliesTo: "LEAD",
    });
    if (correction === null) throw new Error("unreachable");
    const versionBefore = shownOf(document).version;
    document = apply(document, actions.correctItem(correction));
    const after = shownOf(document);
    expect(after.conditions[0]).toMatchObject({
      text: "Registered in the region for two years",
      appliesTo: "LEAD",
      number: "4.2",
    });
    expect(after.version).toBeGreaterThan(versionBefore);
  });

  it("keeps the funder form a required item belongs in", () => {
    const held = requirement("1", { formFileId: "file-form" });
    const form = itemFormOf("REQUIREMENT", held, GUIDE);
    expect(form.formFileId).toBe("file-form");
    const correction = value(
      itemCorrection(held, { ...form, mandatory: false }),
    );
    expect(correction).toEqual({ id: held.id, mandatory: false });
  });

  it("adds a required item's funder form, changes it and clears it", () => {
    const id = "requirement-new";
    const added = value(
      newItem({ ...blank("REQUIREMENT"), formFileId: "file-form" }, id),
    );
    let document = apply(withGuide(), actions.addItem(added));
    const first = shownOf(document).requirements[0];
    expect(first).toMatchObject({
      id,
      formFileId: "file-form",
      corrected: true,
    });

    const changed = value(
      itemCorrection(first, {
        ...itemFormOf("REQUIREMENT", first, GUIDE),
        formFileId: "file-other",
      }),
    );
    expect(changed).toEqual({ id, formFileId: "file-other" });
    if (changed === null) throw new Error("unreachable");
    document = apply(document, actions.correctItem(changed));
    expect(shownOf(document).requirements[0].formFileId).toBe("file-other");

    const held = shownOf(document).requirements[0];
    const cleared = value(
      itemCorrection(held, {
        ...itemFormOf("REQUIREMENT", held, GUIDE),
        formFileId: "",
      }),
    );
    expect(cleared).toEqual({ id, formFileId: null });
    if (cleared === null) throw new Error("unreachable");
    document = apply(document, actions.correctItem(cleared));
    expect(shownOf(document).requirements[0].formFileId).toBeNull();
  });

  it("marks an item the call dropped, and renames a criterion", () => {
    const heldCondition = condition("1");
    expect(
      value(
        itemCorrection(heldCondition, {
          ...itemFormOf("CONDITION", heldCondition, GUIDE),
          gone: true,
        }),
      ),
    ).toEqual({ id: heldCondition.id, gone: true });
    const heldCriterion = criterion("1");
    expect(
      value(
        itemCorrection(heldCriterion, {
          ...itemFormOf("CRITERION", heldCriterion, GUIDE),
          text: "Impact",
        }),
      ),
    ).toEqual({ id: heldCriterion.id, name: "Impact" });
  });

  it.each([
    [{ number: " " }, "number"],
    [{ text: "" }, "asks"],
    [{ quoteWords: "" }, "exact words"],
    [{ quoteFileId: "" }, "exact words"],
    [{ quotePage: "0" }, "page"],
    [{ quotePage: "seven" }, "page"],
    [
      {
        testFact: "EMPLOYEES" as const,
        testOp: "BETWEEN" as const,
        testValues: "10",
      },
      "values",
    ],
    [
      {
        testFact: "COUNTRY" as const,
        testOp: "ONE_OF" as const,
        testValues: "",
      },
      "values",
    ],
    [{ testFact: "COUNTRY" as const, testYear: "soon" }, "number"],
  ])("refuses a condition with %o before it is sent", (changes, word) => {
    const built = newItem({ ...blank("CONDITION"), ...changes }, "id");
    expect(built.ok).toBe(false);
    expect(!built.ok && built.message.toLowerCase()).toContain(word);
  });

  it("refuses a required item or a criterion with a bad number", () => {
    expect(newItem({ ...blank("REQUIREMENT"), limit: "a few" }, "id").ok).toBe(
      false,
    );
    expect(newItem({ ...blank("CRITERION"), maxPoints: "top" }, "id").ok).toBe(
      false,
    );
  });

  it("reads grouped limits and points, and refuses points that read two ways", () => {
    const required = value(
      newItem({ ...blank("REQUIREMENT"), limit: "1,000" }, "id"),
    );
    expect(required.requirement).toMatchObject({ limit: 1000 });
    const scored = value(
      newItem({ ...blank("CRITERION"), maxPoints: "12,5" }, "id"),
    );
    expect(scored.criterion).toMatchObject({ maxPoints: 12.5 });
    const unclear = newItem(
      { ...blank("CRITERION"), threshold: "1.000" },
      "id",
    );
    expect(unclear.ok).toBe(false);
    expect(!unclear.ok && unclear.message).toContain("two ways");
  });

  it("says a number is taken before the reducer refuses it, gone items too", () => {
    const lists = aCall({
      conditions: [condition("1"), condition("2", { gone: true })],
      requirements: [requirement("1")],
    });
    const form = (number: string) => ({
      itemKind: "CONDITION" as const,
      number,
    });
    expect(numberTaken(form("1"), lists, null)).toContain("already has");
    expect(numberTaken(form(" 2 "), lists, null)).toContain("no longer has");
    expect(numberTaken(form("1"), lists, "condition-1")).toBeNull();
    expect(numberTaken(form("3"), lists, null)).toBeNull();
    expect(
      numberTaken({ itemKind: "REQUIREMENT", number: "1" }, lists, null),
    ).not.toBeNull();
    expect(
      numberTaken({ itemKind: "CRITERION", number: "1" }, lists, null),
    ).toBeNull();
  });

  it("leaves out a limit's unit when there is no limit", () => {
    const built = value(
      newItem({ ...blank("REQUIREMENT"), limitUnit: "WORDS" }, "id"),
    );
    expect(built.requirement).toMatchObject({ limit: null, limitUnit: null });
  });
});
