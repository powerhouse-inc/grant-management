import { GrantCall } from "document-models/grant-call";
import { describe, expect, it } from "vitest";
import { goneItems, marksGone, restoreItem, splitByGone } from "../gone.js";
import { judgedConditions, tally } from "../judgements.js";
import { aCall, condition, criterion, GUIDE, requirement } from "./fixtures.js";

describe("items the call no longer has", () => {
  const call = aCall({
    conditions: [condition("1"), condition("2", { gone: true, changedIn: 3 })],
    requirements: [requirement("1", { gone: true, changedIn: 4 })],
    criteria: [criterion("1")],
  });

  it("stay listed apart from the items the call still has", () => {
    expect(splitByGone(call.conditions)).toEqual({
      current: [call.conditions[0]],
      gone: [call.conditions[1]],
    });
    expect(goneItems(call)).toEqual([
      {
        id: "condition-2",
        kind: "CONDITION",
        number: "2",
        text: "Condition 2",
        changedIn: 3,
      },
      {
        id: "requirement-1",
        kind: "REQUIREMENT",
        number: "1",
        text: "Required item 1",
        changedIn: 4,
      },
    ]);
  });

  it("are still left out of the judgements and the counts", () => {
    const items = judgedConditions({
      callId: "call-1",
      conditions: call.conditions,
      judgements: [],
      role: "ALONE",
    });
    expect(items.map((item) => item.condition.id)).toEqual(["condition-1"]);
    expect(tally(items).applies).toBe(1);
  });

  it("asks for a confirmation only when a correction takes an item out", () => {
    expect(marksGone({ gone: false }, { gone: true })).toBe(true);
    expect(marksGone({ gone: true }, { gone: true })).toBe(false);
    expect(marksGone({ gone: false }, { gone: false })).toBe(false);
    expect(marksGone({ gone: false }, null)).toBe(false);
  });

  it("can be put back in the real call", () => {
    const { actions, reducer, utils } = GrantCall;
    let document = utils.createDocument();
    for (const action of [
      actions.addCallFile({
        id: GUIDE,
        name: "Guide",
        url: "https://northwind.example/guide.pdf",
      }),
      actions.addItem({
        condition: {
          id: "c1",
          number: "1",
          text: "Registered in the region",
          appliesTo: "EVERYONE",
          checkedBy: "REGISTER",
          source: { fileId: GUIDE, words: "Registered in the region." },
        },
      }),
      actions.correctItem({ id: "c1", gone: true }),
      actions.correctItem(restoreItem("c1")),
    ]) {
      document = reducer(document, action);
      expect(document.operations.global.at(-1)?.error).toBeFalsy();
    }
    expect(document.state.global.conditions[0]?.gone).toBe(false);
  });
});
