import { describe, expect, it } from "vitest";
import { arrangeNow, workGroups } from "../arrange.js";
import { leadsTo, type LeadsContext } from "../leads-to.js";
import {
  daysText,
  describeNow,
  readingFailedText,
  watchText,
  whoText,
  type NowWordsContext,
} from "../wording.js";
import { ALL_KINDS, item } from "./item.js";

const leadsContext: LeadsContext = {
  application: () => undefined,
  companyOfEvidence: () => null,
};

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

  it("marks only a drafting question as a model's own words; a suggestion's reason is code's", () => {
    for (const kind of ALL_KINDS) {
      expect(describeNow(item(kind), context).byModel, kind).toBe(
        kind === "QUESTION",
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
  it("says since when and why AI jobs stopped, and who can fix it", () => {
    const refused = describeNow(
      item("AI_NOT_WORKING", {
        what: "KEY_REFUSED",
        at: "2026-12-18T10:28:55.000Z",
      }),
      context,
    );
    expect(refused.label).toBe("AI jobs can't run");
    expect(refused.text).toContain("Since 18 Dec 2026, 11:28");
    expect(refused.text).toContain("refuses the key");
    expect(refused.text).toContain("OpenRouter API key");
    expect(
      describeNow(item("AI_NOT_WORKING", { what: "NO_CREDIT" }), context).text,
    ).toContain("no credit left");
    expect(
      describeNow(item("AI_NOT_WORKING", { what: "MODEL_NOT_FOUND" }), context)
        .text,
    ).toContain("doesn't know the model");
    // A reason this screen doesn't know yet reads as a refused key.
    expect(
      describeNow(item("AI_NOT_WORKING", { what: "SOMETHING_NEW" }), context)
        .text,
    ).toContain("refuses the key");
  });

  it("names the workflows the server lacks, one or several", () => {
    expect(
      describeNow(
        item("JOBS_NOT_SET_UP", {
          count: 1,
          text: "Grants: read call, when asked",
        }),
        context,
      ).text,
    ).toBe(
      "1 grant workflow isn't set up or is switched off on this server, so nothing starts it: Grants: read call, when asked. An admin creates it with the seed or switches it on in Workflow Studio.",
    );
    expect(
      describeNow(
        item("JOBS_NOT_SET_UP", {
          count: 2,
          text: "Grants: draft\nGrants: review",
        }),
        context,
      ).text,
    ).toContain(
      "2 grant workflows aren't set up or are switched off on this server, so nothing starts them: Grants: draft, Grants: review.",
    );
  });

  it("says which workflows run an older version and how an admin moves them on", () => {
    const one = describeNow(
      item("JOBS_OUT_OF_DATE", {
        count: 1,
        what: "0.0.2",
        text: "0.0.1\nGrants: read call, when asked",
      }),
      context,
    );
    expect(one.label).toBe("Grant jobs run an older version");
    expect(one.text).toBe(
      "1 grant workflow runs version 0.0.1 of the jobs, not this server's 0.0.2, so fixes in 0.0.2 don't reach it: Grants: read call, when asked. An admin publishes it again: restart the server with the workflow publisher set, or run the seed.",
    );
    expect(
      describeNow(
        item("JOBS_OUT_OF_DATE", {
          count: 2,
          what: "0.0.2",
          text: "0.0.1\nGrants: draft\nGrants: review",
        }),
        context,
      ).text,
    ).toBe(
      "2 grant workflows run version 0.0.1 of the jobs, not this server's 0.0.2, so fixes in 0.0.2 don't reach them. An admin publishes them again: restart the server with the workflow publisher set, or run the seed.",
    );
  });
});

describe("a call's reading that failed", () => {
  it("says why in plain words and opens the call", () => {
    const failed = item("READING_FAILED", {
      what: "BAD_ANSWER",
      callId: "call-1",
      documentId: "call-1",
      title: "Zeleni Pristan 2027",
    });
    const words = describeNow(failed, context);
    expect(words).toMatchObject({
      label: "Reading failed",
      title: "Zeleni Pristan 2027",
      action: "Open call",
      byModel: false,
    });
    expect(words.text).toContain("cut short");
    expect(words.text).not.toContain("BAD_ANSWER");
    expect(leadsTo(failed, leadsContext)).toEqual({
      screen: "call",
      callId: "call-1",
      applicationId: null,
    });
  });

  it("still says what to do for a reason it doesn't know", () => {
    for (const what of [null, "SOMETHING_NEW"]) {
      expect(describeNow(item("READING_FAILED", { what }), context).text).toBe(
        readingFailedText(null),
      );
    }
    expect(readingFailedText("NO_ITEMS")).toContain("by hand");
  });

  it("counts among the requests to try again, and can be the one thing first", () => {
    const failed = item("READING_FAILED", { callId: "call-1" });
    const layout = arrangeNow([failed]);
    expect(layout.first).toBe(failed);
    const later = arrangeNow([
      item("QUESTION", { applicationId: "a" }),
      failed,
    ]);
    expect(workGroups(later).retries).toEqual([failed]);
  });
});
