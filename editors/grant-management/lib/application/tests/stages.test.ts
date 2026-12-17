import { describe, expect, it } from "vitest";
import {
  actorOf,
  allowed,
  deciderNames,
  isClosed,
  openRequestRowIds,
  rowCanChange,
  stageSteps,
  stepDay,
} from "../stages.js";
import {
  DECIDER,
  PERSON,
  STRANGER,
  aPackage,
  aRequest,
  anApplication,
  row,
} from "./fixtures.js";

describe("actorOf", () => {
  const { people } = anApplication();

  it("knows a signed-out visitor", () => {
    expect(actorOf(people, undefined)).toBe("SIGNED_OUT");
    expect(actorOf(people, "")).toBe("SIGNED_OUT");
  });

  it("tells a decider from a listed person, whatever the case of the address", () => {
    expect(actorOf(people, DECIDER.toUpperCase().replace("0X", "0x"))).toBe(
      "DECIDER",
    );
    expect(actorOf(people, PERSON)).toBe("PERSON");
  });

  it("knows a signed-in person who is not listed", () => {
    expect(actorOf(people, STRANGER)).toBe("NOT_LISTED");
  });

  it("names the people who may decide", () => {
    expect(deciderNames(people)).toEqual(["Mira Example"]);
  });
});

describe("stepDay", () => {
  it("shows a stored day as it is", () => {
    expect(stepDay("2026-10-10T00:00:00.000Z")).toBe("2026-10-10");
    expect(stepDay("2026-10-10T00:00:00.000Z", "America/New_York")).toBe(
      "2026-10-10",
    );
  });

  it("shows a moment as the day where we are", () => {
    // Half past midnight in Ljubljana is still the day before in UTC.
    expect(stepDay("2026-12-17T23:30:00.000Z")).toBe("2026-12-18");
    expect(stepDay("2026-12-17T12:00:00.000Z")).toBe("2026-12-17");
  });

  it("gives nothing for no time, and the written day for one it can't read", () => {
    expect(stepDay(null)).toBe("");
    expect(stepDay("2026-13-45")).toBe("");
  });
});

