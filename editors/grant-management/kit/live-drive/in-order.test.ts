import { describe, expect, it } from "vitest";
import { inOrder } from "./in-order.js";

const at = (ms: number) => new Date(ms).toISOString();
const NOW = Date.parse("2026-12-17T10:00:00.000Z");

describe("inOrder", () => {
  it("gives actions built in the same millisecond strictly rising times, in the given order", () => {
    const actions = [
      { id: "z", type: "ADD_PACKAGE", timestampUtcMs: at(NOW) },
      { id: "a", type: "RECORD_CHECKS", timestampUtcMs: at(NOW) },
    ];
    const ordered = inOrder(actions, NOW);
    expect(ordered.map((a) => a.type)).toEqual([
      "ADD_PACKAGE",
      "RECORD_CHECKS",
    ]);
    expect(ordered.map((a) => a.timestampUtcMs)).toEqual([
      at(NOW),
      at(NOW + 1),
    ]);
  });

  it("keeps the order given even when a later action was built earlier", () => {
    const ordered = inOrder(
      [
        { id: "1", timestampUtcMs: at(NOW + 5) },
        { id: "2", timestampUtcMs: at(NOW) },
        { id: "3", timestampUtcMs: at(NOW + 2) },
      ],
      NOW,
    );
    expect(ordered.map((a) => a.id)).toEqual(["1", "2", "3"]);
    expect(ordered.map((a) => Date.parse(a.timestampUtcMs))).toEqual([
      NOW + 5,
      NOW + 6,
      NOW + 7,
    ]);
  });

  it("never moves an action earlier than now", () => {
    const ordered = inOrder(
      [
        { id: "1", timestampUtcMs: at(NOW - 1000) },
        { id: "2", timestampUtcMs: "not a time" },
      ],
      NOW,
    );
    expect(ordered.map((a) => a.timestampUtcMs)).toEqual([
      at(NOW),
      at(NOW + 1),
    ]);
  });

  it("leaves a single action and an empty list alone, and never changes its input", () => {
    const one = [{ id: "1", timestampUtcMs: at(NOW - 7) }];
    expect(inOrder(one, NOW)).toEqual(one);
    expect(inOrder([], NOW)).toEqual([]);
    const two = [
      { id: "1", timestampUtcMs: at(NOW) },
      { id: "2", timestampUtcMs: at(NOW) },
    ];
    inOrder(two, NOW);
    expect(two[1].timestampUtcMs).toBe(at(NOW));
  });

  it("keeps every other field of an action", () => {
    const [first] = inOrder(
      [
        {
          id: "1",
          type: "SET_FILE",
          input: { x: 1 },
          scope: "global",
          timestampUtcMs: at(NOW),
        },
        {
          id: "2",
          type: "SET_DETAILS",
          input: {},
          scope: "global",
          timestampUtcMs: at(NOW),
        },
      ],
      NOW,
    );
    expect(first).toMatchObject({
      id: "1",
      type: "SET_FILE",
      input: { x: 1 },
      scope: "global",
    });
  });
});
