import { describe, expect, it } from "vitest";
import {
  AiNotAllowed,
  HeldByPerson,
  NoSource,
  ReadingNotChecked,
  ReasonRequired,
  WrongStage,
} from "../errors.js";
import {
  actions,
  alice,
  answering,
  at,
  bob,
  considering,
  decided,
  job,
  missed,
  noGo,
  people,
  preparing,
  refused,
  run,
  source,
  started,
  submitted,
  withdrawn,
} from "./fixtures.js";

const proposed = (
  id: string,
  conditionId: string,
  byModel: boolean,
  outcome: "MET" | "NOT_MET" | "NOT_KNOWN" | "TO_DECLARE" = "MET",
  sources = [source],
) => ({ id, conditionId, outcome, why: `Why ${id}.`, sources, byModel });

const propose = (...judgements: ReturnType<typeof proposed>[]) =>
  job(actions.proposeJudgements({ judgements }));

describe("Grant Application v1 judging: refresh", () => {
  it("shows a refresh as running until the job finishes", () => {
    for (const document of [
      considering(),
      preparing(),
      submitted(),
      answering(),
    ]) {
      const asked = run(document, bob(actions.requestRefresh({ at: at(6) })));
      expect(asked.state.global.refreshAskedAt).toBe(at(6));
      const done = run(asked, job(actions.finishRefresh({})));
      expect(done.state.global.refreshAskedAt).toBeNull();
    }
  });

  it("ends only the request it answers, so a click during a run stays open", () => {
    const asked = run(preparing(), bob(actions.requestRefresh({ at: at(6) })));
    const again = run(asked, bob(actions.requestRefresh({ at: at(7) })));
    const end = (askedAt: string) => job(actions.finishRefresh({ askedAt }));
    expect(run(again, end(at(6))).state.global.refreshAskedAt).toBe(at(7));
    expect(run(asked, end(at(6))).state.global.refreshAskedAt).toBeNull();
    expect(run(preparing(), end(at(6))).state.global.refreshAskedAt).toBeNull();
  });

  it("does not refresh a closed application", () => {
    for (const document of [noGo(), missed(), decided(), withdrawn()]) {
      refused(document, bob(actions.requestRefresh({ at: at(6) })), WrongStage);
    }
  });
});

describe("Grant Application v1 judging: proposeJudgements", () => {
  it("stores code's judgements whatever the AI rule", () => {
    const document = run(
      started(),
      propose(
        proposed("j-1", "c1", false),
        proposed("j-2", "c2", false, "NOT_KNOWN", []),
      ),
    );
    expect(document.state.global.judgements).toStrictEqual([
      {
        id: "j-1",
        conditionId: "c1",
        outcome: "MET",
        madeBy: "CODE",
        why: "Why j-1.",
        sources: [
          {
            kind: "EVIDENCE",
            documentId: "evidence-1",
            fileId: null,
            url: null,
            page: null,
            quote: null,
            seenAt: at(1),
          },
        ],
      },
      {
        id: "j-2",
        conditionId: "c2",
        outcome: "NOT_KNOWN",
        madeBy: "CODE",
        why: "Why j-2.",
        sources: [],
      },
    ]);
  });

  it("stores a model's judgement unless the funder bans AI", () => {
    const notStated = run(started(), propose(proposed("j-1", "c1", true)));
    expect(notStated.state.global.aiRule).toBe("NOT_STATED");
    expect(notStated.state.global.judgements[0].madeBy).toBe("MODEL");
    for (const rule of ["ALLOWED", "DISCLOSE"] as const) {
      const document = run(
        started(),
        alice(actions.setAiRule({ rule })),
        propose(proposed("j-1", "c1", true)),
      );
      expect(document.state.global.judgements[0].madeBy).toBe("MODEL");
    }
    refused(
      run(started(), alice(actions.setAiRule({ rule: "BANNED" }))),
      propose(proposed("j-1", "c1", true)),
      AiNotAllowed,
    );
  });

  it("keeps one judgement for each condition, the latest", () => {
    const document = run(
      started(),
      alice(actions.setAiRule({ rule: "ALLOWED" })),
      propose(proposed("j-1", "c1", true), proposed("j-2", "c2", false)),
      propose(proposed("j-3", "c1", false, "NOT_MET")),
    );
    expect(
      document.state.global.judgements.map((each) => [each.id, each.madeBy]),
    ).toStrictEqual([
      ["j-2", "CODE"],
      ["j-3", "CODE"],
    ]);
  });

  it("needs a source for met and not met", () => {
    refused(
      started(),
      propose(proposed("j-1", "c1", false, "MET", [])),
      NoSource,
    );
    refused(
      started(),
      propose(proposed("j-1", "c1", false, "NOT_MET", [])),
      NoSource,
    );
    run(started(), propose(proposed("j-1", "c1", false, "TO_DECLARE", [])));
  });

  it("refuses the whole action when a person judged one of the conditions", () => {
    const judged = run(
      started(),
      bob(
        actions.judgeCondition({
          id: "j-9",
          conditionId: "c2",
          outcome: "TO_DECLARE",
          why: "The signer declares it.",
          sources: [],
        }),
      ),
    );
    refused(
      judged,
      propose(proposed("j-1", "c1", false), proposed("j-2", "c2", false)),
      HeldByPerson,
    );
  });
});

