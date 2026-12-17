import { describe, expect, it } from "vitest";
import {
  daysText,
  describeNow,
  watchText,
  whoText,
  type NowWordsContext,
} from "../wording.js";
import { ALL_KINDS, item } from "./item.js";

const DECIDER = "0x1111111111111111111111111111111111111111";

const context: NowWordsContext = {
  personName: (address) => (address === DECIDER ? "Mira Kovač" : null),
  companyName: (id) => (id === "company-1" ? "Lumen Tools d.o.o." : null),
};

describe("daysText", () => {
  it("counts days left, today and days overdue", () => {
    expect(daysText(3)).toBe("3 days left");
    expect(daysText(1)).toBe("1 day left");
    expect(daysText(0)).toBe("Due today");
    expect(daysText(-1)).toBe("1 day overdue");
    expect(daysText(-4)).toBe("4 days overdue");
    expect(daysText(null)).toBe("");
  });
});

describe("whoText", () => {
  it("names a person of the people list", () => {
    expect(whoText(DECIDER, context)).toBe("Mira Kovač");
  });

  it("shortens an address nobody on the list has", () => {
    expect(whoText("0x2222222222222222222222222222222222222222", context)).toBe(
      "0x2222…2222",
    );
  });

  it("says someone when the address is unknown", () => {
    expect(whoText(null, context)).toBe("Someone");
  });
});

