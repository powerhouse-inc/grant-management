import { describe, expect, it } from "vitest";
import { askedItems } from "../call.js";
import {
  answerLength,
  countRows,
  draftAfterAnswer,
  nextThing,
  openQuestion,
  questionsLeft,
  rowNeed,
  sameAnswer,
  toWriteInput,
} from "../rows.js";
import type { ApplicationState } from "../types.js";
import {
  NOW,
  PERSON,
  aCall,
  aPackage,
  aRequest,
  anApplication,
  finding,
  requirement,
  row,
  statement,
} from "./fixtures.js";

const ai = { aiOffered: true };
const noAi = { aiOffered: false };

const confirmedBrief: ApplicationState["brief"] = {
  name: "Pilot line",
  problem: "p",
  work: "w",
  result: "r",
  months: 12,
  cost: 50000,
  copiedFrom: null,
  confirmedBy: PERSON,
};

function itemsOf(state: ApplicationState) {
  return askedItems(
    state,
    aCall({
      requirements: state.rows.map((each) => requirement(each.askedById)),
    }),
  );
}

describe("rowNeed", () => {
  const state = anApplication();

  it("needs nothing once a row is confirmed or not needed", () => {
    expect(rowNeed(state, row("a", { state: "CONFIRMED" }), ai)).toBe(
      "NOTHING",
    );
    expect(rowNeed(state, row("a", { state: "NOT_NEEDED" }), ai)).toBe(
      "NOTHING",
    );
  });

  it("is locked when the stage doesn't let the row change", () => {
    expect(rowNeed(anApplication({ stage: "SUBMITTED" }), row("a"), ai)).toBe(
      "LOCKED",
    );
  });

  it("needs an answer while a draft's question is open", () => {
    expect(
      rowNeed(
        state,
        row("a", { state: "ASKED", question: "How many staff?" }),
        ai,
      ),
    ).toBe("ANSWER");
  });

  it("needs a confirmation once it holds a statement or a file", () => {
    expect(
      rowNeed(
        state,
        row("a", { state: "DRAFTED", statements: [statement("s1", "Text")] }),
        ai,
      ),
    ).toBe("CONFIRM");
    expect(rowNeed(state, row("a", { evidenceIds: ["e1"] }), ai)).toBe(
      "CONFIRM",
    );
  });

  it("asks for a new draft after an answer only when AI is offered", () => {
    const answered = row("a", { question: "How many?", answer: "Twelve." });
    expect(rowNeed(state, answered, ai)).toBe("DRAFT_AGAIN");
    expect(rowNeed(state, answered, noAi)).toBe("WRITE");
  });

  it("needs writing while it is empty", () => {
    expect(rowNeed(state, row("a"), ai)).toBe("WRITE");
  });
});

describe("openQuestion", () => {
  it("shows one question at a time, in the screen's order", () => {
    const state = anApplication({
      rows: [
        row("a", { state: "CONFIRMED" }),
        row("b", { state: "ASKED", question: "First?" }),
        row("c", { state: "ASKED", question: "Second?" }),
      ],
    });
    const question = openQuestion(state, itemsOf(state));
    expect(question?.item.row.id).toBe("b");
    expect(question?.waiting).toBe(1);
  });

  it("skips a question on a row that can't change now", () => {
    const state = anApplication({
      stage: "ANSWERING",
      requests: [aRequest("r1", { rowIds: ["c"] })],
      rows: [
        row("b", { state: "ASKED", question: "First?" }),
        row("c", { state: "ASKED", question: "Second?" }),
      ],
    });
    expect(openQuestion(state, itemsOf(state))?.item.row.id).toBe("c");
  });

  it("is null when nothing is asked", () => {
    const state = anApplication({ rows: [row("a")] });
    expect(openQuestion(state, itemsOf(state))).toBeNull();
  });
});

