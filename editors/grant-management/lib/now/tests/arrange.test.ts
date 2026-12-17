import { describe, expect, it } from "vitest";
import { SECTION_ORDER, arrangeNow } from "../arrange.js";
import { ALL_KINDS, item } from "./item.js";

describe("arrangeNow", () => {
  it("puts the list's first thing first", () => {
    const request = item("FUNDER_REQUEST", { applicationId: "app-1" });
    const layout = arrangeNow([
      request,
      item("QUESTION", { applicationId: "app-2" }),
    ]);
    expect(layout.first).toBe(request);
    expect(layout.sections.map((section) => section.kind)).toEqual([
      "QUESTION",
    ]);
  });

  it("keeps every other overdue decision at the top, out of the sections", () => {
    const layout = arrangeNow([
      item("FUNDER_REQUEST", { applicationId: "app-1" }),
      item("DECISION_OVERDUE", { applicationId: "app-2" }),
      item("DEADLINE", { applicationId: "app-3" }),
      item("DECISION_OVERDUE", { applicationId: "app-4" }),
    ]);
    expect(layout.overdue.map((each) => each.applicationId)).toEqual([
      "app-2",
      "app-4",
    ]);
    expect(layout.sections.map((section) => section.kind)).toEqual([
      "DEADLINE",
    ]);
  });

  it("never gives the first place to the app's own health", () => {
    const failed = item("SOURCE_FAILED", { documentId: "source-1" });
    const watch = item("WATCH_NOT_RUN");
    const limit = item("AI_LIMIT_REACHED");
    const question = item("QUESTION", { applicationId: "app-1" });
    const layout = arrangeNow([failed, watch, limit, question]);
    expect(layout.first).toBe(question);
    expect(layout.failedSources).toEqual([failed]);
    expect(layout.watchNotRun).toBe(watch);
    expect(layout.aiLimit).toBe(limit);
    expect(layout.sections).toEqual([]);
  });

  it("has no first thing when only the app's health is listed", () => {
    const layout = arrangeNow([
      item("SOURCE_FAILED", { documentId: "source-1" }),
    ]);
    expect(layout.first).toBeNull();
    expect(layout.failedSources).toHaveLength(1);
  });

  it("is empty for an empty list", () => {
    expect(arrangeNow([])).toEqual({
      first: null,
      overdue: [],
      sections: [],
      failedSources: [],
      watchNotRun: null,
      aiLimit: null,
      count: 0,
    });
  });

  it("orders the sections the same way whatever the list's order", () => {
    const items = [...SECTION_ORDER]
      .reverse()
      .map((kind, index) => item(kind, { applicationId: `app-${index}` }));
    const layout = arrangeNow([
      item("FUNDER_REQUEST", { applicationId: "first" }),
      ...items,
    ]);
    expect(layout.sections.map((section) => section.kind)).toEqual(
      SECTION_ORDER,
    );
  });

  it("shows every item exactly once", () => {
    const items = ALL_KINDS.flatMap((kind, index) => [
      item(kind, { documentId: `a-${index}` }),
      item(kind, { documentId: `b-${index}` }),
    ]);
    const layout = arrangeNow(items);
    const shown = [
      ...(layout.first ? [layout.first] : []),
      ...layout.overdue,
      ...layout.sections.flatMap((section) => section.items),
      ...layout.failedSources,
    ];
    // Watch and the AI limit are single notices: the list holds one of each at most.
    const single = items.filter(
      (each) =>
        each.kind === "WATCH_NOT_RUN" || each.kind === "AI_LIMIT_REACHED",
    );
    expect(new Set(shown).size).toBe(shown.length);
    expect(shown.length).toBe(items.length - single.length);
    expect(layout.count).toBe(items.length);
  });
});