describe("stageSteps", () => {
  it("doesn't count an old go as preparing once a missed application is considered again", () => {
    const steps = stageSteps(
      anApplication({
        stage: "CONSIDERING",
        decideBy: "2026-10-10T00:00:00.000Z",
        decision: {
          go: true,
          reason: "Before the missed deadline.",
          by: DECIDER,
          at: "2026-09-25T10:00:00.000Z",
        },
      }),
      "2026-09-20T08:00:00.000Z",
    );
    expect(steps[1]).toEqual({
      stage: "PREPARING",
      at: null,
      due: "2026-10-10T00:00:00.000Z",
    });
  });

  it("shows the decide-by day and the deadline as due while considering", () => {
    const steps = stageSteps(
      anApplication({
        stage: "CONSIDERING",
        decideBy: "2026-10-10T00:00:00.000Z",
        cutOff: {
          dateId: "d1",
          at: "2026-11-01T16:00:00.000Z",
          timeKnown: true,
          timeZone: "Europe/Brussels",
        },
      }),
      "2026-09-20T08:00:00.000Z",
    );
    expect(steps).toEqual([
      { stage: "CONSIDERING", at: "2026-09-20T08:00:00.000Z", due: null },
      { stage: "PREPARING", at: null, due: "2026-10-10T00:00:00.000Z" },
      { stage: "SUBMITTED", at: null, due: "2026-11-01T16:00:00.000Z" },
      { stage: "DECIDED", at: null, due: null },
    ]);
  });

  it("starts at the day a job suggested the call", () => {
    const [first] = stageSteps(
      anApplication({
        stage: "CONSIDERING",
        suggestion: { on: "2026-09-18T00:00:00.000Z", because: "It fits." },
      }),
      "2026-09-20T08:00:00.000Z",
    );
    expect(first.at).toBe("2026-09-18T00:00:00.000Z");
  });

  it("ends a no-go on the decision", () => {
    const steps = stageSteps(
      anApplication({
        stage: "NO_GO",
        decision: {
          go: false,
          reason: "Too little time.",
          by: DECIDER,
          at: "2026-09-25T10:00:00.000Z",
        },
      }),
      null,
    );
    expect(steps.map((each) => each.stage)).toEqual(["CONSIDERING", "NO_GO"]);
    expect(steps[1].at).toBe("2026-09-25T10:00:00.000Z");
  });

  it("shows preparing before a missed deadline only when we had decided to go", () => {
    const went = stageSteps(
      anApplication({
        stage: "MISSED",
        closedOn: "2026-11-02T00:00:00.000Z",
        decision: {
          go: true,
          reason: "Good fit.",
          by: DECIDER,
          at: "2026-09-25T10:00:00.000Z",
        },
      }),
      null,
    );
    expect(went.map((each) => each.stage)).toEqual([
      "CONSIDERING",
      "PREPARING",
      "MISSED",
    ]);
    const never = stageSteps(anApplication({ stage: "MISSED" }), null);
    expect(never.map((each) => each.stage)).toEqual(["CONSIDERING", "MISSED"]);
  });

  it("adds answering only when the funder sent a request", () => {
    const submitted = anApplication({
      stage: "SUBMITTED",
      submission: {
        packageId: "p1",
        at: "2026-10-30T12:00:00.000Z",
        by: DECIDER,
        reference: null,
      },
    });
    expect(stageSteps(submitted, null).map((each) => each.stage)).toEqual([
      "CONSIDERING",
      "PREPARING",
      "SUBMITTED",
      "DECIDED",
    ]);
    const answering = stageSteps(
      {
        ...submitted,
        stage: "ANSWERING",
        requests: [
          aRequest("r2", { receivedAt: "2026-11-05T08:00:00.000Z" }),
          // Midnight on 2 November in Brussels, as the form stores it.
          aRequest("r1", { receivedAt: "2026-11-01T23:00:00.000Z" }),
        ],
      },
      null,
    );
    expect(answering.map((each) => each.stage)).toEqual([
      "CONSIDERING",
      "PREPARING",
      "SUBMITTED",
      "ANSWERING",
      "DECIDED",
    ]);
    expect(answering[3].at).toBe("2026-11-02T00:00:00.000Z");
    // Once submitted, the deadline is no longer due.
    expect(answering[2]).toMatchObject({
      at: "2026-10-30T12:00:00.000Z",
      due: null,
    });
  });

  it("ends a withdrawn application after the steps it reached", () => {
    const steps = stageSteps(
      anApplication({
        stage: "WITHDRAWN",
        closedOn: "2026-10-05T00:00:00.000Z",
        decision: {
          go: true,
          reason: "Good fit.",
          by: DECIDER,
          at: "2026-09-25T10:00:00.000Z",
        },
      }),
      "2026-09-20T08:00:00.000Z",
    );
    expect(steps.map((each) => each.stage)).toEqual([
      "CONSIDERING",
      "PREPARING",
      "WITHDRAWN",
    ]);
  });

  it("dates the decided step with the day of the result", () => {
    const steps = stageSteps(
      anApplication({
        stage: "DECIDED",
        result: {
          funded: true,
          reason: null,
          decidedOn: "2026-12-01T00:00:00.000Z",
          amount: 40000,
          total: null,
          points: [],
          letterId: null,
          by: DECIDER,
        },
      }),
      null,
    );
    expect(steps.at(-1)).toEqual({
      stage: "DECIDED",
      at: "2026-12-01T00:00:00.000Z",
      due: null,
    });
  });
});

describe("isClosed", () => {
  it("is true for the four ways an application ends", () => {
    expect(
      (["NO_GO", "MISSED", "WITHDRAWN", "DECIDED"] as const).map(isClosed),
    ).toEqual([true, true, true, true]);
    expect(
      (["CONSIDERING", "PREPARING", "SUBMITTED", "ANSWERING"] as const).map(
        isClosed,
      ),
    ).toEqual([false, false, false, false]);
  });
});

