import { describe, expect, it } from "vitest";
import { signed } from "../../../../tests/support/signed.js";
import {
  AiNotAllowed,
  AlreadyAnswered,
  HeldByPerson,
  NotAllowed,
  ReadingNotChecked,
  WrongStage,
} from "../errors.js";
import {
  actions,
  alice,
  answering,
  at,
  bob,
  brief,
  carol,
  condition,
  considering,
  cutOff,
  decided,
  drafting,
  job,
  last,
  missed,
  noGo,
  pack,
  packed,
  people,
  preparing,
  ready,
  reducer,
  refused,
  request,
  requirement,
  rowOf,
  run,
  source,
  statement,
  submitted,
  utils,
  withdrawn,
  type AnyAction,
  type Doc,
} from "./fixtures.js";

describe("Grant Application v1", () => {
  it("creates a document with the declared initial state", () => {
    const document = utils.createDocument();
    expect(document.header.documentType).toBe("grant-management/application");
    expect(document.state.global).toStrictEqual({
      callId: null,
      callVersion: 0,
      changedByCall: null,
      companyId: null,
      role: "ALONE",
      leadName: null,
      stage: "CONSIDERING",
      people: [],
      suggestion: null,
      aiRule: "NOT_STATED",
      cutOff: null,
      decideBy: null,
      decideByChosen: false,
      judgements: [],
      readingCheck: null,
      decision: null,
      missedWhy: null,
      brief: null,
      extraItems: [],
      rows: [],
      budget: [],
      requested: null,
      checkedAt: null,
      findings: [],
      notReviewed: [],
      criteriaReviewed: null,
      aiUses: [],
      packages: [],
      submission: null,
      requests: [],
      proposedResult: null,
      result: null,
      closedOn: null,
      keepFilesUntil: null,
      lessons: [],
      matchClaim: null,
      match: null,
      matchProblem: null,
      matchRequestedAt: null,
      refreshAskedAt: null,
      draftAskedAt: null,
      draftStopped: null,
      reviewAskedAt: null,
      reviewStopped: null,
      writeBack: null,
      writeBackAskedAt: null,
    });
  });
});

type Stage = Doc["state"]["global"]["stage"];

const inStage: Record<Stage, () => Doc> = {
  CONSIDERING: considering,
  NO_GO: noGo,
  MISSED: missed,
  PREPARING: preparing,
  SUBMITTED: submitted,
  ANSWERING: answering,
  DECIDED: decided,
  WITHDRAWN: withdrawn,
};
const stages = Object.keys(inStage) as Stage[];

/**
 * One line of the table: the operation, and where it leads from each stage.
 * The last entry gives a stage another start, when the move needs more than
 * the stage: a submission needs the package to submit.
 */
const moves: [
  string,
  AnyAction,
  Partial<Record<Stage, Stage>>,
  Partial<Record<Stage, () => Doc>>?,
][] = [
  [
    "decide with go",
    alice(actions.decide({ go: true, reason: "A good fit.", at: at(5) })),
    { CONSIDERING: "PREPARING", NO_GO: "PREPARING" },
  ],
  [
    "decide without go",
    alice(actions.decide({ go: false, reason: "No time.", at: at(5) })),
    { CONSIDERING: "NO_GO", PREPARING: "NO_GO" },
  ],
  [
    "markMissed",
    job(actions.markMissed({ at: at(21) })),
    { CONSIDERING: "MISSED", PREPARING: "MISSED" },
  ],
  [
    "setDecideBy with a later deadline",
    bob(
      actions.setDecideBy({
        cutOff: { ...cutOff, dateId: "date-2", at: at(28) },
        decideBy: at(24),
      }),
    ),
    {
      MISSED: "CONSIDERING",
      CONSIDERING: "CONSIDERING",
      PREPARING: "PREPARING",
    },
  ],
  [
    "markSubmitted",
    alice(actions.markSubmitted({ packageId: "pkg-submit", at: at(19) })),
    { PREPARING: "SUBMITTED", MISSED: "SUBMITTED" },
    { PREPARING: packed, MISSED: () => missed(packed()) },
  ],
  [
    "recordRequest",
    bob(actions.recordRequest(request("request-2", ["row-r2"]))),
    { SUBMITTED: "ANSWERING", ANSWERING: "ANSWERING" },
  ],
  [
    "recordResult",
    alice(
      actions.recordResult({ funded: true, decidedOn: at(30), points: [] }),
    ),
    { SUBMITTED: "DECIDED", ANSWERING: "DECIDED" },
  ],
  ["undoResult", alice(actions.undoResult()), { DECIDED: "SUBMITTED" }],
  [
    "withdraw",
    alice(actions.withdraw({ at: at(25) })),
    { PREPARING: "WITHDRAWN", SUBMITTED: "WITHDRAWN", ANSWERING: "WITHDRAWN" },
  ],
];