describe("draftAfterAnswer", () => {
  const nowMs = Date.parse(NOW);
  const on = { aiOffered: true, draftOff: null, nowMs };
  const asking = (
    rows = [
      row("a", { state: "CONFIRMED" }),
      row("b", { state: "ASKED", question: "How many staff?" }),
    ],
  ) => anApplication({ brief: confirmedBrief, rows });

  it("asks once the answer leaves no question", () => {
    expect(draftAfterAnswer(asking(), "b", on)).toBe(true);
  });

  it("waits while another question is left", () => {
    const state = asking([
      row("b", { state: "ASKED", question: "How many staff?" }),
      row("c", { state: "ASKED", question: "Which site?" }),
    ]);
    expect(draftAfterAnswer(state, "b", on)).toBe(false);
  });

  it("doesn't wait for a question on a row that can't change now", () => {
    const state = anApplication({
      stage: "ANSWERING",
      brief: confirmedBrief,
      requests: [aRequest("q1", { rowIds: ["b"] })],
      rows: [
        row("b", { state: "ASKED", question: "How many staff?" }),
        row("c", { state: "ASKED", question: "Which site?" }),
      ],
    });
    expect(draftAfterAnswer(state, "b", on)).toBe(true);
  });

  it("doesn't ask when the Draft button wouldn't", () => {
    expect(draftAfterAnswer(asking(), "b", { ...on, aiOffered: false })).toBe(
      false,
    );
    for (const draftOff of [
      "AI_RULE",
      "STAGE",
      "BRIEF_NOT_CONFIRMED",
      "SIGN_IN",
    ] as const) {
      expect(draftAfterAnswer(asking(), "b", { ...on, draftOff })).toBe(false);
    }
  });

  it("doesn't ask while a draft request is open, even a late one", () => {
    const waiting = { ...asking(), draftAskedAt: NOW };
    expect(draftAfterAnswer(waiting, "b", on)).toBe(false);
    const late = { ...asking(), draftAskedAt: "2026-09-30T09:00:00.000Z" };
    expect(draftAfterAnswer(late, "b", on)).toBe(false);
  });
});

describe("questionsLeft", () => {
  it("counts the questions a person can answer now, other than one", () => {
    const state = anApplication({
      rows: [
        row("a", { state: "OPEN", question: "Answered?", answer: "Yes" }),
        row("b", { state: "ASKED", question: "How many staff?" }),
      ],
    });
    expect(questionsLeft(state)).toBe(true);
    expect(questionsLeft(state, "b")).toBe(false);
    expect(
      questionsLeft(anApplication({ stage: "SUBMITTED", rows: state.rows })),
    ).toBe(false);
  });
});

describe("countRows", () => {
  it("counts what is done and what is left", () => {
    expect(
      countRows([
        row("a", { state: "CONFIRMED" }),
        row("b", { state: "NOT_NEEDED", mandatory: false }),
        row("c", { state: "DRAFTED" }),
        row("d", { mandatory: false }),
      ]),
    ).toEqual({
      total: 4,
      confirmed: 1,
      notNeeded: 1,
      remaining: 2,
      mandatoryRemaining: 1,
    });
  });
});

describe("answerLength", () => {
  it("counts in the unit of the limit", () => {
    const statements = [{ text: "One two" }, { text: "three" }];
    const inWords = answerLength(statements, "WORDS");
    expect(inWords.words).toBe(3);
    expect(inWords.used).toBe(3);
    const inCharacters = answerLength(statements, "CHARACTERS");
    expect(inCharacters.used).toBe(inCharacters.characters);
    expect(inCharacters.characters).toBeGreaterThanOrEqual(12);
  });

  it("leaves pages and no limit uncounted", () => {
    expect(answerLength([{ text: "Text" }], "PAGES").used).toBeNull();
    expect(answerLength([{ text: "Text" }], null).used).toBeNull();
  });
});

