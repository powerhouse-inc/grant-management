import { describe, expect, it } from "vitest";
import { askedItems, changesSince, fileName, readCall } from "../call.js";
import type { ApplicationState } from "../types.js";
import { aCall, anApplication, requirement, row } from "./fixtures.js";

describe("readCall", () => {
  it("is null when the answer isn't a call", () => {
    expect(readCall("call-1", null)).toBeNull();
    expect(readCall("call-1", "text")).toBeNull();
    expect(readCall("call-1", [1, 2])).toBeNull();
  });

  it("reads an empty state as a call with nothing in it", () => {
    expect(readCall("call-1", {})).toEqual({
      id: "call-1",
      title: null,
      funder: null,
      programme: null,
      version: 0,
      aiRule: null,
      amountMin: null,
      amountMax: null,
      fundingRate: null,
      fundingRatesBySize: [],
      currency: null,
      languages: [],
      files: [],
      cutOffs: [],
      requirements: [],
      conditions: [],
      criteria: [],
    });
  });

  it("reads the conditions, and leaves out one without an id", () => {
    expect(
      readCall("call-1", {
        conditions: [
          {
            id: "c1",
            number: "4.1",
            text: "Registered in the region",
            changedIn: 2,
          },
          { id: "c2", gone: true },
          { number: "4.3" },
        ],
      })?.conditions,
    ).toEqual([
      {
        id: "c1",
        number: "4.1",
        text: "Registered in the region",
        gone: false,
        changedIn: 2,
      },
      { id: "c2", number: "", text: "", gone: true, changedIn: 0 },
    ]);
  });

  it("reads the funding rates a call sets by company size, without their quotes", () => {
    const source = { fileId: "file-guide", page: 3, words: "small up to 45%" };
    expect(
      readCall("call-1", {
        fundingRatesBySize: [
          { size: "SMALL", rate: 45, source },
          { size: "LARGE", rate: 25, source },
          { size: "HUGE", rate: 5, source },
          { size: "MEDIUM", rate: "35" },
          "45%",
        ],
      })?.fundingRatesBySize,
    ).toEqual([
      { size: "SMALL", rate: 45 },
      { size: "LARGE", rate: 25 },
    ]);
  });

  it("reads the deadlines the call still gives, the earliest first", () => {
    const call = readCall("call-1", {
      dates: [
        {
          id: "d2",
          kind: "CUT_OFF",
          at: "2027-06-01T15:00:00.000Z",
          timeKnown: true,
          timeZone: "Europe/Brussels",
        },
        { id: "d0", kind: "OPENS", at: "2027-01-01T00:00:00.000Z" },
        {
          id: "d1",
          kind: "CUT_OFF",
          at: "2027-03-01T00:00:00.000Z",
          timeKnown: false,
          timeZone: "Europe/Brussels",
        },
        {
          id: "d3",
          kind: "CUT_OFF",
          at: "2027-09-01T00:00:00.000Z",
          gone: true,
        },
        { id: "d4", kind: "CUT_OFF", at: "not a time" },
      ],
    });
    expect(call?.cutOffs).toEqual([
      {
        dateId: "d1",
        at: "2027-03-01T00:00:00.000Z",
        timeKnown: false,
        timeZone: "Europe/Brussels",
      },
      {
        dateId: "d2",
        at: "2027-06-01T15:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Brussels",
      },
    ]);
  });

  it("reads the fields the screen uses", () => {
    const call = readCall("call-1", {
      title: "Pilot lines for small makers",
      funder: "Harbour Innovation Fund",
      programme: "Maker pilots",
      version: 3,
      aiRule: {
        rule: "DISCLOSE",
        source: { fileId: "file-guide", page: 4, words: "Declare any AI use." },
      },
      amountMin: 10000,
      amountMax: 60000,
      fundingRate: 70,
      currency: "EUR",
      files: [{ id: "file-guide", name: "guide.pdf" }, { id: "file-form" }],
      requirements: [
        {
          id: "req-1",
          number: "2.1",
          text: "Describe the project.",
          kind: "ANSWER",
          mandatory: true,
          formFileId: "file-form",
          limit: 2000,
          limitUnit: "CHARACTERS",
          formats: ["PDF", 7],
          source: { fileId: "file-guide", page: 9, words: "Describe it." },
          changedIn: 2,
        },
      ],
      criteria: [{ id: "c1", number: "A", name: "Impact", maxPoints: 30 }],
    });
    expect(call).toMatchObject({
      version: 3,
      aiRule: {
        rule: "DISCLOSE",
        source: { fileId: "file-guide", page: 4, words: "Declare any AI use." },
      },
      amountMax: 60000,
      fundingRate: 70,
      files: [
        { id: "file-guide", name: "guide.pdf" },
        { id: "file-form", name: "file-form" },
      ],
      criteria: [
        { id: "c1", number: "A", name: "Impact", maxPoints: 30, gone: false },
      ],
    });
    expect(call?.requirements[0]).toEqual({
      id: "req-1",
      number: "2.1",
      text: "Describe the project.",
      kind: "ANSWER",
      mandatory: true,
      formFileId: "file-form",
      limit: 2000,
      limitUnit: "CHARACTERS",
      copies: null,
      maxAgeDays: null,
      formats: ["PDF"],
      source: { fileId: "file-guide", page: 9, words: "Describe it." },
      gone: false,
      changedIn: 2,
    });
  });

  it("trusts nothing about the shape of what it is given", () => {
    const call = readCall("call-1", {
      title: 42,
      version: "three",
      aiRule: { rule: "WHATEVER" },
      amountMax: "a lot",
      files: "none",
      requirements: [
        null,
        "text",
        { number: "no id" },
        { id: "req-2", kind: "SPELL", mandatory: "yes", source: { page: 1 } },
      ],
      criteria: [{ name: "no id" }],
    });
    expect(call).toMatchObject({
      title: null,
      version: 0,
      aiRule: null,
      amountMax: null,
      files: [],
      criteria: [],
    });
    // An item of a kind we don't know still shows, as a document that isn't mandatory.
    expect(call?.requirements).toHaveLength(1);
    expect(call?.requirements[0]).toMatchObject({
      id: "req-2",
      kind: "DOCUMENT",
      mandatory: false,
      source: null,
    });
  });
});