describe("How an application moves", () => {
  it("starts each fixture in its stage", () => {
    for (const stage of stages) {
      expect(inStage[stage]().state.global.stage).toBe(stage);
    }
  });

  describe.each(moves)("%s", (_name, action, table, from) => {
    it.each(stages)("from %s", (stage) => {
      const document = (from?.[stage] ?? inStage[stage])();
      expect(document.state.global.stage).toBe(stage);
      const to = table[stage];
      if (to === undefined) {
        refused(document, action, WrongStage);
      } else {
        expect(run(document, action).state.global.stage).toBe(to);
      }
    });
  });

  it("undoes a submission only while the funder has not replied", () => {
    const undo = alice(actions.undoSubmission());
    for (const stage of stages) {
      const document = inStage[stage]();
      if (stage === "SUBMITTED") {
        const undone = run(document, undo);
        expect(undone.state.global.stage).toBe("PREPARING");
        expect(undone.state.global.submission).toBeNull();
      } else if (stage === "ANSWERING") {
        refused(document, undo, AlreadyAnswered);
      } else {
        refused(document, undo, WrongStage);
      }
    }
  });

  it("returns to submitted when the last open request is removed", () => {
    const two = run(
      answering(),
      bob(actions.recordRequest(request("request-2", ["row-r2"]))),
      bob(actions.removeRequest({ id: "request-1" })),
    );
    expect(two.state.global.stage).toBe("ANSWERING");
    const none = run(two, bob(actions.removeRequest({ id: "request-2" })));
    expect(none.state.global.stage).toBe("SUBMITTED");
    expect(none.state.global.requests).toStrictEqual([]);
  });

  it("returns to submitted when the last open request is answered", () => {
    const two = run(
      answering(),
      bob(actions.recordRequest(request("request-2", ["row-r2"]))),
      bob(actions.addPackage(pack("pkg-answer", "ANSWER"))),
      bob(
        actions.markRequestAnswered({
          id: "request-1",
          answeredAt: at(23),
          packageId: "pkg-answer",
        }),
      ),
    );
    expect(two.state.global.stage).toBe("ANSWERING");
    const none = run(
      two,
      bob(
        actions.markRequestAnswered({
          id: "request-2",
          answeredAt: at(24),
          packageId: "pkg-answer",
        }),
      ),
    );
    expect(none.state.global.stage).toBe("SUBMITTED");
  });

  it("undoes a result back to answering while a request is still open", () => {
    const document = run(
      answering(),
      alice(
        actions.recordResult({
          funded: false,
          reason: "INCOMPLETE",
          decidedOn: at(30),
          points: [],
        }),
      ),
      alice(actions.undoResult()),
    );
    expect(document.state.global.stage).toBe("ANSWERING");
  });

  it("sets the closing date on no-go, missed, withdrawn and a result, and empties it on reopening", () => {
    expect(noGo().state.global.closedOn).toBe(at(3, 0));
    expect(missed().state.global.closedOn).toBe(at(21, 0));
    expect(withdrawn().state.global.closedOn).toBe(at(4, 0));
    expect(decided().state.global.closedOn).toBe(at(30));
    const reopened = [
      run(
        noGo(),
        alice(actions.decide({ go: true, reason: "Now we can.", at: at(4) })),
      ),
      run(
        missed(),
        bob(
          actions.setDecideBy({
            cutOff: { ...cutOff, at: at(28) },
            decideBy: at(24),
          }),
        ),
      ),
      run(
        missed(packed()),
        alice(actions.markSubmitted({ packageId: "pkg-submit", at: at(19) })),
      ),
      run(decided(), alice(actions.undoResult())),
    ];
    for (const document of reopened) {
      expect(document.state.global.closedOn).toBeNull();
    }
  });

  it("ends every open request when the application closes, so none is reported late for ever", () => {
    const asked = (from: Doc, packageId = "pkg-review") =>
      run(
        from,
        alice(actions.setAiRule({ rule: "ALLOWED" })),
        bob(actions.requestRefresh({ at: at(5) })),
        bob(actions.requestReview({ packageId, at: at(5) })),
      );
    const waiting = (from: Doc) =>
      run(
        asked(from),
        bob(actions.setBrief(brief)),
        bob(actions.confirmBrief()),
        bob(actions.requestDraft({ at: at(5) })),
      );
    const requests = (document: Doc) => {
      const { refreshAskedAt, draftAskedAt, reviewAskedAt } =
        document.state.global;
      return [refreshAskedAt, draftAskedAt, reviewAskedAt];
    };
    expect(requests(waiting(preparing()))).toEqual([at(5), at(5), at(5)]);
    const closed = [
      run(
        waiting(preparing()),
        alice(actions.decide({ go: false, reason: "Not now.", at: at(6) })),
      ),
      run(waiting(preparing()), job(actions.markMissed({ at: at(21) }))),
      run(waiting(preparing()), alice(actions.withdraw({ at: at(6) }))),
      run(
        asked(submitted(), "pkg-submit"),
        alice(
          actions.recordResult({ funded: true, decidedOn: at(30), points: [] }),
        ),
      ),
    ];
    for (const document of closed) {
      expect(requests(document)).toEqual([null, null, null]);
    }
    // A go keeps them: the application stays open.
    const go = run(
      asked(considering()),
      alice(actions.decide({ go: true, reason: "A good fit.", at: at(6) })),
    );
    expect(requests(go)).toEqual([at(5), null, at(5)]);
  });
});

