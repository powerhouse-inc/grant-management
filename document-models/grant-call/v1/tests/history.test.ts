import { describe, expect, it } from "vitest";
import { DuplicateId, TooMany } from "../errors.js";
import { MONDAY, TUESDAY, actions, last, run } from "./fixtures.js";

function award(index: number) {
  return {
    id: `award-${index}`,
    company: `Winner ${index}`,
    url: "https://northwind.example/winners/2026",
  };
}

const awards = (count: number) =>
  Array.from({ length: count }, (_, index) => award(index));

describe("Grant Call v1 history", () => {
  it("replaces the past awards", () => {
    const full = {
      ...award(0),
      project: "A linter for lab notebooks",
      amount: 30000,
      year: 2026,
      page: 2,
    };
    const first = run(actions.setPastAwards({ pastAwards: [full, award(1)] }));
    expect(first.state.global.pastAwards).toStrictEqual([
      full,
      { ...award(1), project: null, amount: null, year: null, page: null },
    ]);
    const second = run(first, actions.setPastAwards({ pastAwards: [] }));
    expect(second.state.global.pastAwards).toStrictEqual([]);
  });

  it("keeps at most 50 past awards", () => {
    const fifty = run(actions.setPastAwards({ pastAwards: awards(50) }));
    expect(last(fifty)?.error).toBeUndefined();
    expect(fifty.state.global.pastAwards).toHaveLength(50);

    const tooMany = run(
      fifty,
      actions.setPastAwards({ pastAwards: awards(51) }),
    );
    expect(TooMany.is(last(tooMany))).toBe(true);
    expect(last(tooMany)?.error).toBe(
      "A call keeps at most 50 past awards, and 51 were given.",
    );
    expect(tooMany.state.global.pastAwards).toHaveLength(50);
  });

  it("records each change once", () => {
    const moved = {
      id: "change-1",
      at: MONDAY,
      what: "The cut-off date moved.",
      before: "15 June 2027",
      after: "22 June 2027",
    };
    const document = run(
      actions.recordChange(moved),
      actions.recordChange({
        id: "change-2",
        at: TUESDAY,
        what: "A new annex.",
      }),
    );
    expect(document.state.global.changes).toStrictEqual([
      moved,
      {
        id: "change-2",
        at: TUESDAY,
        what: "A new annex.",
        before: null,
        after: null,
      },
    ]);

    const twice = run(document, actions.recordChange(moved));
    expect(DuplicateId.is(last(twice))).toBe(true);
    expect(last(twice)?.error).toBe(
      "A recorded change already has id change-1.",
    );
    expect(twice.state.global.changes).toHaveLength(2);
  });
});
