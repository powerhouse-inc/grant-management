import { describe, expect, it } from "vitest";
import {
  OPEN_STAGES,
  STAGE_ORDER,
  applicationForCall,
  countOpen,
  groupByStage,
  nextDate,
  nextNeed,
  type ListStage,
  type ListedApplication,
} from "../applications.js";

const application = (
  id: string,
  stage: ListStage,
  more: Partial<ListedApplication> = {},
): ListedApplication => ({ id, stage, ...more });

const row = (state: string, mandatory = true) => ({ state, mandatory });
const confirmedBrief = { brief: { confirmedBy: "0x1111" } };

describe("nextNeed", () => {
  it("asks to check the reading before the decision", () => {
    expect(nextNeed(application("a", "CONSIDERING")).code).toBe(
      "CHECK_READING",
    );
    expect(
      nextNeed(
        application("a", "CONSIDERING", {
          readingCheck: { callVersion: 1 },
          callVersion: 2,
        }),
      ).code,
    ).toBe("CHECK_READING");
    expect(
      nextNeed(
        application("a", "CONSIDERING", {
          readingCheck: { callVersion: 2 },
          callVersion: 2,
        }),
      ).code,
    ).toBe("DECIDE");
  });

  it("asks why a missed deadline was missed, once", () => {
    expect(nextNeed(application("a", "MISSED")).code).toBe("EXPLAIN_MISSED");
    expect(
      nextNeed(application("a", "MISSED", { missedWhy: "No capacity." })).code,
    ).toBe("NOTHING");
  });

  it("walks a preparing application through its steps in order", () => {
    const preparing = (more: Partial<ListedApplication>) =>
      nextNeed(application("a", "PREPARING", more));

    expect(preparing({}).code).toBe("CONFIRM_BRIEF");
    expect(preparing({ brief: { confirmedBy: null } }).code).toBe(
      "CONFIRM_BRIEF",
    );
    expect(
      preparing({
        ...confirmedBrief,
        rows: [row("ASKED"), row("ASKED", false), row("OPEN")],
      }),
    ).toEqual({ code: "ANSWER_QUESTIONS", count: 2 });
    expect(
      preparing({
        ...confirmedBrief,
        rows: [
          row("OPEN"),
          row("DRAFTED"),
          row("CONFIRMED"),
          row("NOT_NEEDED"),
          row("OPEN", false),
        ],
      }),
    ).toEqual({ code: "CONFIRM_ROWS", count: 2 });
    expect(
      preparing({
        ...confirmedBrief,
        rows: [row("CONFIRMED")],
        findings: [
          { blocks: true, state: "OPEN" },
          { blocks: true, state: "DISMISSED" },
          { blocks: false, state: "OPEN" },
        ],
      }),
    ).toEqual({ code: "FIX_FINDINGS", count: 1 });
    expect(
      preparing({
        ...confirmedBrief,
        rows: [row("CONFIRMED")],
        packages: [
          { purpose: "REVIEW", outdated: false },
          { purpose: "SUBMIT", outdated: true },
        ],
      }).code,
    ).toBe("BUILD_PACKAGE");
    expect(
      preparing({
        ...confirmedBrief,
        rows: [row("CONFIRMED")],
        packages: [{ purpose: "SUBMIT", outdated: false }],
      }).code,
    ).toBe("SUBMIT");
  });

  it("counts the funder's open requests", () => {
    expect(
      nextNeed(
        application("a", "ANSWERING", {
          requests: [
            { dueAt: "2026-12-20T12:00:00.000Z" },
            { dueAt: "2026-12-22T12:00:00.000Z", answeredAt: null },
            {
              dueAt: "2026-12-01T12:00:00.000Z",
              answeredAt: "2026-11-30T12:00:00.000Z",
            },
          ],
        }),
      ),
    ).toEqual({ code: "ANSWER_REQUEST", count: 2 });
  });

  it("waits for the funder until a result is proposed", () => {
    expect(nextNeed(application("a", "SUBMITTED")).code).toBe(
      "WAIT_FOR_FUNDER",
    );
    expect(
      nextNeed(
        application("a", "SUBMITTED", { proposedResult: { rejected: false } }),
      ).code,
    ).toBe("CHECK_RESULT");
    expect(
      nextNeed(
        application("a", "SUBMITTED", { proposedResult: { rejected: true } }),
      ).code,
    ).toBe("WAIT_FOR_FUNDER");
    expect(
      nextNeed(
        application("a", "SUBMITTED", {
          proposedResult: { rejected: false },
          result: { funded: true },
        }),
      ).code,
    ).toBe("WAIT_FOR_FUNDER");
  });

  it.each(["NO_GO", "DECIDED", "WITHDRAWN"] as const)(
    "needs nothing once %s",
    (stage) => {
      expect(nextNeed(application("a", stage))).toEqual({
        code: "NOTHING",
        count: null,
      });
    },
  );

  it("asks for the keep-files date after a win, as the Application screen does", () => {
    const won = { result: { funded: true } };
    expect(nextNeed(application("a", "DECIDED", won)).code).toBe(
      "SET_KEEP_FILES",
    );
    expect(
      nextNeed(
        application("a", "DECIDED", {
          ...won,
          keepFilesUntil: "2031-12-31T00:00:00.000Z",
        }),
      ).code,
    ).toBe("NOTHING");
    expect(
      nextNeed(application("a", "DECIDED", { result: { funded: false } })).code,
    ).toBe("NOTHING");
  });
});