describe("askedItems", () => {
  const extraItems = [
    {
      id: "extra-lead",
      from: "LEAD" as const,
      text: "A signed partner letter",
      kind: "DOCUMENT" as const,
      mandatory: true,
      limit: null,
      limitUnit: null,
      dueAt: "2026-10-20T00:00:00.000Z",
    },
    {
      id: "extra-funder",
      from: "FUNDER" as const,
      text: "A newer tax certificate",
      kind: "DOCUMENT" as const,
      mandatory: true,
      limit: null,
      limitUnit: null,
      dueAt: null,
    },
  ];

  it("lists the call's items in the call's order, then the lead's, then the funder's, then the unknown", () => {
    const state = anApplication({
      extraItems,
      rows: [
        row("funder", { askedById: "extra-funder" }),
        row("lost", { askedById: "req-lost" }),
        row("b"),
        row("lead", { askedById: "extra-lead" }),
        row("a"),
      ],
    });
    const call = aCall({
      requirements: [
        requirement("req-a", { number: "1" }),
        requirement("req-b", { number: "2", limit: 500, limitUnit: "WORDS" }),
      ],
    });
    const items = askedItems(state, call);
    expect(items.map((each) => each.row.id)).toEqual([
      "a",
      "b",
      "lead",
      "funder",
      "lost",
    ]);
    expect(items.map((each) => each.asker)).toEqual([
      "CALL",
      "CALL",
      "LEAD",
      "FUNDER",
      "CALL",
    ]);
    expect(items[1]).toMatchObject({
      known: true,
      number: "2",
      limit: 500,
      limitUnit: "WORDS",
      extraItem: null,
    });
    expect(items[2]).toMatchObject({
      text: "A signed partner letter",
      dueAt: "2026-10-20T00:00:00.000Z",
      number: null,
    });
    expect(items[2].extraItem).toBe(extraItems[0]);
    expect(items[4]).toMatchObject({ known: false, text: null, kind: null });
  });

  it("drops no row while the call isn't loaded", () => {
    const state = anApplication({ rows: [row("a"), row("b")] });
    const items = askedItems(state, null);
    expect(items.map((each) => each.row.id)).toEqual(["a", "b"]);
    expect(items.every((each) => !each.known)).toBe(true);
  });

  it("marks an item the call no longer asks for", () => {
    const state = anApplication({ rows: [row("a")] });
    const [item] = askedItems(
      state,
      aCall({ requirements: [requirement("req-a", { gone: true })] }),
    );
    expect(item.gone).toBe(true);
  });
});