describe("Grant Application v1 judging: judgeCondition", () => {
  it("stores a person's judgement in place of any earlier one", () => {
    const document = run(
      started(),
      propose(proposed("j-1", "c1", false)),
      bob(
        actions.judgeCondition({
          id: "j-2",
          conditionId: "c1",
          outcome: "NOT_MET",
          why: "The register is out of date.",
          sources: [{ kind: "PERSON", quote: "I checked.", seenAt: at(4) }],
        }),
      ),
    );
    expect(document.state.global.judgements).toHaveLength(1);
    expect(document.state.global.judgements[0]).toMatchObject({
      id: "j-2",
      outcome: "NOT_MET",
      madeBy: "PERSON",
    });
    expect(document.state.global.judgements[0].sources[0].quote).toBe(
      "I checked.",
    );
  });

  it("ends the mark a call change left on the condition, and a job's judgement doesn't", () => {
    const changed = run(
      considering(),
      job(
        actions.syncCall({
          callVersion: 2,
          requirements: [],
          conditions: [
            { id: "c1", gone: false, changedIn: 2 },
            { id: "c2", gone: false, changedIn: 2 },
          ],
        }),
      ),
      propose(proposed("j-1", "c2", false)),
    );
    const document = run(
      changed,
      bob(
        actions.judgeCondition({
          id: "j-2",
          conditionId: "c1",
          outcome: "NOT_KNOWN",
          why: "No record yet.",
          sources: [],
        }),
      ),
    );
    expect(document.state.global.changedByCall).toStrictEqual([
      { itemId: "c2", changedIn: 2 },
    ]);
  });

  it("needs a source for met and not met", () => {
    for (const outcome of ["MET", "NOT_MET"] as const) {
      refused(
        started(),
        bob(
          actions.judgeCondition({
            id: "j-2",
            conditionId: "c1",
            outcome,
            why: "I think so.",
            sources: [],
          }),
        ),
        NoSource,
      );
    }
  });
});

describe("Grant Application v1 judging: confirmReading and decide", () => {
  it("records who checked which version of the call", () => {
    const document = run(
      started(),
      bob(actions.confirmReading({ callVersion: 3, at: at(4) })),
    );
    expect(document.state.global.readingCheck).toStrictEqual({
      callVersion: 3,
      by: people[1].address,
      at: at(4),
    });
  });

  it("records a go and starts the preparing", () => {
    const state = preparing().state.global;
    expect(state.stage).toBe("PREPARING");
    expect(state.closedOn).toBeNull();
    expect(state.decision).toStrictEqual({
      go: true,
      reason: "A good fit.",
      by: people[0].address,
      at: at(3),
    });
  });

  it("records a no-go and closes the application, from preparing too", () => {
    const fromPreparing = run(
      preparing(),
      alice(
        actions.decide({
          go: false,
          reason: "We lost the partner.",
          at: at(8),
        }),
      ),
    );
    expect(fromPreparing.state.global.stage).toBe("NO_GO");
    expect(fromPreparing.state.global.closedOn).toBe(at(8, 0));
    expect(fromPreparing.state.global.decision?.go).toBe(false);
  });

  it("closes on the day the person names, stored as midnight UTC", () => {
    // 23:30 UTC is already the next day where the team is.
    const lateEvening = run(
      preparing(),
      alice(
        actions.decide({
          go: false,
          reason: "We lost the partner.",
          at: "2026-03-08T23:30:00.000Z",
          closedOn: at(9, 5),
        }),
      ),
    );
    expect(lateEvening.state.global.closedOn).toBe(at(9, 0));
    expect(lateEvening.state.global.decision?.at).toBe(
      "2026-03-08T23:30:00.000Z",
    );
  });

  it("needs a reason either way", () => {
    for (const go of [true, false]) {
      refused(
        considering(),
        alice(actions.decide({ go, reason: "  ", at: at(5) })),
        ReasonRequired,
      );
    }
  });

  it("needs a checked reading for a go, not for a no-go", () => {
    const go = alice(
      actions.decide({ go: true, reason: "A good fit.", at: at(5) }),
    );
    refused(started(), go, ReadingNotChecked);
    const noGoUnchecked = run(
      started(),
      alice(actions.decide({ go: false, reason: "Not for us.", at: at(5) })),
    );
    expect(noGoUnchecked.state.global.stage).toBe("NO_GO");
  });

  it("refuses a go while preparing and a no-go after a no-go", () => {
    refused(
      preparing(),
      alice(actions.decide({ go: true, reason: "Again.", at: at(5) })),
      WrongStage,
    );
    refused(
      noGo(),
      alice(actions.decide({ go: false, reason: "Again.", at: at(5) })),
      WrongStage,
    );
  });
});

describe("Grant Application v1 judging: missed deadlines", () => {
  it("marks an application missed and closes it", () => {
    const document = run(preparing(), job(actions.markMissed({ at: at(21) })));
    expect(document.state.global.stage).toBe("MISSED");
    expect(document.state.global.closedOn).toBe(at(21, 0));
  });

  it("does not mark a submitted or closed application missed", () => {
    for (const document of [submitted(), noGo(), missed()]) {
      refused(document, job(actions.markMissed({ at: at(21) })), WrongStage);
    }
  });

  it("stores why the deadline was missed", () => {
    const document = run(
      missed(),
      bob(actions.explainMissed({ why: "The decision came too late." })),
    );
    expect(document.state.global.missedWhy).toBe("The decision came too late.");
  });

  it("needs a reason, and a missed application", () => {
    refused(missed(), bob(actions.explainMissed({ why: "" })), ReasonRequired);
    refused(
      preparing(),
      bob(actions.explainMissed({ why: "Too late." })),
      WrongStage,
    );
  });
});
