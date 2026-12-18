import { describe, expect, it } from "vitest";
import { ALICE, BOB } from "../../../../tests/support/signed.js";
import {
  NotAllowed,
  NothingApproved,
  NothingIncluded,
  PartNotAllowed,
  WriteBackChanged,
  WriteBackSent,
  WrongStage,
} from "../errors.js";
import {
  actions,
  alice,
  at,
  bob,
  brief,
  carol,
  decided,
  drafting,
  job,
  preparing,
  ready,
  refused,
  run,
  statement,
  submitted,
  type Doc,
} from "./fixtures.js";

const later = (day: number) =>
  `2026-04-${String(day).padStart(2, "0")}T09:00:00.000Z`;

/**
 * Decided and funded, with a confirmed brief, a confirmed row `row-r1` a
 * model drafted, a skipped row `row-r2` and a lesson `lesson-1`.
 */
function decidedWithAi(): Doc {
  const drafted = run(
    drafting(),
    job(
      actions.draftRow({
        rowId: "row-r1",
        statements: [statement("s-1", "We cut waste by a third.")],
        evidenceIds: [],
      }),
    ),
    bob(actions.confirmRow({ rowId: "row-r1" })),
    bob(actions.skipRow({ rowId: "row-r2" })),
    job(actions.recordChecks({ findings: [], at: at(9) })),
  );
  return run(
    submitted(drafted),
    alice(
      actions.recordResult({
        funded: true,
        decidedOn: at(30),
        total: 82,
        points: [],
      }),
    ),
    bob(actions.setLesson({ id: "lesson-1", text: "Name the pilot site." })),
  );
}

const parts = {
  brief: { kind: "BRIEF" as const, heading: "Brief", text: "Name: Project" },
  row: {
    kind: "ROW" as const,
    fromId: "row-r1",
    heading: "1 Item",
    text: "[Written by AI] We cut waste by a third.",
  },
  decision: { kind: "DECISION" as const, heading: "Decision", text: "Funded." },
  lesson: {
    kind: "LESSON" as const,
    fromId: "lesson-1",
    heading: "Lesson",
    text: "Name the pilot site.",
  },
};

const approve = (
  list: (typeof parts)[keyof typeof parts][] = Object.values(parts),
  when = later(1),
) =>
  actions.approveWriteBack({
    title: "Clean Harbour Call: funded, 82 points",
    header: "Outcome: funded",
    parts: list,
    at: when,
  });

const sent = (askedAt?: string) =>
  job(
    actions.recordWriteBackSent({
      sourceId: "vault-source-1",
      at: later(2),
      askedAt,
    }),
  );

const failed = (askedAt?: string) =>
  job(
    actions.recordWriteBackFailed({
      problem: "The vault couldn't be reached.",
      at: later(2),
      askedAt,
    }),
  );

describe("Grant Application v1 give-back: a person approves", () => {
  it("keeps the parts as approved, who approved and when, and asks for the send", () => {
    const document = run(decidedWithAi(), bob(approve()));
    const state = document.state.global;
    expect(state.writeBack).toStrictEqual({
      title: "Clean Harbour Call: funded, 82 points",
      header: "Outcome: funded",
      parts: [
        { ...parts.brief, fromId: null, byAi: false },
        { ...parts.row, byAi: true },
        { ...parts.decision, fromId: null, byAi: false },
        { ...parts.lesson, byAi: false },
      ],
      approvedBy: BOB,
      approvedAt: later(1),
      sourceId: null,
      sentAt: null,
      failed: null,
    });
    expect(state.writeBackAskedAt).toBe(later(1));
  });

  it("marks a row a person wrote as not AI's, whatever the text says", () => {
    const document = run(
      decided(),
      alice(approve([{ ...parts.row, text: "Statement s-1." }])),
    );
    expect(document.state.global.writeBack?.parts[0].byAi).toBe(false);
    expect(document.state.global.writeBack?.approvedBy).toBe(ALICE);
  });

  it("is refused unsigned, from the server and from someone not listed", () => {
    refused(decidedWithAi(), approve(), NotAllowed);
    refused(decidedWithAi(), job(approve()), NotAllowed);
    refused(decidedWithAi(), carol(approve()), NotAllowed);
  });

  it("is refused before a result is recorded", () => {
    refused(preparing(), bob(approve([parts.decision])), WrongStage);
    refused(submitted(), bob(approve([parts.decision])), WrongStage);
  });

  it("is refused with nothing included", () => {
    refused(decidedWithAi(), bob(approve([])), NothingIncluded);
  });

  it("refuses a part that can't go back", () => {
    const document = decidedWithAi();
    const wrong = [
      { ...parts.row, fromId: "row-r2" },
      { ...parts.row, fromId: "row-unknown" },
      { ...parts.lesson, fromId: "lesson-unknown" },
      { ...parts.brief, fromId: "row-r1" },
      { ...parts.decision, fromId: "row-r1" },
    ];
    for (const part of wrong) {
      refused(document, bob(approve([part])), PartNotAllowed);
    }
    refused(document, bob(approve([parts.row, parts.row])), PartNotAllowed);
    // decided() has no brief, so there is none confirmed to give back.
    refused(decided(), bob(approve([parts.brief])), PartNotAllowed);
    const unconfirmed = run(
      submitted(ready(run(preparing(), bob(actions.setBrief(brief))))),
      alice(
        actions.recordResult({
          funded: false,
          reason: "OTHER",
          decidedOn: at(30),
          points: [],
        }),
      ),
    );
    refused(unconfirmed, bob(approve([parts.brief])), PartNotAllowed);
  });

  it("replaces the parts when approved again before it was sent", () => {
    const document = run(
      decidedWithAi(),
      bob(approve()),
      failed(),
      alice(approve([parts.decision], later(3))),
    );
    const writeBack = document.state.global.writeBack;
    expect(writeBack?.parts.map((each) => each.kind)).toEqual(["DECISION"]);
    expect(writeBack?.approvedBy).toBe(ALICE);
    expect(writeBack?.approvedAt).toBe(later(3));
    expect(writeBack?.failed).toBeNull();
    expect(document.state.global.writeBackAskedAt).toBe(later(3));
  });
});