describe("nextDate", () => {
  const cutOff = {
    at: "2027-01-15T16:00:00.000Z",
    timeKnown: true,
    timeZone: "Europe/Brussels",
  };

  it("is the earliest open request while answering", () => {
    expect(
      nextDate(
        application("a", "ANSWERING", {
          cutOff,
          requests: [
            { dueAt: "2026-12-22T12:00:00.000Z" },
            { dueAt: "2026-12-20T12:00:00.000Z" },
            {
              dueAt: "2026-12-01T12:00:00.000Z",
              answeredAt: "2026-11-30T12:00:00.000Z",
            },
          ],
        }),
      ),
    ).toBe("2026-12-20T12:00:00.000Z");
    expect(nextDate(application("a", "ANSWERING"))).toBeNull();
  });

  it("is the decision's date while considering, else the call's", () => {
    expect(
      nextDate(
        application("a", "CONSIDERING", {
          cutOff,
          decideBy: "2026-12-30T00:00:00.000Z",
        }),
      ),
    ).toBe("2026-12-30T00:00:00.000Z");
    expect(nextDate(application("a", "CONSIDERING", { cutOff }))).toBe(
      cutOff.at,
    );
  });

  it("is the call's deadline while preparing, and nothing after", () => {
    expect(nextDate(application("a", "PREPARING", { cutOff }))).toBe(cutOff.at);
    expect(nextDate(application("a", "PREPARING"))).toBeNull();
    expect(nextDate(application("a", "SUBMITTED", { cutOff }))).toBeNull();
  });
});

describe("groupByStage", () => {
  it("puts the stages that need work first and leaves out empty ones", () => {
    const groups = groupByStage([
      application("a", "WITHDRAWN"),
      application("b", "CONSIDERING"),
      application("c", "ANSWERING"),
      application("d", "DECIDED"),
      application("e", "PREPARING"),
    ]);
    expect(groups.map((group) => group.stage)).toEqual([
      "ANSWERING",
      "PREPARING",
      "CONSIDERING",
      "DECIDED",
      "WITHDRAWN",
    ]);
  });

  it("knows every stage", () => {
    const all: ListStage[] = [
      "CONSIDERING",
      "NO_GO",
      "MISSED",
      "PREPARING",
      "SUBMITTED",
      "ANSWERING",
      "DECIDED",
      "WITHDRAWN",
    ];
    expect([...STAGE_ORDER].sort()).toEqual([...all].sort());
    const groups = groupByStage(all.map((stage) => application(stage, stage)));
    expect(groups.map((group) => group.stage)).toEqual(STAGE_ORDER);
  });

  it("orders a stage by its nearest date, with the undated last", () => {
    const cutOff = (at: string) => ({
      cutOff: { at, timeKnown: true, timeZone: "Europe/Brussels" },
    });
    const [preparing] = groupByStage([
      application("no-date", "PREPARING"),
      application("later", "PREPARING", cutOff("2027-02-01T16:00:00.000Z")),
      application("sooner", "PREPARING", cutOff("2027-01-15T16:00:00.000Z")),
      application("b-same", "PREPARING", cutOff("2027-01-20T16:00:00.000Z")),
      application("a-same", "PREPARING", cutOff("2027-01-20T16:00:00.000Z")),
    ]);
    expect(preparing.applications.map((each) => each.id)).toEqual([
      "sooner",
      "a-same",
      "b-same",
      "later",
      "no-date",
    ]);
  });

  it("leaves the list it was given as it was", () => {
    const given = [
      application("b", "PREPARING"),
      application("a", "PREPARING"),
    ];
    groupByStage(given);
    expect(given.map((each) => each.id)).toEqual(["b", "a"]);
    expect(groupByStage([])).toEqual([]);
  });
});

describe("countOpen", () => {
  it("counts the applications still worked on", () => {
    expect(
      countOpen([
        application("a", "CONSIDERING"),
        application("b", "PREPARING"),
        application("c", "SUBMITTED"),
        application("d", "ANSWERING"),
        application("e", "DECIDED"),
        application("f", "NO_GO"),
        application("g", "MISSED"),
        application("h", "WITHDRAWN"),
      ]),
    ).toBe(OPEN_STAGES.length);
  });
});

describe("applicationForCall", () => {
  const ofCall = (
    id: string,
    stage: ListStage,
    companyId: string,
    callId = "call-1",
  ) => application(id, stage, { callId, companyId });

  it("takes the application of the company in view", () => {
    const list = [
      ofCall("a", "PREPARING", "company-2"),
      ofCall("b", "NO_GO", "company-1"),
    ];
    expect(applicationForCall(list, "call-1", "company-1")?.id).toBe("b");
  });

  it("takes an open one when the company in view has none", () => {
    const list = [
      ofCall("a", "NO_GO", "company-2"),
      ofCall("b", "PREPARING", "company-3"),
    ];
    expect(applicationForCall(list, "call-1", "company-1")?.id).toBe("b");
    expect(applicationForCall(list, "call-1", null)?.id).toBe("b");
  });

  it("takes any when none is open", () => {
    const list = [ofCall("a", "NO_GO", "company-2")];
    expect(applicationForCall(list, "call-1", "company-1")?.id).toBe("a");
  });

  it("has none for a call nobody applies to", () => {
    const list = [ofCall("a", "PREPARING", "company-1", "call-2")];
    expect(applicationForCall(list, "call-1", "company-1")).toBeNull();
    expect(applicationForCall([], "call-1", null)).toBeNull();
  });
});