describe("fileName", () => {
  it("names a file of the call, or nothing", () => {
    expect(fileName(aCall(), "file-guide")).toBe("guide.pdf");
    expect(fileName(aCall(), "file-other")).toBeNull();
    expect(fileName(null, "file-guide")).toBeNull();
  });
});

describe("what changed in the call since the rows were matched", () => {
  it("names new, changed and dropped items after our version, in number order", () => {
    const view = readCall("call-1", {
      version: 3,
      requirements: [
        { id: "r1", number: "1", text: "Project description", changedIn: 1 },
        { id: "r2", number: "10", text: "Signed declaration", changedIn: 3 },
        { id: "r3", number: "2", text: "Budget table", changedIn: 2 },
        {
          id: "r4",
          number: "3",
          text: "Letter of support",
          changedIn: 3,
          gone: true,
        },
      ],
    });
    expect(view).not.toBeNull();
    const rows = ["r1", "r3", "r4"].map((askedById) => ({ askedById }));
    const state = (callVersion: number) => ({
      callVersion,
      rows: rows as unknown as ApplicationState["rows"],
      judgements: [],
    });
    expect(changesSince(view!, state(1))).toEqual([
      {
        kind: "REQUIREMENT",
        number: "2",
        text: "Budget table",
        how: "CHANGED",
      },
      {
        kind: "REQUIREMENT",
        number: "3",
        text: "Letter of support",
        how: "GONE",
      },
      {
        kind: "REQUIREMENT",
        number: "10",
        text: "Signed declaration",
        how: "NEW",
      },
    ]);
    expect(changesSince(view!, state(3))).toEqual([]);
  });

  it("names the conditions after the requirements: one we judged as changed", () => {
    const view = readCall("call-1", {
      version: 2,
      requirements: [
        { id: "r1", number: "1", text: "Project description", changedIn: 2 },
      ],
      conditions: [
        { id: "c1", number: "4.2", text: "Fewer than 50 staff", changedIn: 2 },
        { id: "c2", number: "4.10", text: "No unpaid taxes", changedIn: 2 },
        { id: "c3", number: "4.1", text: "Registered", changedIn: 1 },
        {
          id: "c4",
          number: "4.3",
          text: "A site in the region",
          changedIn: 2,
          gone: true,
        },
      ],
    });
    const judgements = [{ conditionId: "c1" }, { conditionId: "c4" }];
    expect(
      changesSince(view!, {
        callVersion: 1,
        rows: [{ askedById: "r1" }] as unknown as ApplicationState["rows"],
        judgements: judgements as unknown as ApplicationState["judgements"],
      }),
    ).toEqual([
      {
        kind: "REQUIREMENT",
        number: "1",
        text: "Project description",
        how: "CHANGED",
      },
      {
        kind: "CONDITION",
        number: "4.2",
        text: "Fewer than 50 staff",
        how: "CHANGED",
      },
      {
        kind: "CONDITION",
        number: "4.3",
        text: "A site in the region",
        how: "GONE",
      },
      {
        kind: "CONDITION",
        number: "4.10",
        text: "No unpaid taxes",
        how: "NEW",
      },
    ]);
  });
});
