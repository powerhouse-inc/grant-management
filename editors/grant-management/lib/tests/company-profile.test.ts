import { describe, expect, it } from "vitest";
import { draftOf, linesOf, ownLine } from "../company-profile.js";
import type { ProfileLine } from "../company-profile.js";

const line = (
  id: string,
  text: string,
  kind: ProfileLine["kind"] = "BUILDS",
): ProfileLine => ({ id, kind, text, sources: [] });

describe("draftOf", () => {
  it("puts what changes before what stays, and starts a line that is gone unticked", () => {
    const drafts = draftOf(
      [
        line("a", "Makes ovens."),
        line("b", "Makes tables."),
        line("c", "Makes lamps."),
      ],
      [
        line("a", "Makes ovens."),
        line("b", "Makes desks."),
        line("d", "Makes chairs."),
      ],
    );
    expect(
      drafts.map(({ line: each, change, keep, before }) => [
        each.id,
        change,
        keep,
        before,
      ]),
    ).toEqual([
      ["b", "CHANGED", true, "Makes tables."],
      ["d", "NEW", true, null],
      ["c", "GONE", false, null],
      ["a", "SAME", true, null],
    ]);
  });

  it("changes nothing when a person opens the profile to correct it", () => {
    const lines = [line("a", "Makes ovens.")];
    expect(draftOf(lines, lines).map((each) => each.change)).toEqual(["SAME"]);
  });
});

describe("linesOf", () => {
  it("keeps the ticked lines in a person's words, by kind, and drops empty ones", () => {
    const drafts = draftOf(
      [],
      [
        line("p", "Plans a shop.", "PLANS"),
        line("a", "Makes ovens."),
        line("b", "Makes tables."),
      ],
    );
    drafts[1].text = "  Makes bread ovens. ";
    drafts[2].keep = false;
    const own = ownLine("mine", "DONE", "2026-12-22T09:00:00.000Z");
    expect(
      linesOf([...drafts, own]).map((each) => [each.id, each.text]),
    ).toEqual([
      ["a", "Makes bread ovens."],
      ["p", "Plans a shop."],
    ]);
    expect(linesOf([{ ...own, text: "Sold ten ovens." }])).toMatchObject([
      { kind: "DONE", text: "Sold ten ovens.", sources: [{ kind: "PERSON" }] },
    ]);
  });
});