describe("toWriteInput", () => {
  const stored = row("a", {
    state: "DRAFTED",
    statements: [
      statement("s1", "We employ twelve people.", {
        madeBy: "MODEL",
        sources: [
          {
            kind: "EVIDENCE",
            documentId: "e1",
            fileId: null,
            url: null,
            page: 2,
            quote: "12 employees",
            seenAt: "2026-09-01T00:00:00.000Z",
          },
        ],
      }),
    ],
    evidenceIds: ["e1"],
  });
  const context = { now: "2026-10-01T09:00:00.000Z", newId: () => "new-1" };

  it("keeps a model's statement under its id and with its sources, so it stays marked", () => {
    const input = toWriteInput(
      stored,
      [{ id: "s1", text: "  We employ fourteen people. " }],
      ["e1"],
      context,
    );
    expect(input.rowId).toBe("a");
    expect(input.statements).toEqual([
      {
        id: "s1",
        text: "We employ fourteen people.",
        sources: stored.statements[0].sources,
      },
    ]);
  });

  it("gives a new statement a new id and the person as its source", () => {
    const input = toWriteInput(
      stored,
      [
        { id: "s1", text: "We employ twelve people." },
        { id: null, text: "All work in one town." },
      ],
      ["e1"],
      context,
    );
    expect(input.statements[1]).toEqual({
      id: "new-1",
      text: "All work in one town.",
      sources: [{ kind: "PERSON", seenAt: context.now }],
    });
  });

  it("drops empty statements and repeated files", () => {
    const input = toWriteInput(
      stored,
      [
        { id: "s1", text: "   " },
        { id: null, text: "Kept." },
      ],
      ["e1", "e2", "e1"],
      context,
    );
    expect(input.statements.map((each) => each.text)).toEqual(["Kept."]);
    expect(input.evidenceIds).toEqual(["e1", "e2"]);
  });

  it("treats a statement whose id is unknown as new", () => {
    const input = toWriteInput(
      stored,
      [{ id: "gone", text: "Text" }],
      [],
      context,
    );
    expect(input.statements[0].id).toBe("new-1");
  });
});

describe("sameAnswer", () => {
  const stored = row("a", {
    statements: [statement("s1", "One."), statement("s2", "Two.")],
    evidenceIds: ["e1"],
  });
  const drafts = [
    { id: "s1", text: "One." },
    { id: "s2", text: "Two. " },
  ];

  it("is true when nothing changed", () => {
    expect(sameAnswer(stored, drafts, ["e1"])).toBe(true);
    expect(
      sameAnswer(stored, [...drafts, { id: null, text: " " }], ["e1"]),
    ).toBe(true);
  });

  it("is false when a text, the order or a file changed", () => {
    expect(
      sameAnswer(stored, [drafts[0], { id: "s2", text: "Three." }], ["e1"]),
    ).toBe(false);
    expect(sameAnswer(stored, [drafts[1], drafts[0]], ["e1"])).toBe(false);
    expect(sameAnswer(stored, drafts, [])).toBe(false);
    expect(sameAnswer(stored, drafts, ["e2"])).toBe(false);
  });
});