describe("describeNow", () => {
  it("says for every kind what it is and what its button does", () => {
    for (const kind of ALL_KINDS) {
      const words = describeNow(item(kind), context);
      expect(words.label, kind).not.toBe("");
      expect(words.title, kind).not.toBe("");
      expect(words.action, kind).not.toBe("");
    }
  });

  it("marks only a suggestion and a drafting question as a model's own words", () => {
    for (const kind of ALL_KINDS) {
      expect(describeNow(item(kind), context).byModel, kind).toBe(
        kind === "SUGGESTION" || kind === "QUESTION",
      );
    }
  });

  it("keeps why a call was suggested once its decision is overdue", () => {
    expect(
      describeNow(item("DECISION_OVERDUE", { text: "Fits the work." }), context)
        .text,
    ).toBe(
      "A decider must record Go or No-go and give a reason. Suggested because: Fits the work.",
    );
    expect(
      describeNow(item("DECISION_OVERDUE", { text: null }), context).text,
    ).toBe("A decider must record Go or No-go and give a reason.");
  });

  it("uses the item's title when it has one", () => {
    expect(
      describeNow(item("SUGGESTION", { title: "Green Pilots 2027" }), context)
        .title,
    ).toBe("Green Pilots 2027");
  });

  it("never invents a title for a personal file", () => {
    expect(
      describeNow(
        item("EVIDENCE_EXPIRING", {
          documentType: "grant-management/evidence",
        }),
        context,
      ).title,
    ).toBe("A personal file");
  });

  it("names the company an undo was made on", () => {
    expect(
      describeNow(
        item("UNDO", {
          documentType: "grant-management/company",
          companyId: "company-1",
        }),
        context,
      ).title,
    ).toBe("Lumen Tools d.o.o.");
  });

  it("explains who can resolve an overdue decision without repeating its date", () => {
    const words = describeNow(
      item("DECISION_OVERDUE", { dueAt: "2026-11-01T00:00:00.000Z" }),
      context,
    );
    expect(words.label).toBe("Overdue decision");
    expect(words.text).toBe(
      "A decider must record Go or No-go and give a reason.",
    );
    expect(words.action).toBe("Open call to decide");
  });

  it("tells a decision that is due from a call that closes", () => {
    expect(
      describeNow(
        item("DEADLINE", {
          what: "DECIDE_BY",
          dueAt: "2026-11-01T00:00:00.000Z",
        }),
        context,
      ),
    ).toMatchObject({
      label: "Decision due soon",
      text: "The go or no-go is due on 1 Nov 2026.",
    });
    expect(
      describeNow(item("DEADLINE", { what: "CUT_OFF" }), context),
    ).toMatchObject({
      label: "Deadline close",
      action: "Open application",
    });
  });

  it("tells expired evidence from evidence that expires soon", () => {
    const due = { dueAt: "2026-12-20T00:00:00.000Z" };
    expect(
      describeNow(
        item("EVIDENCE_EXPIRING", { ...due, what: "EXPIRED" }),
        context,
      ).text,
    ).toBe(
      "This file expired on 20 Dec 2026, and an open application uses it.",
    );
    expect(
      describeNow(
        item("EVIDENCE_EXPIRING", { ...due, what: "EXPIRING" }),
        context,
      ).text,
    ).toBe("This file expires on 20 Dec 2026.");
  });

  it("says how many more questions wait behind the first", () => {
    const question = (count: number | null) =>
      describeNow(
        item("QUESTION", { text: "How many people work on it?", count }),
        context,
      ).text;
    expect(question(null)).toBe("How many people work on it?");
    expect(question(1)).toBe("How many people work on it?");
    expect(question(2)).toBe(
      "How many people work on it? And 1 more question.",
    );
    expect(question(4)).toBe(
      "How many people work on it? And 3 more questions.",
    );
  });

  it("names the company a proposed result is about", () => {
    expect(
      describeNow(
        item("PROPOSED_RESULT", {
          text: "Lumen Tools d.o.o.",
          at: "2026-12-10T09:00:00.000Z",
        }),
        context,
      ).text,
    ).toBe(
      "A job found a winners list that names Lumen Tools d.o.o., on 10 Dec 2026. Check it before you record the result.",
    );
  });

  it("says when a failed source last worked", () => {
    expect(describeNow(item("SOURCE_FAILED", { at: null }), context).text).toBe(
      "It has never worked.",
    );
    expect(
      describeNow(
        item("SOURCE_FAILED", { at: "2026-12-10T09:00:00.000Z" }),
        context,
      ).text,
    ).toBe("Last worked 10 Dec 2026, 10:00.");
  });

  it("says which request didn't finish and when it was asked", () => {
    expect(
      describeNow(
        item("REQUEST_NOT_FINISHED", {
          what: "DRAFT",
          at: "2026-12-10T09:00:00.000Z",
        }),
        context,
      ).text,
    ).toBe("Drafting didn't finish. Try again. Asked 10 Dec 2026, 10:00.");
    expect(
      describeNow(item("REQUEST_NOT_FINISHED", { what: "NEW_KIND" }), context)
        .text,
    ).toBe("A request didn't finish. Try again.");
    expect(
      describeNow(
        item("REQUEST_NOT_FINISHED", { what: "constructor" }),
        context,
      ).text,
    ).toBe("A request didn't finish. Try again.");
  });

  it("says who undid a change, and offers only to review it", () => {
    const undone = describeNow(
      item("UNDO", {
        what: "UNDO",
        by: DECIDER,
        at: "2026-12-10T09:00:00.000Z",
      }),
      context,
    );
    expect(undone.text).toBe(
      "Mira Kovač undid a change here on 10 Dec 2026, 10:00, outside Grant Management. Check the current value.",
    );
    expect(undone.action).toBe("Open to review");
    expect(
      describeNow(
        item("UNDO", {
          what: "REDO",
          by: null,
          at: "2026-12-10T09:00:00.000Z",
        }),
        context,
      ).text,
    ).toBe(
      "Someone brought back an undone change here on 10 Dec 2026, 10:00, outside Grant Management. Check the current value.",
    );
  });
});

describe("watchText", () => {
  it("says since when Watch has not run", () => {
    expect(
      watchText(item("WATCH_NOT_RUN", { at: "2026-12-10T09:00:00.000Z" })),
    ).toBe(
      "Watch has not checked a source since 10 Dec 2026, 10:00. It should run every day, so new calls may be missing.",
    );
    expect(watchText(item("WATCH_NOT_RUN"))).toBe(
      "Watch has never checked a source. It should run every day, so new calls may be missing.",
    );
  });
});
