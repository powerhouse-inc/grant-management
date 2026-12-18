import { describe, expect, it } from "vitest";
import { SECTION_ORDER, arrangeNow, workGroups } from "../arrange.js";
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
      blocking: [],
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
      ...layout.blocking,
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

it("puts missing workflows before a refused model, and never makes either the first thing", () => {
  const refused = item("AI_NOT_WORKING", { documentId: "settings" });
  const missing = item("JOBS_NOT_SET_UP", { documentId: null });
  const question = item("QUESTION", { applicationId: "app" });
  const layout = arrangeNow([refused, question, missing]);
  expect(layout.blocking).toEqual([missing, refused]);
  expect(layout.first).toBe(question);
  expect(layout.sections).toEqual([]);
});

it("groups overdue decisions first and routes sections to decisions, follow-up and retries", () => {
  const first = item("SUGGESTION", { applicationId: "first" });
  const overdueA = item("DECISION_OVERDUE", { applicationId: "overdue-a" });
  const overdueB = item("DECISION_OVERDUE", { applicationId: "overdue-b" });
  const decideBy = item("DEADLINE", {
    applicationId: "decide-by",
    what: "DECIDE_BY",
  });
  const proposed = item("PROPOSED_RESULT", { applicationId: "proposed" });
  const suggestion = item("SUGGESTION", { applicationId: "suggestion" });
  const question = item("QUESTION", { applicationId: "question" });
  const deadline = item("DEADLINE", { applicationId: "other-deadline" });
  const review = item("REVIEW_STOPPED", { applicationId: "review" });
  const unfinished = item("REQUEST_NOT_FINISHED", {
    applicationId: "unfinished",
  });
  const funder = item("FUNDER_REQUEST", { applicationId: "funder" });
  const watch = item("WATCH_NOT_RUN");
  const limit = item("AI_LIMIT_REACHED");
  const failed = item("SOURCE_FAILED", { documentId: "failed" });
  const groups = workGroups(
    arrangeNow([
      first,
      suggestion,
      decideBy,
      proposed,
      review,
      question,
      overdueA,
      unfinished,
      deadline,
      overdueB,
      funder,
      watch,
      limit,
      failed,
    ]),
  );
  const all = [...groups.decisions, ...groups.followUp, ...groups.retries];
  expect(groups.decisions.slice(0, 2)).toEqual([overdueA, overdueB]);
  expect(new Set(groups.decisions)).toEqual(
    new Set([overdueA, overdueB, decideBy, proposed, suggestion]),
  );
  expect(new Set(groups.followUp)).toEqual(
    new Set([deadline, question, funder]),
  );
  expect(new Set(groups.retries)).toEqual(new Set([review, unfinished]));
  expect(all).not.toContain(first);
  expect(all).not.toContain(watch);
  expect(all).not.toContain(limit);
  expect(all).not.toContain(failed);
});

it("places every remaining work item in exactly one group without loss", () => {
  const items = ALL_KINDS.flatMap((kind, index) => [
    item(kind, { documentId: `a-${index}` }),
    item(kind, { documentId: `b-${index}` }),
  ]);
  const layout = arrangeNow(items);
  const groups = workGroups(layout);
  const grouped = [...groups.decisions, ...groups.followUp, ...groups.retries];
  const expected = [
    ...layout.overdue,
    ...layout.sections.flatMap((section) => section.items),
  ];
  expect(grouped).toHaveLength(expected.length);
  expect(new Set(grouped)).toEqual(new Set(expected));
  expect(new Set(grouped).size).toBe(grouped.length);
});
