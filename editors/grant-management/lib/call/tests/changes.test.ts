import { describe, expect, it } from "vitest";
import { strings } from "../../../ui/strings.js";
import {
  changedSince,
  changesSinceCheck,
  callHistory,
  dateLabel,
  dateWhen,
  recordedSince,
  whatChanged,
} from "../changes.js";
import {
  aCall,
  condition,
  criterion,
  date,
  quote,
  requirement,
} from "./fixtures.js";

describe("whatChanged", () => {
  it("finds nothing between two equal copies", () => {
    const call = aCall({
      conditions: [condition("1")],
      dates: [date("d1")],
    });
    expect(whatChanged(call, structuredClone(call))).toEqual([]);
  });

  it("says in plain words that a condition's wording changed", () => {
    const before = aCall({ conditions: [condition("4.2")] });
    const after = aCall({
      version: 2,
      conditions: [
        condition("4.2", {
          text: "Registered in the region for two years",
          changedIn: 2,
        }),
      ],
    });
    const [change, ...rest] = whatChanged(before, after);
    expect(rest).toEqual([]);
    expect(change).toMatchObject({
      about: "CONDITION",
      what: "CHANGED",
      before: "Condition 4.2",
      after: "Registered in the region for two years",
    });
    expect(change.text).toBe(
      'Condition 4.2 changed (its wording): "Registered in the region for two years".',
    );
  });

  it("names every part of an item that changed, once", () => {
    const before = aCall({ requirements: [requirement("2")] });
    const after = aCall({
      requirements: [
        requirement("2", {
          limit: 3000,
          limitUnit: "CHARACTERS",
          mandatory: false,
          source: quote("At most 3000 characters."),
        }),
      ],
    });
    const [change] = whatChanged(before, after);
    expect(change.text).toContain("its limit");
    expect(change.text.match(/its limit/g)).toHaveLength(1);
    expect(change.text).toContain("whether it must be handed in");
    expect(change.text).toContain("the funder's words it rests on");
  });

  it("ignores the marks that say how an item was handled", () => {
    const before = aCall({ criteria: [criterion("1")] });
    const after = aCall({
      criteria: [criterion("1", { corrected: true, changedIn: 3 })],
    });
    expect(whatChanged(before, after)).toEqual([]);
  });

  it("tells a new item from a dropped one", () => {
    const before = aCall({
      conditions: [condition("1"), condition("2")],
      criteria: [],
    });
    const after = aCall({
      conditions: [condition("1"), condition("2", { gone: true })],
      criteria: [criterion("A")],
    });
    expect(
      whatChanged(before, after).map((each) => [each.about, each.what]),
    ).toEqual([
      ["CONDITION", "GONE"],
      ["CRITERION", "ADDED"],
    ]);
  });

  it("says nothing of an item that was gone before and is gone still", () => {
    const gone = condition("1", { gone: true });
    expect(
      whatChanged(aCall({ conditions: [gone] }), aCall({ conditions: [gone] })),
    ).toEqual([]);
  });

  it("says when a deadline moved, was added or is no longer given", () => {
    const before = aCall({ dates: [date("d1"), date("d2")] });
    const after = aCall({
      dates: [
        date("d1", { at: "2027-05-21T15:00:00.000Z" }),
        date("d2", { gone: true }),
        date("d3", { kind: "RESULT", timeKnown: false }),
      ],
    });
    const changes = whatChanged(before, after);
    expect(changes.map((each) => each.what)).toEqual([
      "CHANGED",
      "GONE",
      "ADDED",
    ]);
    expect(changes[0]?.text).toBe(
      "Deadline moved from 14 May 2027, 17:00 (Europe/Vienna) to 21 May 2027, 17:00 (Europe/Vienna).",
    );
    expect(changes[2]?.text).toContain("Result");
  });

  it("says when the funder's rule on AI changed", () => {
    const before = aCall({ aiRule: { rule: "ALLOWED", source: null } });
    const after = aCall({
      aiRule: { rule: "BANNED", source: quote("No generated text.") },
    });
    const [change] = whatChanged(before, after);
    expect(change).toMatchObject({ about: "AI_RULE", what: "CHANGED" });
    expect(change.before).not.toBe(change.after);
  });

  it("says when only the words behind the AI rule changed", () => {
    const before = aCall({
      aiRule: { rule: "BANNED", source: quote("No generated text.") },
    });
    const after = aCall({
      aiRule: { rule: "BANNED", source: quote("No generated text at all.") },
    });
    expect(whatChanged(before, after)[0]?.text).toBe(
      "The funder's words on AI changed.",
    );
  });
});