/** Operations only a listed person does. A decider is a listed person. */
const personOnly: [string, AnyAction][] = [
  [
    "setApplicant",
    actions.setApplicant({ companyId: "company-2", role: "LEAD" }),
  ],
  ["setDecideBy", actions.setDecideBy({ decideBy: at(5) })],
  ["requestMatch", actions.requestMatch({ requestedAt: at(5) })],
  ["requestRefresh", actions.requestRefresh({ at: at(5) })],
  [
    "judgeCondition",
    actions.judgeCondition({
      id: "j-9",
      conditionId: "c1",
      outcome: "NOT_KNOWN",
      why: "No record.",
      sources: [],
    }),
  ],
  ["confirmReading", actions.confirmReading({ callVersion: 1, at: at(5) })],
  ["explainMissed", actions.explainMissed({ why: "Decided too late." })],
  ["setBrief", actions.setBrief(brief)],
  ["confirmBrief", actions.confirmBrief()],
  [
    "setExtraItem",
    actions.setExtraItem({
      id: "extra-1",
      from: "FUNDER",
      text: "A signed statement.",
      kind: "DECLARATION",
      mandatory: true,
      rowId: "row-extra-1",
    }),
  ],
  ["removeExtraItem", actions.removeExtraItem({ id: "extra-1" })],
  ["requestDraft", actions.requestDraft({ at: at(5) })],
  [
    "answerQuestion",
    actions.answerQuestion({ rowId: "row-r1", answer: "Yes." }),
  ],
  [
    "writeRow",
    actions.writeRow({
      rowId: "row-r1",
      statements: [statement("s-9")],
      evidenceIds: [],
    }),
  ],
  ["confirmRow", actions.confirmRow({ rowId: "row-r1" })],
  ["reopenRow", actions.reopenRow({ rowId: "row-r1" })],
  ["skipRow", actions.skipRow({ rowId: "row-r2" })],
  ["assignRow", actions.assignRow({ rowId: "row-r1", ownerId: "person-1" })],
  [
    "setBudgetLine",
    actions.setBudgetLine({
      id: "line-1",
      category: "Staff",
      description: "Two developers",
      amount: 1000,
      eligible: true,
    }),
  ],
  ["removeBudgetLine", actions.removeBudgetLine({ id: "line-1" })],
  ["setRequested", actions.setRequested({ requested: 500 })],
  [
    "requestReview",
    actions.requestReview({ packageId: "pkg-review", at: at(5) }),
  ],
  ["closeFinding", actions.closeFinding({ id: "f-1", dismissed: false })],
  ["addPackage", actions.addPackage(pack("pkg-9", "REVIEW"))],
  ["recordRequest", actions.recordRequest(request("request-9", ["row-r1"]))],
  [
    "correctRequest",
    actions.correctRequest({ id: "request-1", text: "Please send it again." }),
  ],
  ["removeRequest", actions.removeRequest({ id: "request-1" })],
  [
    "markRequestAnswered",
    actions.markRequestAnswered({
      id: "request-1",
      answeredAt: at(23),
      packageId: "pkg-review",
    }),
  ],
  ["rejectProposedResult", actions.rejectProposedResult()],
  ["setKeepFilesUntil", actions.setKeepFilesUntil({ date: at(30) })],
  ["setLesson", actions.setLesson({ id: "lesson-1", text: "Start earlier." })],
  ["removeLesson", actions.removeLesson({ id: "lesson-1" })],
  [
    "approveWriteBack",
    actions.approveWriteBack({
      title: "Earlier call: funded",
      header: "Outcome: funded",
      parts: [{ kind: "DECISION", heading: "Decision", text: "Funded." }],
      at: at(31),
    }),
  ],
];