describe("nextThing", () => {
  const next = (state: ApplicationState) =>
    nextThing(state, itemsOf(state), ai);

  it("sends a considered application to the decision", () => {
    expect(next(anApplication({ stage: "CONSIDERING" }))).toEqual({
      kind: "DECIDE",
    });
  });

  it("asks why a missed application was missed, once", () => {
    expect(next(anApplication({ stage: "MISSED" }))).toEqual({
      kind: "EXPLAIN_MISSED",
    });
    expect(
      next(anApplication({ stage: "MISSED", missedWhy: "Nobody had time." })),
    ).toEqual({ kind: "NOTHING" });
  });

  it("starts with the brief", () => {
    expect(next(anApplication({ rows: [row("a")] }))).toEqual({
      kind: "WRITE_BRIEF",
    });
    expect(
      next(
        anApplication({
          brief: { ...confirmedBrief, confirmedBy: null },
        }),
      ),
    ).toEqual({ kind: "CONFIRM_BRIEF" });
  });

  it("puts an open question before writing and confirming", () => {
    const state = anApplication({
      brief: confirmedBrief,
      rows: [
        row("a"),
        row("b", { state: "DRAFTED", statements: [statement("s", "Text")] }),
        row("c", { state: "ASKED", question: "How many?" }),
      ],
    });
    expect(next(state)).toEqual({ kind: "ANSWER_QUESTION", rowId: "c" });
  });

  it("then an empty row, then a row to confirm", () => {
    const drafted = row("b", {
      state: "DRAFTED",
      statements: [statement("s", "Text")],
    });
    expect(
      next(anApplication({ brief: confirmedBrief, rows: [drafted, row("a")] })),
    ).toEqual({ kind: "WRITE_ROW", rowId: "a" });
    expect(
      next(anApplication({ brief: confirmedBrief, rows: [drafted] })),
    ).toEqual({ kind: "CONFIRM_ROW", rowId: "b" });
  });

  it("then a blocking finding, then the package, then the record of the submission", () => {
    const settled = anApplication({
      brief: confirmedBrief,
      rows: [row("a", { state: "CONFIRMED" })],
    });
    expect(
      next({
        ...settled,
        findings: [finding("f1", { blocks: true, rowId: "a" })],
      }),
    ).toEqual({ kind: "FIX_BLOCKER", rowId: "a" });
    expect(
      next({
        ...settled,
        findings: [finding("f1", { blocks: true, state: "FIXED" })],
      }),
    ).toEqual({ kind: "BUILD_PACKAGE" });
    expect(
      next({ ...settled, packages: [aPackage("p1", { outdated: true })] }),
    ).toEqual({ kind: "BUILD_PACKAGE" });
    expect(next({ ...settled, packages: [aPackage("p1")] })).toEqual({
      kind: "RECORD_SUBMISSION",
    });
  });

  it("waits for the funder once submitted, unless a result was found", () => {
    expect(next(anApplication({ stage: "SUBMITTED" }))).toEqual({
      kind: "WAIT_FOR_RESULT",
    });
    const proposed = {
      company: "Alder Works",
      amount: 40000,
      url: "https://funder.example/winners",
      page: null,
      foundAt: "2026-12-01T08:00:00.000Z",
      rejected: false,
    };
    expect(
      next(anApplication({ stage: "SUBMITTED", proposedResult: proposed })),
    ).toEqual({ kind: "CONFIRM_PROPOSED_RESULT" });
    expect(
      next(
        anApplication({
          stage: "SUBMITTED",
          proposedResult: { ...proposed, rejected: true },
        }),
      ),
    ).toEqual({ kind: "WAIT_FOR_RESULT" });
  });

  it("while answering, works the request's rows and then points at the request", () => {
    const state = anApplication({
      stage: "ANSWERING",
      requests: [aRequest("r1", { rowIds: ["a"] })],
      rows: [row("a"), row("b")],
    });
    expect(next(state)).toEqual({ kind: "WRITE_ROW", rowId: "a" });
    expect(
      next({
        ...state,
        rows: [row("a", { state: "CONFIRMED" }), row("b")],
      }),
    ).toEqual({ kind: "ANSWER_REQUEST", requestId: "r1" });
  });

  it("asks for the keep-files date after a win, and nothing after a loss", () => {
    const result = {
      funded: true,
      reason: null,
      decidedOn: "2026-12-01T00:00:00.000Z",
      amount: null,
      total: null,
      points: [],
      letterId: null,
      by: PERSON,
    };
    expect(next(anApplication({ stage: "DECIDED", result }))).toEqual({
      kind: "SET_KEEP_FILES",
    });
    expect(
      next(
        anApplication({
          stage: "DECIDED",
          result,
          keepFilesUntil: "2031-12-31T00:00:00.000Z",
        }),
      ),
    ).toEqual({ kind: "NOTHING" });
    expect(
      next(
        anApplication({
          stage: "DECIDED",
          result: { ...result, funded: false, reason: "OUT_OF_MONEY" },
        }),
      ),
    ).toEqual({ kind: "NOTHING" });
    expect(next(anApplication({ stage: "WITHDRAWN" }))).toEqual({
      kind: "NOTHING",
    });
  });
});
