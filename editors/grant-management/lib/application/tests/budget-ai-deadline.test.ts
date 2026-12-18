import { describe, expect, it, vi } from "vitest";
import {
  aiOffered,
  banNotCopied,
  banRemoves,
  hasAiText,
  rowsHoldAiText,
  shownAiRule,
} from "../ai.js";
import {
  budgetRateWords,
  followStored,
  lineInput,
  liveBudget,
} from "../budget.js";
import { deadlineInfo, deadlinePassed } from "../deadline.js";
import { NOW, aCall, anApplication, row, statement } from "./fixtures.js";

describe("budgetRateWords", () => {
  const bySize = aCall({
    fundingRatesBySize: [
      { size: "MICRO", rate: 45 },
      { size: "SMALL", rate: 45 },
    ],
  });
  const company = { signers: [], awards: [] };

  it("names the call's one rate", () => {
    expect(budgetRateWords(aCall({ fundingRate: 70 }), company)).toBe(
      "(70% of eligible costs)",
    );
  });

  it("names the most the funder pays for the company's size", () => {
    expect(budgetRateWords(bySize, { ...company, size: "SMALL" })).toBe(
      "(up to 45% of eligible costs, for a small company)",
    );
  });

  it("says why there is no rate: the company's size, a size the call sets none for, or none at all", () => {
    expect(budgetRateWords(bySize, company)).toBe(
      "The call's rate depends on company size. Set the company's size on the Company screen.",
    );
    expect(budgetRateWords(bySize, { ...company, size: "LARGE" })).toBe(
      "The call sets no funding rate for large companies",
    );
    expect(budgetRateWords(aCall(), company)).toBe(
      "The call gives no funding rate",
    );
    expect(budgetRateWords(null, null)).toBe("The call gives no funding rate");
  });
});

describe("liveBudget", () => {
  const state = anApplication({
    budget: [
      {
        id: "l1",
        category: "Staff",
        description: "",
        amount: 30000,
        eligible: true,
      },
    ],
    brief: {
      name: "Pilot line 2024",
      problem: "p",
      work: "w",
      result: "r",
      months: null,
      cost: null,
      copiedFrom: null,
      confirmedBy: null,
    },
  });
  const call = aCall({ fundingRate: 70, amountMin: 25000 });

  it("puts a finding about the amount requested beside that amount", () => {
    const none = liveBudget(state, call, null);
    expect(none.aboutRequest.map((each) => each.check)).toEqual([
      "budget.no-request",
    ]);
    const tooMuch = liveBudget({ ...state, requested: 22000 }, call, null);
    expect(tooMuch.sums.maxRequest).toBe(21000);
    expect(tooMuch.aboutRequest.map((each) => each.check)).toEqual(
      expect.arrayContaining(["budget.over-rate", "budget.below-min"]),
    );
    expect(tooMuch.aboutBudget).toEqual([]);
  });

  it("puts a finding about an earlier award for the same project over the budget", () => {
    const live = liveBudget({ ...state, requested: 21000 }, aCall(), {
      signers: [],
      awards: [
        { id: "aw1", programme: "Maker pilots", project: "Pilot line 2024" },
      ],
    });
    expect(live.aboutBudget.map((each) => each.check)).toEqual([
      "budget.similar-award",
    ]);
    expect(live.aboutRequest).toEqual([]);
  });
});

describe("lineInput", () => {
  it("reads a budget line as typed", () => {
    expect(
      lineInput({
        category: " Staff ",
        description: " Two engineers ",
        amount: "30 000,50",
        eligible: true,
      }),
    ).toEqual({
      ok: true,
      value: {
        category: "Staff",
        description: "Two engineers",
        amount: 30000.5,
        eligible: true,
      },
    });
  });

  it("asks for a category and an amount", () => {
    const line = {
      category: "Staff",
      description: "",
      amount: "100",
      eligible: false,
    };
    expect(lineInput({ ...line, category: " " })).toEqual({
      ok: false,
      problem: "CATEGORY",
    });
    expect(lineInput({ ...line, amount: "lots" })).toEqual({
      ok: false,
      problem: "AMOUNT",
    });
  });
});

describe("followStored", () => {
  it("follows a change made elsewhere while the field still shows the old amount", () => {
    expect(followStored("12000", "12000", "15000")).toBe("15000");
    expect(followStored(" 12000 ", "12000", "")).toBe("");
  });

  it("keeps what the person is typing", () => {
    expect(followStored("13500", "12000", "15000")).toBe("13500");
  });
});