/** Operations only a person who may decide does. */
const deciderOnly: [string, AnyAction][] = [
  ["setPeople", actions.setPeople({ people })],
  ["setAiRule", actions.setAiRule({ rule: "ALLOWED" })],
  ["setAiRule", actions.setAiRule({ rule: "DISCLOSE" })],
  ["setAiRule", actions.setAiRule({ rule: "NOT_STATED" })],
  ["decide", actions.decide({ go: false, reason: "No time.", at: at(5) })],
  [
    "markSubmitted",
    actions.markSubmitted({ packageId: "pkg-review", at: at(5) }),
  ],
  ["undoSubmission", actions.undoSubmission()],
  ["withdraw", actions.withdraw({ at: at(5) })],
  [
    "recordResult",
    actions.recordResult({ funded: true, decidedOn: at(30), points: [] }),
  ],
  ["undoResult", actions.undoResult()],
];

/** Operations a job does. Match results also require a signature outside the people list. */
const forJobs = [
  "setCall",
  "finishRefresh",
  "claimMatch",
  "setMatch",
  "matchFailed",
  "proposeJudgements",
  "markMissed",
  "syncCall",
  "draftRow",
  "finishDraft",
  "recordChecks",
  "recordReview",
  "finishReview",
  "logAiUse",
  "proposeResult",
  "recordWriteBackSent",
  "recordWriteBackFailed",
];

const platform = [
  "setName",
  "setPreferredEditor",
  "setSlug",
  "undo",
  "redo",
  "noop",
];

const everyStage = stages.map((stage) => [stage, inStage[stage]] as const);

describe("Only a person can make a person's decision", () => {
  it("sorts every operation into person, decider or job", () => {
    const sorted = new Set([
      ...personOnly.map(([name]) => name),
      ...deciderOnly.map(([name]) => name),
      ...forJobs,
    ]);
    const declared = Object.keys(actions).filter(
      (name) => !platform.includes(name),
    );
    expect([...sorted].sort()).toStrictEqual(declared.sort());
    expect(declared).toHaveLength(58);
  });

  describe.each([...personOnly, ...deciderOnly])("%s", (_name, action) => {
    it.each(everyStage)(
      "is refused in %s when unsigned, from a job or from someone not listed",
      (_stage, document) => {
        refused(document(), action, NotAllowed);
        refused(document(), job(action), NotAllowed);
        refused(document(), carol(action), NotAllowed);
      },
    );
  });

  it.each(deciderOnly)(
    "%s is refused from a listed person who may not decide",
    (_name, action) => {
      for (const [, document] of everyStage) {
        refused(document(), bob(action), NotAllowed);
      }
    },
  );

  it("lets the listed people through the signer check", () => {
    const allowed = (document: Doc) => !NotAllowed.is(last(document));
    for (const [, document] of everyStage) {
      for (const [, action] of personOnly) {
        expect(allowed(reducer(document(), bob(action)))).toBe(true);
        expect(allowed(reducer(document(), alice(action)))).toBe(true);
      }
      for (const [, action] of deciderOnly) {
        expect(allowed(reducer(document(), alice(action)))).toBe(true);
      }
    }
  });

  it("matches the signer's address whatever its letter case", () => {
    const shouting = people[1].address.toUpperCase().replace("0X", "0x");
    const document = run(
      preparing(),
      signed(actions.requestRefresh({ at: at(5) }), shouting),
    );
    expect(document.state.global.refreshAskedAt).toBe(at(5));
  });

  it("records who acted from the signer, not from the input", () => {
    const document = run(
      submitted(
        ready(
          run(
            preparing(),
            bob(actions.setBrief(brief)),
            bob(actions.confirmBrief()),
          ),
        ),
      ),
      alice(
        actions.recordResult({ funded: true, decidedOn: at(30), points: [] }),
      ),
    );
    const state = document.state.global;
    expect(state.readingCheck?.by).toBe(people[1].address);
    expect(state.decision?.by).toBe(people[0].address);
    expect(state.brief?.confirmedBy).toBe(people[1].address);
    expect(state.submission?.by).toBe(people[0].address);
    expect(state.result?.by).toBe(people[0].address);
  });
});