describe("rowCanChange", () => {
  it("lets any row change while preparing", () => {
    expect(rowCanChange(anApplication(), row("a"))).toBeNull();
  });

  it("locks every row once submitted", () => {
    expect(rowCanChange(anApplication({ stage: "SUBMITTED" }), row("a"))).toBe(
      "STAGE",
    );
  });

  it("opens only the rows of an open request while answering", () => {
    const state = anApplication({
      stage: "ANSWERING",
      requests: [
        aRequest("r1", { rowIds: ["a"] }),
        aRequest("r2", {
          rowIds: ["b"],
          answeredAt: "2026-11-10T10:00:00.000Z",
        }),
      ],
    });
    expect([...openRequestRowIds(state)]).toEqual(["a"]);
    expect(rowCanChange(state, row("a"))).toBeNull();
    expect(rowCanChange(state, row("b"))).toBe("ROW_NOT_IN_REQUEST");
  });
});

describe("allowed", () => {
  it("allows the work of preparing to a listed person", () => {
    const may = allowed(
      anApplication({
        brief: {
          name: "Pilot line",
          problem: "p",
          work: "w",
          result: "r",
          months: null,
          cost: null,
          copiedFrom: null,
          confirmedBy: PERSON,
        },
      }),
      "PERSON",
    );
    expect(may.editBrief).toBeNull();
    expect(may.confirmBrief).toBeNull();
    expect(may.editBudget).toBeNull();
    expect(may.requestDraft).toBeNull();
    expect(may.requestReview).toBeNull();
    expect(may.withdraw).toBe("DECIDER_ONLY");
    expect(may.recordRequest).toBe("STAGE");
    expect(may.recordResult).toBe("STAGE");
    expect(may.addLeadItem).toBe("NOT_PARTNER");
    expect(may.addFunderItem).toBe("STAGE");
  });

  it("asks for a confirmed brief before a draft", () => {
    expect(allowed(anApplication(), "PERSON").requestDraft).toBe(
      "BRIEF_NOT_CONFIRMED",
    );
    expect(allowed(anApplication(), "PERSON").confirmBrief).toBe("NO_BRIEF");
  });

  it("offers no draft and no review while the AI rule is banned or not stated", () => {
    for (const aiRule of ["BANNED", "NOT_STATED"] as const) {
      const may = allowed(anApplication({ aiRule }), "DECIDER");
      expect(may.requestDraft).toBe("AI_RULE");
      expect(may.requestReview).toBe("AI_RULE");
    }
    expect(
      allowed(anApplication({ aiRule: "DISCLOSE" }), "DECIDER").requestReview,
    ).toBeNull();
  });

  it("lets only a decider record a submission, and only with a package to submit", () => {
    const without = anApplication({
      packages: [aPackage("p1", { purpose: "REVIEW" })],
    });
    expect(allowed(without, "DECIDER").markSubmitted).toBe("NO_SUBMIT_PACKAGE");
    const withOne = anApplication({ packages: [aPackage("p1")] });
    expect(allowed(withOne, "DECIDER").markSubmitted).toBeNull();
    expect(allowed(withOne, "PERSON").markSubmitted).toBe("DECIDER_ONLY");
    expect(allowed(withOne, "NOT_LISTED").markSubmitted).toBe("DECIDER_ONLY");
    expect(allowed(withOne, "SIGNED_OUT").markSubmitted).toBe("SIGN_IN");
  });

  it("turns a person's work off, with the reason, for a visitor who isn't signed in or listed", () => {
    const preparing = anApplication({ stage: "PREPARING" });
    for (const [actor, reason] of [
      ["SIGNED_OUT", "SIGN_IN"],
      ["NOT_LISTED", "NOT_LISTED"],
      ["PERSON", null],
      ["DECIDER", null],
    ] as const) {
      const may = allowed(preparing, actor);
      expect(may.person, actor).toBe(reason);
      expect(may.editBrief, actor).toBe(reason);
      expect(may.editBudget, actor).toBe(reason);
    }
    // The stage is said first: signing in wouldn't help.
    expect(
      allowed(anApplication({ stage: "DECIDED" }), "SIGNED_OUT").editBudget,
    ).toBe("STAGE");
  });

  it("lets a listed person explain or reopen only a missed application", () => {
    const missed = anApplication({ stage: "MISSED" });
    expect(allowed(missed, "PERSON").explainMissed).toBeNull();
    expect(allowed(missed, "PERSON").reopenMissed).toBeNull();
    expect(allowed(missed, "NOT_LISTED").explainMissed).toBe("NOT_LISTED");
    expect(allowed(anApplication(), "PERSON").explainMissed).toBe("STAGE");
  });

  it("offers deleting only to a decider, and only before the work starts", () => {
    for (const stage of ["CONSIDERING", "NO_GO"] as const) {
      const application = anApplication({ stage });
      expect(allowed(application, "DECIDER").deleteApplication).toBeNull();
      expect(allowed(application, "PERSON").deleteApplication).toBe(
        "DECIDER_ONLY",
      );
      expect(allowed(application, "SIGNED_OUT").deleteApplication).toBe(
        "SIGN_IN",
      );
    }
    for (const stage of [
      "PREPARING",
      "MISSED",
      "SUBMITTED",
      "ANSWERING",
      "DECIDED",
      "WITHDRAWN",
    ] as const) {
      expect(
        allowed(anApplication({ stage }), "DECIDER").deleteApplication,
      ).toBe("STAGE");
    }
  });

  it("still lets a decider record a late submission after a missed deadline", () => {
    const missed = anApplication({
      stage: "MISSED",
      packages: [aPackage("p1")],
    });
    expect(allowed(missed, "DECIDER").markSubmitted).toBeNull();
    expect(allowed(missed, "DECIDER").withdraw).toBe("STAGE");
    expect(allowed(missed, "DECIDER").editBudget).toBe("STAGE");
  });

  it("keeps a submission once the funder sent a request", () => {
    const submitted = anApplication({ stage: "SUBMITTED" });
    expect(allowed(submitted, "DECIDER").undoSubmission).toBeNull();
    expect(allowed(submitted, "PERSON").undoSubmission).toBe("DECIDER_ONLY");
    const asked = anApplication({
      stage: "ANSWERING",
      requests: [aRequest("r1")],
    });
    expect(allowed(asked, "DECIDER").undoSubmission).toBe("REQUEST_RECORDED");
  });

  it("opens the after-work once submitted", () => {
    const may = allowed(anApplication({ stage: "SUBMITTED" }), "DECIDER");
    expect(may.recordRequest).toBeNull();
    expect(may.recordResult).toBeNull();
    expect(may.addFunderItem).toBeNull();
    expect(may.editBrief).toBe("STAGE");
    expect(may.requestDraft).toBe("STAGE");
    expect(may.undoResult).toBe("STAGE");
    expect(may.keepFilesUntil).toBe("NOT_FUNDED");
  });

  it("lets a partner add what the lead asks for, while preparing", () => {
    expect(
      allowed(anApplication({ role: "PARTNER" }), "PERSON").addLeadItem,
    ).toBeNull();
    expect(
      allowed(anApplication({ role: "PARTNER", stage: "SUBMITTED" }), "PERSON")
        .addLeadItem,
    ).toBe("STAGE");
  });

  it("lets a decider take a result back and keeps files longer only after a win", () => {
    const won = anApplication({
      stage: "DECIDED",
      result: {
        funded: true,
        reason: null,
        decidedOn: "2026-12-01T00:00:00.000Z",
        amount: null,
        total: null,
        points: [],
        letterId: null,
        by: DECIDER,
      },
    });
    expect(allowed(won, "DECIDER").undoResult).toBeNull();
    expect(allowed(won, "PERSON").undoResult).toBe("DECIDER_ONLY");
    expect(allowed(won, "PERSON").keepFilesUntil).toBeNull();
  });
});