describe("Grant Application v1 give-back: a job records the send", () => {
  it("records the source id and the time, ends the request and freezes the write-back", () => {
    const document = run(decidedWithAi(), bob(approve()), sent(later(1)));
    const state = document.state.global;
    expect(state.writeBack?.sourceId).toBe("vault-source-1");
    expect(state.writeBack?.sentAt).toBe(later(2));
    expect(state.writeBackAskedAt).toBeNull();
    refused(document, bob(approve()), WriteBackSent);
    refused(document, sent(), WriteBackSent);
    refused(document, failed(), WriteBackSent);
  });

  it("refuses a send that carried an older approval", () => {
    const again = run(
      decidedWithAi(),
      bob(approve()),
      bob(approve([parts.decision], later(3))),
    );
    refused(again, sent(later(1)), WriteBackChanged);
    // The same instant written another way is the same approval.
    expect(
      run(again, sent("2026-04-03T09:00:00Z")).state.global.writeBack?.sentAt,
    ).toBe(later(2));
    expect(run(again, sent()).state.global.writeBack?.sentAt).toBe(later(2));
  });

  it("records a failure, ends the request, and a new approval tries again", () => {
    const document = run(decidedWithAi(), bob(approve()), failed(later(1)));
    const state = document.state.global;
    expect(state.writeBack?.failed).toStrictEqual({
      problem: "The vault couldn't be reached.",
      at: later(2),
    });
    expect(state.writeBack?.sentAt).toBeNull();
    expect(state.writeBackAskedAt).toBeNull();
    const retried = run(document, bob(approve(undefined, later(4))));
    expect(retried.state.global.writeBack?.failed).toBeNull();
    expect(retried.state.global.writeBackAskedAt).toBe(later(4));
  });

  it("leaves a newer approval waiting when an older send fails", () => {
    const again = run(
      decidedWithAi(),
      bob(approve()),
      bob(approve([parts.decision], later(3))),
    );
    const after = run(again, failed(later(1)));
    expect(after.state.global).toStrictEqual(again.state.global);
  });

  it("refuses to record a send when nothing was approved", () => {
    refused(decidedWithAi(), sent(), NothingApproved);
    refused(decidedWithAi(), failed(), NothingApproved);
  });
});

describe("Grant Application v1 give-back: taking back the result", () => {
  it("removes a write-back that wasn't sent", () => {
    const document = run(
      decidedWithAi(),
      bob(approve()),
      alice(actions.undoResult()),
    );
    expect(document.state.global.writeBack).toBeNull();
    expect(document.state.global.writeBackAskedAt).toBeNull();
  });

  it("keeps the record of a write-back the vault took", () => {
    const document = run(
      decidedWithAi(),
      bob(approve()),
      sent(),
      alice(actions.undoResult()),
    );
    expect(document.state.global.writeBack?.sourceId).toBe("vault-source-1");
  });
});