/** How many things in the application are marked as a model's. */
function modelMarks(document: Doc): number {
  const state = document.state.global;
  return (
    state.rows
      .flatMap((row) => row.statements)
      .filter((each) => each.madeBy === "MODEL").length +
    state.rows.filter((row) => row.question !== null).length +
    state.judgements.filter((each) => each.madeBy === "MODEL").length +
    state.findings.filter((each) => each.from === "MODEL").length
  );
}

const draft = job(
  actions.draftRow({
    rowId: "row-r1",
    statements: [statement("s-1"), statement("s-2")],
    evidenceIds: ["evidence-1"],
  }),
);
const ask = job(
  actions.draftRow({
    rowId: "row-r2",
    statements: [],
    evidenceIds: [],
    question: "How many people work on it?",
  }),
);
const judgeByModel = job(
  actions.proposeJudgements({
    judgements: [
      {
        id: "j-1",
        conditionId: "c1",
        outcome: "MET",
        why: "The register says so.",
        sources: [source],
        byModel: true,
      },
    ],
  }),
);
const judgeByCode = job(
  actions.proposeJudgements({
    judgements: [
      {
        id: "j-2",
        conditionId: "c2",
        outcome: "NOT_MET",
        why: "Registered too early.",
        sources: [source],
        byModel: false,
      },
    ],
  }),
);
const review = job(
  actions.recordReview({
    findings: [{ id: "f-model", check: "clarity", text: "The aim is vague." }],
    notReviewed: ["evidence-2"],
  }),
);

