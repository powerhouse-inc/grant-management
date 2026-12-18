import { describe, expect, it } from "vitest";
import { changeMarks, conditionMarks } from "../call-changes.js";
import { PERSON, anApplication } from "./fixtures.js";

const item = (id: string, changedIn: number, gone = false) => ({
  id,
  changedIn,
  gone,
});

describe("changeMarks", () => {
  it("marks an item changed after the version we follow, before the refresh", () => {
    const marks = changeMarks(anApplication({ callVersion: 2 }), [
      item("r1", 3),
      item("r2", 2),
      item("r3", 1),
    ]);
    expect([...marks]).toEqual([["r1", { version: 3, matched: false }]]);
  });

  it("keeps the mark the refresh stored, after our version caught up", () => {
    const application = anApplication({
      callVersion: 3,
      changedByCall: [
        { itemId: "r1", changedIn: 3 },
        { itemId: "r3", changedIn: 2 },
      ],
    });
    const marks = changeMarks(application, [
      item("r1", 3),
      item("r2", 3),
      item("r3", 2),
    ]);
    expect([...marks]).toEqual([
      ["r1", { version: 3, matched: true }],
      ["r3", { version: 2, matched: true }],
    ]);
  });

  it("says a newer change is not matched yet, over a stored mark", () => {
    const application = anApplication({
      callVersion: 2,
      changedByCall: [{ itemId: "r1", changedIn: 2 }],
    });
    expect(changeMarks(application, [item("r1", 4)]).get("r1")).toEqual({
      version: 4,
      matched: false,
    });
  });

  it("marks no gone item, and nothing before the first match", () => {
    const stored = anApplication({
      callVersion: 2,
      changedByCall: [{ itemId: "r1", changedIn: 2 }],
    });
    expect(changeMarks(stored, [item("r1", 3, true)]).size).toBe(0);
    const fresh = anApplication({ stage: "CONSIDERING", callVersion: 0 });
    expect(changeMarks(fresh, [item("r1", 1), item("r2", 2)]).size).toBe(0);
  });

  it("shows only stored marks once the application no longer follows its call", () => {
    const application = anApplication({
      stage: "SUBMITTED",
      callVersion: 2,
      changedByCall: [{ itemId: "r2", changedIn: 2 }],
    });
    const marks = changeMarks(application, [item("r1", 3), item("r2", 2)]);
    expect([...marks]).toEqual([["r2", { version: 2, matched: true }]]);
  });

  it("reads a state kept before marks were stored", () => {
    const application = anApplication({ callVersion: 2 });
    application.changedByCall = undefined;
    expect(changeMarks(application, [item("r1", 2)]).size).toBe(0);
  });
});

describe("conditionMarks", () => {
  const conditions = [
    { ...item("c1", 3), applies: true },
    { ...item("c2", 3), applies: false },
    { ...item("c3", 2), applies: true },
  ];
  const stored = [
    { itemId: "c1", changedIn: 3 },
    { itemId: "c2", changedIn: 3 },
    { itemId: "c3", changedIn: 2 },
  ];

  it("marks only the conditions for our role", () => {
    const marks = conditionMarks(
      anApplication({ callVersion: 3, changedByCall: stored }),
      conditions,
    );
    expect([...marks.keys()]).toEqual(["c1", "c3"]);
  });

  it("drops a mark once a person confirmed our reading of that version or a later one", () => {
    const marks = conditionMarks(
      anApplication({
        callVersion: 3,
        changedByCall: stored,
        readingCheck: {
          callVersion: 2,
          by: PERSON,
          at: "2026-10-01T09:00:00.000Z",
        },
      }),
      conditions,
    );
    expect([...marks.keys()]).toEqual(["c1"]);
  });

  it("keeps a mark not matched yet, whatever was checked before", () => {
    const marks = conditionMarks(
      anApplication({
        callVersion: 2,
        readingCheck: {
          callVersion: 2,
          by: PERSON,
          at: "2026-10-01T09:00:00.000Z",
        },
      }),
      conditions,
    );
    expect([...marks]).toEqual([["c1", { version: 3, matched: false }]]);
  });
});