describe("the AI rule on the screen", () => {
  const banned = aCall({ aiRule: { rule: "BANNED", source: null } });

  it("shows the funder's ban over what the application says", () => {
    const state = anApplication({ aiRule: "ALLOWED" });
    expect(shownAiRule(state, banned)).toBe("BANNED");
    expect(aiOffered(state, banned)).toBe(false);
    expect(banNotCopied(state, banned)).toBe(true);
    expect(banNotCopied(anApplication({ aiRule: "BANNED" }), banned)).toBe(
      false,
    );
  });

  it("otherwise shows the application's own rule, also while the call loads", () => {
    const lenient = aCall({ aiRule: { rule: "ALLOWED", source: null } });
    expect(shownAiRule(anApplication({ aiRule: "DISCLOSE" }), lenient)).toBe(
      "DISCLOSE",
    );
    expect(shownAiRule(anApplication({ aiRule: "BANNED" }), lenient)).toBe(
      "BANNED",
    );
    expect(shownAiRule(anApplication({ aiRule: "NOT_STATED" }), null)).toBe(
      "NOT_STATED",
    );
    expect(banNotCopied(anApplication(), null)).toBe(false);
  });

  it("offers drafting and review only when AI is allowed or must be disclosed", () => {
    expect(aiOffered(anApplication({ aiRule: "ALLOWED" }), null)).toBe(true);
    expect(aiOffered(anApplication({ aiRule: "DISCLOSE" }), null)).toBe(true);
    expect(aiOffered(anApplication({ aiRule: "NOT_STATED" }), null)).toBe(
      false,
    );
    expect(aiOffered(anApplication({ aiRule: "BANNED" }), null)).toBe(false);
  });

  it("knows whether anything a model wrote is left", () => {
    expect(hasAiText(anApplication({ rows: [row("a")] }))).toBe(false);
    expect(
      hasAiText(
        anApplication({
          rows: [
            row("a", {
              statements: [statement("s", "Text", { madeBy: "MODEL" })],
            }),
          ],
        }),
      ),
    ).toBe(true);
    expect(
      hasAiText(
        anApplication({
          judgements: [
            {
              id: "j1",
              conditionId: "c1",
              outcome: "MET",
              madeBy: "MODEL",
              why: "w",
              sources: [],
            },
          ],
        }),
      ),
    ).toBe(true);
  });

  it("counts a model's questions and review findings as AI text", () => {
    const asked = anApplication({
      rows: [row("a", { state: "ASKED", question: "Who leads the work?" })],
    });
    expect(hasAiText(asked)).toBe(true);
    const reviewed = anApplication({
      findings: [
        {
          id: "f1",
          from: "MODEL",
          text: "The aims are vague.",
          rowId: null,
          blocks: false,
          state: "OPEN",
          because: null,
        } as never,
      ],
    });
    expect(hasAiText(reviewed)).toBe(true);
    expect(banRemoves(reviewed)).toEqual({
      statements: 0,
      questions: 0,
      judgements: 0,
      findings: 1,
    });
  });

  it("counts what a ban removes as the reducer does after submission", () => {
    const written = (id: string) =>
      row(id, {
        statements: [statement(`s-${id}`, "Text", { madeBy: "MODEL" })],
        question: "Which year?",
      });
    const submission = {
      at: "2026-10-01T10:00:00.000Z",
      by: "0x1",
      packageId: "p1",
      reference: null,
    } as never;
    // Submitted: what was sent stays.
    expect(
      hasAiText(
        anApplication({ stage: "SUBMITTED", submission, rows: [written("a")] }),
      ),
    ).toBe(false);
    // Answering: only the rows of an open request.
    const answering = anApplication({
      stage: "ANSWERING",
      submission,
      rows: [written("a"), written("b")],
      requests: [
        { id: "r1", rowIds: ["a"], answeredAt: null } as never,
        {
          id: "r2",
          rowIds: ["b"],
          answeredAt: "2026-10-05T10:00:00.000Z",
        } as never,
      ],
    });
    expect(banRemoves(answering)).toEqual({
      statements: 1,
      questions: 1,
      judgements: 0,
      findings: 0,
    });
    expect(rowsHoldAiText(answering.rows)).toBe(true);
    expect(rowsHoldAiText([row("c")])).toBe(false);
  });
});

describe("deadlineInfo", () => {
  it("says there is no deadline", () => {
    expect(deadlineInfo(null, NOW)).toEqual({ kind: "no_deadline" });
    expect(deadlinePassed(null, NOW)).toBe(false);
  });

  it("shows the time where the funder is and where we are", () => {
    const info = deadlineInfo(
      { at: "2026-11-01T16:00:00.000Z", timeKnown: true, timeZone: "UTC" },
      NOW,
      "Europe/Ljubljana",
    );
    expect(info).toMatchObject({ kind: "dated", daysLeft: 31 });
    expect(info.funderTime).toContain("16:00 (UTC)");
    expect(info.ourTime).toContain("17:00 (Europe/Ljubljana)");
  });

  it("says when the call gave a day without a time", () => {
    const info = deadlineInfo(
      {
        at: "2026-11-01T00:00:00.000Z",
        timeKnown: false,
        timeZone: "Europe/Brussels",
      },
      NOW,
      "Europe/Ljubljana",
    );
    expect(info).toMatchObject({
      kind: "no_time",
      funderZone: "Europe/Brussels",
      ourZone: "Europe/Ljubljana",
      daysLeft: 31,
    });
    expect(info.funderTime).toBeUndefined();
  });

  it("shows our time where the viewer is unless told otherwise", () => {
    const real = new Intl.DateTimeFormat().resolvedOptions();
    const spy = vi
      .spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions")
      .mockReturnValue({ ...real, timeZone: "Europe/Lisbon" });
    const info = deadlineInfo(
      {
        at: "2027-04-01T12:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Ljubljana",
      },
      NOW,
    );
    spy.mockRestore();
    expect(info.funderTime).toBe("1 Apr 2027, 14:00 (Europe/Ljubljana)");
    expect(info.ourTime).toBe("1 Apr 2027, 13:00 (Europe/Lisbon)");
  });

  it("knows when the deadline has passed", () => {
    const cutOff = {
      at: "2026-11-01T16:00:00.000Z",
      timeKnown: true,
      timeZone: "UTC",
    };
    expect(deadlinePassed(cutOff, "2026-11-01T15:59:00.000Z")).toBe(false);
    expect(deadlinePassed(cutOff, "2026-11-01T16:00:00.000Z")).toBe(true);
  });
});