describe("A ban on AI can't be bypassed", () => {
  describe.each(["NOT_STATED", "BANNED"] as const)("under %s", (rule) => {
    const ruled = (document: Doc) =>
      run(
        document,
        bob(actions.setBrief(brief)),
        bob(actions.confirmBrief()),
        bob(actions.addPackage(pack("pkg-2", "REVIEW"))),
        alice(actions.setAiRule({ rule })),
      );

    it("no operation puts a model's text into the application", () => {
      const document = ruled(preparing());
      const routes: AnyAction[] = [
        draft,
        ask,
        review,
        bob(actions.requestDraft({ at: at(6) })),
        bob(actions.requestReview({ packageId: "pkg-2", at: at(6) })),
      ];
      for (const route of routes) refused(document, route, AiNotAllowed);
      expect(modelMarks(document)).toBe(0);
    });

    it("a model judges a condition only where AI isn't banned", () => {
      const document = ruled(preparing());
      const mixed = job(
        actions.proposeJudgements({
          judgements: [
            ...judgeByCode.input.judgements,
            ...judgeByModel.input.judgements,
          ],
        }),
      );
      if (rule === "BANNED") {
        refused(document, judgeByModel, AiNotAllowed);
        refused(document, mixed, AiNotAllowed);
        expect(modelMarks(document)).toBe(0);
      } else {
        // Judging helps choose a call, before anyone allows drafting. A later ban removes it.
        const judged = run(document, judgeByModel);
        expect(judged.state.global.judgements[0].madeBy).toBe("MODEL");
        const banned = run(judged, job(actions.setAiRule({ rule: "BANNED" })));
        expect(modelMarks(banned)).toBe(0);
      }
    });

    it("stores what a person writes as the person's, and still runs coded work", () => {
      const document = run(
        ruled(preparing()),
        bob(
          actions.writeRow({
            rowId: "row-r1",
            statements: [statement("s-1")],
            evidenceIds: [],
          }),
        ),
        judgeByCode,
        job(
          actions.recordChecks({
            findings: [
              {
                id: "f-code",
                check: "length",
                blocks: true,
                text: "Too long.",
              },
            ],
            at: at(7),
          }),
        ),
      );
      expect(modelMarks(document)).toBe(0);
      expect(rowOf(document, "row-r1").statements[0].madeBy).toBe("PERSON");
      expect(document.state.global.judgements[0].madeBy).toBe("CODE");
      expect(document.state.global.findings[0].from).toBe("CODE");
    });

    it("refuses a draft while answering a request too", () => {
      const document = run(answering(), alice(actions.setAiRule({ rule })));
      refused(document, draft, AiNotAllowed);
      refused(document, review, AiNotAllowed);
    });
  });

  it("removes everything a model wrote when the ban comes before submission", () => {
    const before = run(
      drafting(),
      draft,
      ask,
      bob(
        actions.writeRow({
          rowId: "row-r1",
          statements: [
            statement("s-1", "A person reworded this."),
            statement("s-2"),
            statement("s-3", "A person added this."),
          ],
          evidenceIds: ["evidence-1"],
        }),
      ),
      bob(actions.confirmRow({ rowId: "row-r1" })),
      judgeByModel,
      judgeByCode,
      bob(
        actions.judgeCondition({
          id: "j-3",
          conditionId: "c3",
          outcome: "TO_DECLARE",
          why: "The signer declares it.",
          sources: [],
        }),
      ),
      review,
      job(
        actions.recordChecks({
          findings: [
            { id: "f-code", check: "length", blocks: false, text: "Long." },
          ],
          at: at(7),
        }),
      ),
      job(
        actions.logAiUse({
          id: "use-1",
          at: at(6),
          model: "model-a",
          purpose: "DRAFT",
          rowId: "row-r1",
        }),
      ),
    );
    expect(
      rowOf(before, "row-r1").statements.map((each) => each.madeBy),
    ).toStrictEqual(["MODEL", "MODEL", "PERSON"]);
    expect(
      rowOf(before, "row-r1").statements.map((each) => each.edited),
    ).toStrictEqual([true, true, false]);
    expect(modelMarks(before)).toBe(5);

    const banned = run(before, job(actions.setAiRule({ rule: "BANNED" })));
    const state = banned.state.global;
    // A model's statement a person edited holds the person's words now. It
    // stays, still marked as the model's, so the coded check blocks the
    // final package while the funder bans AI.
    expect(modelMarks(banned)).toBe(2);
    expect(
      rowOf(banned, "row-r1").statements.map((each) => [each.id, each.madeBy]),
    ).toStrictEqual([
      ["s-1", "MODEL"],
      ["s-2", "MODEL"],
      ["s-3", "PERSON"],
    ]);
    expect(rowOf(banned, "row-r1").state).toBe("CONFIRMED");
    expect(rowOf(banned, "row-r1").evidenceIds).toStrictEqual(["evidence-1"]);
    expect(rowOf(banned, "row-r2").state).toBe("OPEN");
    expect(rowOf(banned, "row-r2").question).toBeNull();
    expect(state.judgements.map((each) => each.madeBy)).toStrictEqual([
      "CODE",
      "PERSON",
    ]);
    expect(state.findings.map((each) => each.id)).toStrictEqual(["f-code"]);
    expect(state.notReviewed).toStrictEqual([]);
    expect(state.checkedAt).toBeNull();
    expect(state.aiUses).toHaveLength(1);
  });

  it("removes a model's statement nobody edited, from a confirmed row too, and reopens the row", () => {
    const confirmed = run(
      drafting(),
      draft,
      bob(actions.confirmRow({ rowId: "row-r1" })),
    );
    const banned = run(confirmed, actions.setAiRule({ rule: "BANNED" }));
    expect(rowOf(banned, "row-r1")).toMatchObject({
      state: "OPEN",
      statements: [],
      evidenceIds: ["evidence-1"],
    });
    expect(modelMarks(banned)).toBe(0);
  });

  it("leaves a skipped row skipped, and the checks alone when no row held a model's text", () => {
    const skipped = run(
      drafting(),
      ask,
      bob(actions.skipRow({ rowId: "row-r2" })),
      job(actions.recordChecks({ findings: [], at: at(7) })),
    );
    const banned = run(skipped, actions.setAiRule({ rule: "BANNED" }));
    expect(rowOf(banned, "row-r2").state).toBe("NOT_NEEDED");
    expect(rowOf(banned, "row-r2").question).toBeNull();
    expect(banned.state.global.checkedAt).toBeNull();

    const clean = run(
      preparing(),
      job(actions.recordChecks({ findings: [], at: at(7) })),
      actions.setAiRule({ rule: "BANNED" }),
    );
    expect(clean.state.global.checkedAt).toBe(at(7));
    expect(clean.state.global.packages[0].outdated).toBe(false);
  });

  it("leaves what was sent as it is, and cleans the rows of an open request", () => {
    const sent = submitted(
      run(
        drafting(),
        draft,
        bob(actions.confirmRow({ rowId: "row-r1" })),
        bob(actions.skipRow({ rowId: "row-r2" })),
        judgeByModel,
        job(actions.recordChecks({ findings: [], at: at(9) })),
      ),
    );
    const bannedLate = run(sent, job(actions.setAiRule({ rule: "BANNED" })));
    expect(modelMarks(bannedLate)).toBe(3);
    expect(rowOf(bannedLate, "row-r1").state).toBe("CONFIRMED");

    const asked = run(
      bannedLate,
      bob(actions.recordRequest(request("request-1", ["row-r1"]))),
    );
    expect(rowOf(asked, "row-r1").statements).toStrictEqual([]);
    expect(rowOf(asked, "row-r1").state).toBe("OPEN");
    expect(asked.state.global.judgements).toHaveLength(1);

    const bannedWhileAnswering = run(
      sent,
      bob(actions.recordRequest(request("request-1", ["row-r2"]))),
      bob(actions.reopenRow({ rowId: "row-r2" })),
      ask,
      job(actions.setAiRule({ rule: "BANNED" })),
    );
    expect(rowOf(bannedWhileAnswering, "row-r2").question).toBeNull();
    expect(rowOf(bannedWhileAnswering, "row-r2").state).toBe("OPEN");
    expect(rowOf(bannedWhileAnswering, "row-r1").statements).toHaveLength(2);

    const undone = run(bannedLate, alice(actions.undoSubmission()));
    expect(modelMarks(undone)).toBe(0);
    expect(rowOf(undone, "row-r1").state).toBe("OPEN");
  });

  /** Submitted with a model's draft in `row-r1`, confirmed by a person. */
  const sentWithDraft = () =>
    submitted(
      run(
        drafting(),
        draft,
        bob(actions.confirmRow({ rowId: "row-r1" })),
        bob(actions.skipRow({ rowId: "row-r2" })),
        job(actions.recordChecks({ findings: [], at: at(9) })),
      ),
    );

  it("cleans a row that a corrected request newly names", () => {
    const asked = run(
      sentWithDraft(),
      job(actions.setAiRule({ rule: "BANNED" })),
      bob(actions.recordRequest(request("request-1", ["row-r2"]))),
    );
    expect(rowOf(asked, "row-r1").statements).toHaveLength(2);

    const corrected = run(
      asked,
      bob(actions.correctRequest({ id: "request-1", rowIds: ["row-r1"] })),
    );
    expect(rowOf(corrected, "row-r1").statements).toStrictEqual([]);
    expect(rowOf(corrected, "row-r1").state).toBe("OPEN");
    expect(modelMarks(corrected)).toBe(0);
  });

  it("cleans the rows of an open request when a result is undone after a ban", () => {
    const bannedOnceDecided = (document: Doc) =>
      run(
        document,
        alice(
          actions.recordResult({ funded: true, decidedOn: at(30), points: [] }),
        ),
        job(actions.setAiRule({ rule: "BANNED" })),
      );

    const decidedWhileAnswering = bannedOnceDecided(
      run(
        sentWithDraft(),
        bob(actions.recordRequest(request("request-1", ["row-r1"]))),
      ),
    );
    expect(rowOf(decidedWhileAnswering, "row-r1").statements).toHaveLength(2);
    const answeringAgain = run(
      decidedWhileAnswering,
      alice(actions.undoResult()),
    );
    expect(answeringAgain.state.global.stage).toBe("ANSWERING");
    expect(rowOf(answeringAgain, "row-r1").statements).toStrictEqual([]);
    expect(rowOf(answeringAgain, "row-r1").state).toBe("OPEN");

    const submittedAgain = run(
      bannedOnceDecided(sentWithDraft()),
      alice(actions.undoResult()),
    );
    expect(submittedAgain.state.global.stage).toBe("SUBMITTED");
    expect(rowOf(submittedAgain, "row-r1").statements).toHaveLength(2);
    expect(rowOf(submittedAgain, "row-r1").state).toBe("CONFIRMED");
  });
});