describe("dateLabel", () => {
  it("writes a day without a time as the day alone", () => {
    expect(
      dateLabel({
        at: "2027-05-14T00:00:00.000Z",
        timeKnown: false,
        timeZone: "Europe/Vienna",
      }),
    ).toBe("14 May 2027, time not given");
  });

  it("writes a known time in the funder's zone", () => {
    expect(
      dateLabel({
        at: "2027-05-14T15:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Vienna",
      }),
    ).toBe("14 May 2027, 17:00 (Europe/Vienna)");
  });
});

describe("changedSince", () => {
  it("lists the items a later version touched", () => {
    const call = aCall({
      version: 3,
      conditions: [condition("1"), condition("2", { changedIn: 3 })],
      requirements: [requirement("1", { changedIn: 2, gone: true })],
      criteria: [criterion("1", { changedIn: 1 })],
    });
    expect(changedSince(call, 1).map((each) => [each.key, each.what])).toEqual([
      ["item:condition-2", "CHANGED"],
      ["item:requirement-1", "GONE"],
    ]);
    expect(changedSince(call, 3)).toEqual([]);
  });
});

describe("recordedSince", () => {
  const call = aCall({
    changes: [
      {
        id: "c2",
        at: "2027-03-03T09:00:00.000Z",
        what: "The deadline moved.",
        before: "14 May",
        after: "21 May",
      },
      {
        id: "c1",
        at: "2027-03-01T09:00:00.000Z",
        what: "The call opened.",
        before: null,
        after: null,
      },
    ],
  });

  it("gives what the history holds after a moment, the oldest first", () => {
    expect(
      recordedSince(call, "2027-03-02T00:00:00.000Z").map((each) => each.text),
    ).toEqual(["The deadline moved."]);
    expect(recordedSince(call, null).map((each) => each.key)).toEqual([
      "recorded:c1",
      "recorded:c2",
    ]);
  });

  it("gives the whole history with its days, the newest first", () => {
    expect(callHistory(call).map((each) => each.text)).toEqual([
      "3 Mar 2027: The deadline moved.",
      "1 Mar 2027: The call opened.",
    ]);
    expect(callHistory(call)[0]).toMatchObject({
      before: "14 May",
      after: "21 May",
    });
    expect(callHistory(aCall())).toEqual([]);
  });
});

describe("changesSinceCheck", () => {
  const checked = { callVersion: 1, at: "2027-03-02T00:00:00.000Z" };
  const shown = aCall({ conditions: [condition("1")] });
  const fresh = aCall({
    version: 2,
    conditions: [condition("1", { text: "Changed", changedIn: 2 })],
  });

  it("names the exact difference when the screen holds the checked copy", () => {
    const { found } = changesSinceCheck({ shown, fresh, checked });
    expect(found[0]?.before).toBe("Condition 1");
    expect(found[0]?.after).toBe("Changed");
  });

  it("falls back to the items' own marks without that copy", () => {
    const { found } = changesSinceCheck({ shown: null, fresh, checked });
    expect(found[0]?.before).toBeNull();
    expect(found[0]?.text).toContain("is new or changed");
  });

  it("does not compare with a copy of another version", () => {
    const other = { ...shown, version: 5 };
    const { found } = changesSinceCheck({ shown: other, fresh, checked });
    expect(found[0]?.before).toBeNull();
  });
});

describe("dateWhen", () => {
  const timed = (timeZone: string) => ({
    at: "2027-04-01T12:00:00.000Z",
    timeKnown: true,
    timeZone,
  });
  const now = "2026-12-17T09:00:00.000Z";

  it("gives the funder's time and ours when the zones differ", () => {
    expect(dateWhen(timed("Europe/Ljubljana"), now, "Europe/Lisbon")).toBe(
      "1 Apr 2027, 14:00 (Europe/Ljubljana) · 1 Apr 2027, 13:00 (Europe/Lisbon)",
    );
  });

  it("gives the time once when we are in the funder's zone", () => {
    expect(dateWhen(timed("Europe/Ljubljana"), now, "Europe/Ljubljana")).toBe(
      "1 Apr 2027, 14:00 (Europe/Ljubljana)",
    );
  });

  it("gives a day without a time in the funder's zone", () => {
    expect(
      dateWhen(
        { at: "2027-04-01T00:00:00.000Z", timeKnown: false, timeZone: "UTC" },
        now,
        "Europe/Lisbon",
      ),
    ).toBe(`1 Apr 2027 (UTC) · ${strings.common.timeNotGiven}`);
  });
});