describe("A person's work wins", () => {
  it("a job can't change a confirmed row", () => {
    const confirmed = run(
      drafting(),
      draft,
      bob(actions.confirmRow({ rowId: "row-r1" })),
    );
    refused(confirmed, draft, HeldByPerson);
  });

  it("a job can't change a row holding a statement a person wrote or edited", () => {
    const written = run(
      drafting(),
      bob(
        actions.writeRow({
          rowId: "row-r1",
          statements: [statement("s-9")],
          evidenceIds: [],
        }),
      ),
    );
    refused(written, draft, HeldByPerson);
    const edited = run(
      drafting(),
      draft,
      bob(
        actions.writeRow({
          rowId: "row-r1",
          statements: [statement("s-1", "Reworded.")],
          evidenceIds: [],
        }),
      ),
    );
    expect(rowOf(edited, "row-r1").statements[0].madeBy).toBe("MODEL");
    refused(edited, draft, HeldByPerson);
  });

  it("a job can't change a person's judgement", () => {
    const judged = run(
      drafting(),
      bob(
        actions.judgeCondition({
          id: "j-9",
          conditionId: "c1",
          outcome: "NOT_MET",
          why: "We are too large.",
          sources: [{ kind: "PERSON", seenAt: at(4) }],
        }),
      ),
    );
    refused(judged, judgeByModel, HeldByPerson);
    refused(
      judged,
      job(
        actions.proposeJudgements({
          judgements: [
            ...judgeByCode.input.judgements,
            {
              ...judgeByCode.input.judgements[0],
              id: "j-8",
              conditionId: "c1",
            },
          ],
        }),
      ),
      HeldByPerson,
    );
  });

  it("only a changed call reopens a confirmed row and removes a person's judgement", () => {
    const held = run(
      drafting(),
      bob(
        actions.writeRow({
          rowId: "row-r1",
          statements: [statement("s-9")],
          evidenceIds: [],
        }),
      ),
      bob(actions.confirmRow({ rowId: "row-r1" })),
      bob(
        actions.judgeCondition({
          id: "j-9",
          conditionId: "c1",
          outcome: "NOT_KNOWN",
          why: "No record.",
          sources: [],
        }),
      ),
    );
    const same = run(
      held,
      job(
        actions.syncCall({
          callVersion: 1,
          requirements: [requirement("r1", true), requirement("r2", false)],
          conditions: [condition("c1"), condition("c2")],
        }),
      ),
    );
    expect(rowOf(same, "row-r1").state).toBe("CONFIRMED");
    expect(same.state.global.judgements).toHaveLength(1);

    const changed = run(
      held,
      job(
        actions.syncCall({
          callVersion: 2,
          requirements: [requirement("r1", true, 2), requirement("r2", false)],
          conditions: [condition("c1", 2), condition("c2")],
        }),
      ),
    );
    expect(rowOf(changed, "row-r1").state).toBe("OPEN");
    expect(rowOf(changed, "row-r1").statements).toHaveLength(1);
    expect(changed.state.global.judgements).toStrictEqual([]);
  });
});

describe("A go needs a checked reading of the current call version", () => {
  const go = alice(
    actions.decide({ go: true, reason: "A good fit.", at: at(5) }),
  );
  const version2 = job(
    actions.syncCall({
      callVersion: 2,
      requirements: [requirement("r1", true), requirement("r2", false)],
      conditions: [condition("c1"), condition("c2")],
    }),
  );

  it("refuses a go when nobody checked the reading", () => {
    const unchecked = run(
      utils.createDocument(),
      job(
        actions.setCall({
          callId: "call-1",
          companyId: "company-1",
          role: "ALONE",
          people,
        }),
      ),
      version2,
    );
    refused(unchecked, go, ReadingNotChecked);
  });

  it("refuses a go when the call changed after the check", () => {
    const stale = run(considering(), version2);
    expect(stale.state.global.readingCheck).toBeNull();
    refused(stale, go, ReadingNotChecked);
    const older = run(
      stale,
      bob(actions.confirmReading({ callVersion: 1, at: at(4) })),
    );
    refused(older, go, ReadingNotChecked);
  });

  it("accepts a go once the current version is checked", () => {
    const document = run(
      considering(),
      version2,
      bob(actions.confirmReading({ callVersion: 2, at: at(4) })),
      go,
    );
    expect(document.state.global.stage).toBe("PREPARING");
    expect(document.state.global.decision).toStrictEqual({
      go: true,
      reason: "A good fit.",
      by: people[0].address,
      at: at(5),
    });
  });
});
