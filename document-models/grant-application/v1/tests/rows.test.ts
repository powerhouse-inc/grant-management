import { rowSnapshot } from "../rules.js";
import { describe, expect, it } from "vitest";
import {
  AiNotAllowed,
  BriefNotConfirmed,
  DuplicateId,
  EmptyRow,
  HeldByPerson,
  ItemNotFound,
  NoQuestion,
  NoSource,
  NotAskedFor,
  NotPartner,
  RowIsMandatory,
  RowChanged,
  RowNotFound,
  WrongStage,
  ReadingNotChecked,
} from "../errors.js";
import {
  actions,
  alice,
  answering,
  at,
  bob,
  brief,
  condition,
  considering,
  cutOff,
  drafting,
  job,
  missed,
  noGo,
  pack,
  preparing,
  ready,
  refused,
  request,
  requirement,
  rowOf,
  run,
  statement,
  started,
  submitted,
  type Doc,
} from "./fixtures.js";

const sync = (
  callVersion: number,
  requirements = [requirement("r1", true), requirement("r2", false)],
  conditions = [condition("c1"), condition("c2")],
  more: { cutOff?: typeof cutOff; decideBy?: string } = {},
) => job(actions.syncCall({ callVersion, requirements, conditions, ...more }));

const judge = (id: string, conditionId: string) =>
  bob(
    actions.judgeCondition({
      id,
      conditionId,
      outcome: "NOT_KNOWN",
      why: "No record.",
      sources: [],
    }),
  );

const write = (rowId: string, ...ids: string[]) =>
  bob(
    actions.writeRow({
      rowId,
      statements: ids.map((id) => statement(id)),
      evidenceIds: [],
    }),
  );

const draft = (rowId: string, ...ids: string[]) =>
  job(
    actions.draftRow({
      rowId,
      statements: ids.map((id) => statement(id)),
      evidenceIds: [],
    }),
  );

const ask = (rowId: string, question = "How many people work on it?") =>
  job(actions.draftRow({ rowId, statements: [], evidenceIds: [], question }));

const lead = (id: string, more: { mandatory?: boolean; text?: string } = {}) =>
  bob(
    actions.setExtraItem({
      id,
      from: "LEAD",
      text: "A short company profile.",
      kind: "ANSWER",
      mandatory: true,
      rowId: `row-${id}`,
      ...more,
    }),
  );

const funder = (id: string) =>
  bob(
    actions.setExtraItem({
      id,
      from: "FUNDER",
      text: "A bank statement.",
      kind: "DOCUMENT",
      mandatory: true,
      limit: 2,
      limitUnit: "PAGES",
      dueAt: at(27),
      rowId: `row-${id}`,
    }),
  );

/** Preparing as a partner: the call's rows are not needed. */
function partner(): Doc {
  return run(
    preparing(),
    bob(
      actions.setApplicant({
        companyId: "company-1",
        role: "PARTNER",
        leadName: "Lead Ltd",
      }),
    ),
  );
}

/** Every stage in which no row can change. */
const frozen = () => [considering(), noGo(), missed(), submitted()];

describe("Grant Application v1 rows: syncCall", () => {
  it("adds a row for each requirement, and none for one that is gone", () => {
    const document = run(
      started(),
      sync(1, [
        requirement("r1", true),
        requirement("r2", false),
        requirement("r3", true, 1, true),
      ]),
    );
    expect(document.state.global.callVersion).toBe(1);
    expect(document.state.global.rows).toStrictEqual([
      {
        id: "row-r1",
        askedById: "r1",
        mandatory: true,
        ownerId: null,
        state: "OPEN",
        statements: [],
        evidenceIds: [],
        question: null,
        answer: null,
      },
      {
        id: "row-r2",
        askedById: "r2",
        mandatory: false,
        ownerId: null,
        state: "OPEN",
        statements: [],
        evidenceIds: [],
        question: null,
        answer: null,
      },
    ]);
  });

  it("adds one row for a requirement listed twice, and no second row later", () => {
    const document = run(
      started(),
      sync(1, [requirement("r1", true), requirement("r1", true)]),
      sync(1, [{ ...requirement("r1", true), rowId: "row-other" }]),
    );
    expect(document.state.global.rows.map((each) => each.id)).toStrictEqual([
      "row-r1",
    ]);
  });

  it("refuses a new row whose id is taken", () => {
    refused(
      considering(),
      sync(2, [{ ...requirement("r3", true, 2), rowId: "row-r1" }]),
      DuplicateId,
    );
    refused(
      started(),
      sync(1, [
        { ...requirement("r1", true), rowId: "row-same" },
        { ...requirement("r2", true), rowId: "row-same" },
      ]),
      DuplicateId,
    );
  });

  it("sets a row to not needed when its requirement is gone", () => {
    const document = run(
      ready(),
      sync(2, [
        requirement("r1", true, 2, true),
        requirement("r2", false, 2, true),
      ]),
    );
    expect(rowOf(document, "row-r1").state).toBe("NOT_NEEDED");
    expect(rowOf(document, "row-r1").statements).toHaveLength(1);
    expect(rowOf(document, "row-r2").state).toBe("NOT_NEEDED");
    expect(document.state.global.checkedAt).toBeNull();
  });

  it("reopens a row whose requirement changed, and copies whether it is mandatory", () => {
    const document = run(
      ready(),
      sync(2, [requirement("r1", false, 2), requirement("r2", true, 2)]),
    );
    expect(rowOf(document, "row-r1")).toMatchObject({
      state: "OPEN",
      mandatory: false,
    });
    expect(rowOf(document, "row-r2")).toMatchObject({
      state: "OPEN",
      mandatory: true,
    });
    expect(document.state.global.checkedAt).toBeNull();
  });

  it("leaves rows and checks alone when nothing changed", () => {
    const before = ready();
    const document = run(before, sync(1));
    expect(document.state.global.rows).toStrictEqual(before.state.global.rows);
    expect(document.state.global.checkedAt).toBe(at(9));
    expect(document.state.global.readingCheck).not.toBeNull();
  });

  it("removes the judgement of a changed or gone condition, even a person's", () => {
    const judged = run(
      considering(),
      judge("j-1", "c1"),
      judge("j-2", "c2"),
      judge("j-3", "c3"),
    );
    const document = run(
      judged,
      sync(2, undefined, [
        condition("c1", 2),
        condition("c2", 1, true),
        condition("c3"),
      ]),
    );
    expect(
      document.state.global.judgements.map((each) => each.id),
    ).toStrictEqual(["j-3"]);
  });

  it("empties the reading check and marks packages outdated on a newer version", () => {
    const before = considering();
    expect(before.state.global.packages[0].outdated).toBe(false);
    const document = run(before, sync(2));
    expect(document.state.global.callVersion).toBe(2);
    expect(document.state.global.readingCheck).toBeNull();
    expect(document.state.global.packages[0].outdated).toBe(true);
  });

  it("changes nothing for a version older than the one matched", () => {
    const before = run(ready(), sync(3));
    const document = run(
      before,
      sync(2, [requirement("r1", true, 2, true)], [], {
        cutOff: { ...cutOff, at: at(28) },
      }),
    );
    expect(document.state.global).toStrictEqual(before.state.global);
  });

  it("brings the deadline, and the decision date unless a person chose it", () => {
    const moved = { ...cutOff, at: at(27) };
    const document = run(
      considering(),
      sync(2, undefined, undefined, { cutOff: moved, decideBy: at(6) }),
    );
    expect(document.state.global.cutOff).toStrictEqual(moved);
    expect(document.state.global.decideBy).toBe(at(6));

    const chosen = run(
      considering(),
      bob(actions.setDecideBy({ decideBy: at(4) })),
      sync(2, undefined, undefined, { cutOff: moved, decideBy: at(6) }),
    );
    expect(chosen.state.global.cutOff).toStrictEqual(moved);
    expect(chosen.state.global.decideBy).toBe(at(4));

    const untouched = run(considering(), sync(2));
    expect(untouched.state.global.cutOff).toStrictEqual(cutOff);
    expect(untouched.state.global.decideBy).toBe(at(1));
  });

  it("leaves a partner's rows alone, but still follows the conditions", () => {
    const before = run(partner(), lead("lead-1"), judge("j-1", "c1"));
    const document = run(
      before,
      sync(
        2,
        [requirement("r1", true, 2), requirement("r3", true, 2)],
        [condition("c1", 2)],
      ),
    );
    expect(document.state.global.rows).toStrictEqual(before.state.global.rows);
    expect(document.state.global.judgements).toStrictEqual([]);
    expect(document.state.global.callVersion).toBe(2);
  });

  it("is refused once the application is submitted or missed", () => {
    for (const document of [submitted(), answering(), missed()]) {
      refused(document, sync(2), WrongStage);
    }
  });

  it("marks nothing on the first match: there was no earlier version", () => {
    const document = run(
      started(),
      sync(3, [requirement("r1", true, 3)], [condition("c1", 2)]),
    );
    expect(document.state.global.changedByCall).toBeNull();
  });

  it("marks each item a newer version added or changed, rows and conditions", () => {
    const document = run(
      ready(),
      sync(
        3,
        [
          requirement("r1", true, 3),
          requirement("r2", false),
          requirement("r3", true, 2),
        ],
        [condition("c1", 2), condition("c2")],
      ),
    );
    expect(document.state.global.changedByCall).toStrictEqual([
      { itemId: "r1", changedIn: 3 },
      { itemId: "r3", changedIn: 2 },
      { itemId: "c1", changedIn: 2 },
    ]);
  });

  it("keeps a mark through a later version, moves it on a new change, and forgets a gone item", () => {
    const first = run(
      ready(),
      sync(
        2,
        [requirement("r1", true, 2), requirement("r2", false, 2)],
        [condition("c1", 2), condition("c2")],
      ),
    );
    const document = run(
      first,
      sync(
        3,
        [requirement("r1", true, 3), requirement("r2", false, 3, true)],
        [condition("c1", 2), condition("c2")],
      ),
    );
    expect(document.state.global.changedByCall).toStrictEqual([
      { itemId: "r1", changedIn: 3 },
      { itemId: "c1", changedIn: 2 },
    ]);
    const same = run(document, sync(3, [requirement("r1", true, 3)], []));
    expect(same.state.global.changedByCall).toStrictEqual(
      document.state.global.changedByCall,
    );
  });

  it("marks only conditions for a partner, whose rows don't follow the call", () => {
    const document = run(
      partner(),
      sync(2, [requirement("r1", true, 2)], [condition("c1", 2)]),
    );
    expect(document.state.global.changedByCall).toStrictEqual([
      { itemId: "c1", changedIn: 2 },
    ]);
  });

  it("leaves a mark until a person writes, confirms or skips the row", () => {
    const changed = run(
      ready(),
      sync(2, [requirement("r1", true, 2), requirement("r2", false, 2)]),
    );
    const marks = (document: Doc) =>
      (document.state.global.changedByCall ?? []).map((each) => each.itemId);
    expect(marks(changed)).toStrictEqual(["r1", "r2"]);
    // Giving the row to someone is no work on it.
    expect(
      marks(
        run(
          changed,
          bob(actions.assignRow({ rowId: "row-r1", ownerId: "p-1" })),
        ),
      ),
    ).toStrictEqual(["r1", "r2"]);
    expect(marks(run(changed, write("row-r1", "s-2")))).toStrictEqual(["r2"]);
    expect(
      marks(run(changed, bob(actions.confirmRow({ rowId: "row-r1" })))),
    ).toStrictEqual(["r2"]);
    expect(
      marks(run(changed, bob(actions.skipRow({ rowId: "row-r2" })))),
    ).toStrictEqual(["r1"]);
  });

  it("acts on a state kept before marks were stored", () => {
    const old = ready();
    old.state.global.changedByCall = undefined;
    const document = run(
      old,
      bob(actions.reopenRow({ rowId: "row-r1" })),
      write("row-r1", "s-2"),
    );
    expect(document.state.global.changedByCall).toBeUndefined();
    const marked = run(old, sync(2, [requirement("r1", true, 2)], []));
    expect(marked.state.global.changedByCall).toStrictEqual([
      { itemId: "r1", changedIn: 2 },
    ]);
  });

  it("follows the call after a no-go, so a later go is for the call as it is now", () => {
    const changed = run(noGo(), sync(2, [requirement("r1", true, 2)]));
    expect(changed.state.global.stage).toBe("NO_GO");
    expect(changed.state.global.callVersion).toBe(2);
    // The earlier check was of version 1, so the go waits for a fresh one.
    expect(changed.state.global.readingCheck).toBeNull();
    const go = alice(
      actions.decide({ go: true, reason: "It fits now.", at: at(9) }),
    );
    refused(changed, go, ReadingNotChecked);
    const again = run(
      changed,
      alice(actions.confirmReading({ callVersion: 2, at: at(9) })),
      go,
    );
    expect(again.state.global.stage).toBe("PREPARING");
  });
});

describe("Grant Application v1 rows: extra items", () => {
  it("adds a lead's item with a row of its own, for a partner in preparation", () => {
    const document = run(partner(), lead("lead-1"));
    expect(document.state.global.extraItems).toStrictEqual([
      {
        id: "lead-1",
        from: "LEAD",
        text: "A short company profile.",
        kind: "ANSWER",
        mandatory: true,
        limit: null,
        limitUnit: null,
        dueAt: null,
      },
    ]);
    expect(rowOf(document, "row-lead-1")).toMatchObject({
      askedById: "lead-1",
      mandatory: true,
      state: "OPEN",
    });
  });

  it("changes an item in place and reopens its row", () => {
    const document = run(
      partner(),
      lead("lead-1"),
      write("row-lead-1", "s-1"),
      bob(actions.confirmRow({ rowId: "row-lead-1" })),
      job(actions.recordChecks({ findings: [], at: at(9) })),
      lead("lead-1", { mandatory: false, text: "A longer profile." }),
    );
    expect(document.state.global.extraItems).toHaveLength(1);
    expect(document.state.global.extraItems[0].text).toBe("A longer profile.");
    expect(
      document.state.global.rows.filter((each) => each.askedById === "lead-1"),
    ).toHaveLength(1);
    expect(rowOf(document, "row-lead-1")).toMatchObject({
      state: "OPEN",
      mandatory: false,
    });
    expect(rowOf(document, "row-lead-1").statements).toHaveLength(1);
    expect(document.state.global.checkedAt).toBeNull();
  });

  it("refuses a lead's item unless we are a partner in preparation", () => {
    refused(preparing(), lead("lead-1"), NotPartner);
    const sent = run(
      partner(),
      job(actions.recordChecks({ findings: [], at: at(9) })),
      bob(actions.addPackage(pack("pkg-2", "SUBMIT"))),
      alice(actions.markSubmitted({ packageId: "pkg-2", at: at(11) })),
    );
    refused(sent, lead("lead-1"), WrongStage);
  });

  it("adds a funder's item only after submission", () => {
    for (const document of [submitted(), answering()]) {
      const added = run(document, funder("funder-1"));
      expect(added.state.global.extraItems[0]).toMatchObject({
        from: "FUNDER",
        limit: 2,
        limitUnit: "PAGES",
        dueAt: at(27),
      });
      expect(rowOf(added, "row-funder-1").state).toBe("OPEN");
      expect(
        added.state.global.packages.map((each) => each.outdated),
      ).toStrictEqual([true, false]);
    }
    refused(preparing(), funder("funder-1"), WrongStage);
  });

  it("refuses a new item whose row id is taken", () => {
    refused(
      submitted(),
      bob(
        actions.setExtraItem({
          id: "funder-1",
          from: "FUNDER",
          text: "A bank statement.",
          kind: "DOCUMENT",
          mandatory: true,
          rowId: "row-r1",
        }),
      ),
      DuplicateId,
    );
  });

  it("removes an item with its row, and from the requests that name it", () => {
    const document = run(
      submitted(),
      funder("funder-1"),
      bob(
        actions.recordRequest(request("request-1", ["row-r1", "row-funder-1"])),
      ),
      bob(actions.removeExtraItem({ id: "funder-1" })),
    );
    expect(document.state.global.extraItems).toStrictEqual([]);
    expect(document.state.global.rows.map((each) => each.id)).toStrictEqual([
      "row-r1",
      "row-r2",
    ]);
    expect(document.state.global.requests[0].rowIds).toStrictEqual(["row-r1"]);

    const partnered = run(
      partner(),
      lead("lead-1"),
      bob(actions.removeExtraItem({ id: "lead-1" })),
    );
    expect(partnered.state.global.extraItems).toStrictEqual([]);
    expect(partnered.state.global.rows).toHaveLength(2);
  });

  it("refuses to remove a missing item, or an item in the wrong stage", () => {
    refused(
      preparing(),
      bob(actions.removeExtraItem({ id: "nothing" })),
      ItemNotFound,
    );
    const funderItemWhilePreparing = run(
      submitted(),
      funder("funder-1"),
      alice(actions.undoSubmission()),
    );
    refused(
      funderItemWhilePreparing,
      bob(actions.removeExtraItem({ id: "funder-1" })),
      WrongStage,
    );
    const leadItemAfterNoGo = run(
      partner(),
      lead("lead-1"),
      alice(
        actions.decide({ go: false, reason: "The lead gave up.", at: at(8) }),
      ),
    );
    refused(
      leadItemAfterNoGo,
      bob(actions.removeExtraItem({ id: "lead-1" })),
      WrongStage,
    );
  });
});

describe("Grant Application v1 rows: drafting", () => {
  it("asks for a draft once AI is allowed and the brief confirmed", () => {
    const asked = run(drafting(), bob(actions.requestDraft({ at: at(6) })));
    expect(asked.state.global.draftAskedAt).toBe(at(6));
    const done = run(asked, job(actions.finishDraft({})));
    expect(done.state.global.draftAskedAt).toBeNull();
  });

  it("ends only the request it answers, so a click during a run stays open", () => {
    const asked = run(drafting(), bob(actions.requestDraft({ at: at(6) })));
    const end = (askedAt?: string) =>
      job(actions.finishDraft(askedAt === undefined ? {} : { askedAt }));
    // The person asked again while the first run was drafting.
    const again = run(asked, bob(actions.requestDraft({ at: at(7) })));
    expect(run(again, end(at(6))).state.global.draftAskedAt).toBe(at(7));
    // The same instant, written another way, is the same request.
    expect(
      run(asked, end("2026-03-06T12:00:00Z")).state.global.draftAskedAt,
    ).toBeNull();
    // Left out, as an operation stored before it existed: any request ends.
    expect(run(again, end()).state.global.draftAskedAt).toBeNull();
    expect(run(drafting(), end(at(6))).state.global.draftAskedAt).toBeNull();
  });

  it("refuses to ask without the AI rule, a confirmed brief or the right stage", () => {
    const askForDraft = bob(actions.requestDraft({ at: at(6) }));
    refused(preparing(), askForDraft, AiNotAllowed);
    const allowed = run(
      preparing(),
      alice(actions.setAiRule({ rule: "DISCLOSE" })),
    );
    refused(allowed, askForDraft, BriefNotConfirmed);
    refused(
      run(allowed, bob(actions.setBrief(brief))),
      askForDraft,
      BriefNotConfirmed,
    );
    refused(
      run(considering(), alice(actions.setAiRule({ rule: "ALLOWED" }))),
      askForDraft,
      WrongStage,
    );
  });

  it("stores a draft as the model's, with its evidence", () => {
    const drafted = run(
      ready(drafting()),
      bob(actions.reopenRow({ rowId: "row-r2" })),
      job(actions.recordChecks({ findings: [], at: at(10) })),
      job(
        actions.draftRow({
          rowId: "row-r2",
          statements: [statement("s-5")],
          evidenceIds: ["evidence-1"],
        }),
      ),
    );
    expect(rowOf(drafted, "row-r2")).toMatchObject({
      state: "DRAFTED",
      evidenceIds: ["evidence-1"],
      question: null,
    });
    expect(rowOf(drafted, "row-r2").statements).toStrictEqual([
      {
        id: "s-5",
        text: "Statement s-5.",
        madeBy: "MODEL",
        edited: false,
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
    ]);
    expect(drafted.state.global.checkedAt).toBeNull();
  });

  it("replaces an earlier draft, and adds evidence without removing any", () => {
    const document = run(
      drafting(),
      job(
        actions.draftRow({
          rowId: "row-r1",
          statements: [statement("s-1")],
          evidenceIds: ["evidence-1", "evidence-2"],
        }),
      ),
      job(
        actions.draftRow({
          rowId: "row-r1",
          statements: [statement("s-2")],
          evidenceIds: ["evidence-2", "evidence-3"],
        }),
      ),
    );
    expect(
      rowOf(document, "row-r1").statements.map((each) => each.id),
    ).toStrictEqual(["s-2"]);
    expect(rowOf(document, "row-r1").evidenceIds).toStrictEqual([
      "evidence-1",
      "evidence-2",
      "evidence-3",
    ]);
  });

  it("asks a question, and returns the row to open once a person answered", () => {
    const asked = run(drafting(), ask("row-r1"));
    expect(rowOf(asked, "row-r1")).toMatchObject({
      state: "ASKED",
      question: "How many people work on it?",
      answer: null,
    });
    const answered = run(
      asked,
      bob(actions.answerQuestion({ rowId: "row-r1", answer: "Four." })),
    );
    expect(rowOf(answered, "row-r1")).toMatchObject({
      state: "OPEN",
      question: "How many people work on it?",
      answer: "Four.",
    });
    const drafted = run(answered, draft("row-r1", "s-1"));
    expect(rowOf(drafted, "row-r1")).toMatchObject({
      state: "DRAFTED",
      question: "How many people work on it?",
      answer: "Four.",
    });
    // A new question keeps the person's earlier answer until they answer again.
    const askedAgain = run(drafted, ask("row-r1", "Since when?"));
    expect(rowOf(askedAgain, "row-r1")).toMatchObject({
      state: "ASKED",
      question: "Since when?",
      answer: "Four.",
    });
    const answeredAgain = run(
      askedAgain,
      bob(actions.answerQuestion({ rowId: "row-r1", answer: "Since 2024." })),
    );
    expect(rowOf(answeredAgain, "row-r1").answer).toBe("Since 2024.");
  });

  it("leaves a row open when the draft holds nothing, and treats a blank question as none", () => {
    const empty = run(drafting(), draft("row-r1"));
    expect(rowOf(empty, "row-r1").state).toBe("OPEN");
    const blank = run(drafting(), ask("row-r1", "   "));
    expect(rowOf(blank, "row-r1")).toMatchObject({
      state: "OPEN",
      question: null,
    });
    const evidenceOnly = run(
      drafting(),
      job(
        actions.draftRow({
          rowId: "row-r1",
          statements: [],
          evidenceIds: ["evidence-1"],
        }),
      ),
    );
    expect(rowOf(evidenceOnly, "row-r1").state).toBe("DRAFTED");
  });

  it("refuses a draft without the AI rule, for a missing row, or in the wrong stage", () => {
    refused(preparing(), draft("row-r1", "s-1"), AiNotAllowed);
    refused(drafting(), draft("row-9", "s-1"), RowNotFound);
    const allowed = (document: Doc) =>
      run(document, alice(actions.setAiRule({ rule: "ALLOWED" })));
    for (const document of frozen()) {
      refused(allowed(document), draft("row-r1", "s-1"), WrongStage);
    }
    refused(allowed(answering()), draft("row-r2", "s-1"), WrongStage);
  });

  it("refuses a draft of a row that is not needed, or that a person holds", () => {
    const skipped = run(drafting(), bob(actions.skipRow({ rowId: "row-r2" })));
    refused(skipped, draft("row-r2", "s-1"), NotAskedFor);
    const confirmed = run(
      drafting(),
      draft("row-r1", "s-1"),
      bob(actions.confirmRow({ rowId: "row-r1" })),
    );
    refused(confirmed, draft("row-r1", "s-2"), HeldByPerson);
    refused(
      run(drafting(), write("row-r1", "s-1")),
      draft("row-r1", "s-2"),
      HeldByPerson,
    );
  });

  it("refuses a model's statement without a source", () => {
    refused(
      drafting(),
      job(
        actions.draftRow({
          rowId: "row-r1",
          statements: [
            statement("s-1"),
            { id: "s-2", text: "Unsupported.", sources: [] },
          ],
          evidenceIds: [],
        }),
      ),
      NoSource,
    );
  });

  it("drafts a row of an open request while answering", () => {
    const document = run(
      answering(),
      alice(actions.setAiRule({ rule: "ALLOWED" })),
      bob(
        actions.writeRow({ rowId: "row-r1", statements: [], evidenceIds: [] }),
      ),
      draft("row-r1", "s-7"),
    );
    expect(rowOf(document, "row-r1").statements[0].madeBy).toBe("MODEL");
    expect(
      document.state.global.packages.map((each) => each.outdated),
    ).toStrictEqual([true, false]);
  });
});

describe("Grant Application v1 rows: a person's work", () => {
  it("answers only a question that was asked", () => {
    const answer = bob(
      actions.answerQuestion({ rowId: "row-r1", answer: "Four." }),
    );
    refused(drafting(), answer, NoQuestion);
    refused(
      drafting(),
      bob(actions.answerQuestion({ rowId: "row-9", answer: "Four." })),
      RowNotFound,
    );
    const asked = run(drafting(), ask("row-r1"), ask("row-r2"));
    refused(
      run(asked, bob(actions.skipRow({ rowId: "row-r2" }))),
      bob(actions.answerQuestion({ rowId: "row-r2", answer: "Four." })),
      NotAskedFor,
    );
    refused(
      run(
        asked,
        alice(actions.decide({ go: false, reason: "No time.", at: at(8) })),
      ),
      answer,
      WrongStage,
    );
  });

  it("stores what a person writes as the person's", () => {
    const document = run(
      ready(),
      bob(
        actions.writeRow({
          rowId: "row-r1",
          statements: [statement("s-1", "Rewritten."), statement("s-2")],
          evidenceIds: ["evidence-4"],
        }),
      ),
    );
    const row = rowOf(document, "row-r1");
    expect(row.state).toBe("DRAFTED");
    expect(row.evidenceIds).toStrictEqual(["evidence-4"]);
    expect(
      row.statements.map((each) => [
        each.id,
        each.text,
        each.madeBy,
        each.edited,
      ]),
    ).toStrictEqual([
      ["s-1", "Rewritten.", "PERSON", false],
      ["s-2", "Statement s-2.", "PERSON", false],
    ]);
    expect(document.state.global.checkedAt).toBeNull();
  });

  it("keeps a model's statement the model's, marked edited, when a person changes it", () => {
    const document = run(
      drafting(),
      draft("row-r1", "s-1", "s-2"),
      bob(
        actions.writeRow({
          rowId: "row-r1",
          statements: [
            statement("s-2", "Reworded by a person."),
            statement("s-3"),
          ],
          evidenceIds: [],
        }),
      ),
    );
    expect(
      rowOf(document, "row-r1").statements.map((each) => [
        each.id,
        each.madeBy,
        each.edited,
      ]),
    ).toStrictEqual([
      ["s-2", "MODEL", true],
      ["s-3", "PERSON", false],
    ]);
  });

  it("opens a row that a person emptied", () => {
    const document = run(
      ready(),
      bob(
        actions.writeRow({ rowId: "row-r1", statements: [], evidenceIds: [] }),
      ),
    );
    expect(rowOf(document, "row-r1").state).toBe("OPEN");
    refused(document, bob(actions.confirmRow({ rowId: "row-r1" })), EmptyRow);
  });

  it("refuses to write a missing row, a row not needed, or in the wrong stage", () => {
    refused(preparing(), write("row-9", "s-1"), RowNotFound);
    refused(ready(), write("row-r2", "s-1"), NotAskedFor);
    for (const document of frozen()) {
      refused(document, write("row-r1", "s-1"), WrongStage);
    }
    refused(answering(), write("row-r2", "s-1"), WrongStage);
  });

  it("confirms a row that holds a statement or evidence", () => {
    const written = run(preparing(), write("row-r1", "s-1"));
    expect(rowOf(written, "row-r1").state).toBe("DRAFTED");
    const confirmed = run(
      written,
      bob(actions.confirmRow({ rowId: "row-r1" })),
    );
    expect(rowOf(confirmed, "row-r1").state).toBe("CONFIRMED");
    const evidenceOnly = run(
      preparing(),
      bob(
        actions.writeRow({
          rowId: "row-r1",
          statements: [],
          evidenceIds: ["evidence-1"],
        }),
      ),
      bob(actions.confirmRow({ rowId: "row-r1" })),
    );
    expect(rowOf(evidenceOnly, "row-r1").state).toBe("CONFIRMED");
  });

  it("refuses to confirm an empty, missing or skipped row, or in the wrong stage", () => {
    refused(
      preparing(),
      bob(actions.confirmRow({ rowId: "row-r1" })),
      EmptyRow,
    );
    refused(
      preparing(),
      bob(actions.confirmRow({ rowId: "row-9" })),
      RowNotFound,
    );
    refused(ready(), bob(actions.confirmRow({ rowId: "row-r2" })), NotAskedFor);
    for (const document of frozen()) {
      refused(
        document,
        bob(actions.confirmRow({ rowId: "row-r1" })),
        WrongStage,
      );
    }
  });

  it("reopens a confirmed row and a skipped row", () => {
    const document = run(
      ready(),
      bob(actions.reopenRow({ rowId: "row-r1" })),
      bob(actions.reopenRow({ rowId: "row-r2" })),
    );
    expect(rowOf(document, "row-r1").state).toBe("OPEN");
    expect(rowOf(document, "row-r1").statements).toHaveLength(1);
    expect(rowOf(document, "row-r2").state).toBe("OPEN");
    expect(document.state.global.checkedAt).toBeNull();
  });

  it("refuses to reopen a row the role we apply in does not ask for", () => {
    refused(
      partner(),
      bob(actions.reopenRow({ rowId: "row-r1" })),
      NotAskedFor,
    );
    const aloneAgain = run(
      partner(),
      lead("lead-1"),
      bob(actions.setApplicant({ companyId: "company-1", role: "ALONE" })),
    );
    refused(
      aloneAgain,
      bob(actions.reopenRow({ rowId: "row-lead-1" })),
      NotAskedFor,
    );
    refused(
      preparing(),
      bob(actions.reopenRow({ rowId: "row-9" })),
      RowNotFound,
    );
    for (const document of frozen()) {
      refused(
        document,
        bob(actions.reopenRow({ rowId: "row-r1" })),
        WrongStage,
      );
    }
  });

  it("reopens a funder's row whatever the role", () => {
    const document = run(
      submitted(),
      funder("funder-1"),
      bob(actions.recordRequest(request("request-1", ["row-funder-1"]))),
      write("row-funder-1", "s-1"),
      bob(actions.confirmRow({ rowId: "row-funder-1" })),
      bob(actions.reopenRow({ rowId: "row-funder-1" })),
    );
    expect(rowOf(document, "row-funder-1").state).toBe("OPEN");
  });

  it("skips an optional row, never a mandatory one", () => {
    const document = run(
      preparing(),
      bob(actions.skipRow({ rowId: "row-r2" })),
    );
    expect(rowOf(document, "row-r2").state).toBe("NOT_NEEDED");
    refused(
      preparing(),
      bob(actions.skipRow({ rowId: "row-r1" })),
      RowIsMandatory,
    );
    refused(preparing(), bob(actions.skipRow({ rowId: "row-9" })), RowNotFound);
    for (const document of frozen()) {
      refused(document, bob(actions.skipRow({ rowId: "row-r2" })), WrongStage);
    }
  });

  it("gives a row to a person, in any stage, without touching the checks", () => {
    const document = run(
      submitted(),
      bob(actions.assignRow({ rowId: "row-r1", ownerId: "person-2" })),
    );
    expect(rowOf(document, "row-r1").ownerId).toBe("person-2");
    expect(document.state.global.checkedAt).toBe(at(9));
    refused(
      preparing(),
      bob(actions.assignRow({ rowId: "row-9", ownerId: "person-2" })),
      RowNotFound,
    );
  });

  it("changes only the rows of an open request while answering, and never outdates the submitted package", () => {
    const before = answering();
    expect(
      before.state.global.packages.map((each) => [each.id, each.outdated]),
    ).toStrictEqual([
      ["pkg-review", true],
      ["pkg-submit", false],
    ]);
    const changed = run(
      before,
      bob(actions.addPackage(pack("pkg-3", "REVIEW"))),
      bob(actions.reopenRow({ rowId: "row-r1" })),
      write("row-r1", "s-1", "s-2"),
      bob(actions.confirmRow({ rowId: "row-r1" })),
    );
    expect(rowOf(changed, "row-r1").statements).toHaveLength(2);
    expect(
      changed.state.global.packages.map((each) => [each.id, each.outdated]),
    ).toStrictEqual([
      ["pkg-review", true],
      ["pkg-submit", false],
      ["pkg-3", true],
    ]);
    refused(before, bob(actions.reopenRow({ rowId: "row-r2" })), WrongStage);
    refused(before, bob(actions.skipRow({ rowId: "row-r2" })), WrongStage);

    const answered = run(
      changed,
      bob(actions.addPackage(pack("pkg-answer", "ANSWER"))),
      bob(
        actions.markRequestAnswered({
          id: "request-1",
          answeredAt: at(23),
          packageId: "pkg-answer",
        }),
      ),
    );
    refused(answered, write("row-r1", "s-3"), WrongStage);
  });
});

it("rejects a stale write or answer even if the change arrives in flight", () => {
  const before = run(drafting(), ask("row-r1"));
  const expectedRow = rowSnapshot(rowOf(before, "row-r1"));
  const newer = run(
    before,
    bob(
      actions.answerQuestion({ rowId: "row-r1", expectedRow, answer: "Newer" }),
    ),
  );
  refused(
    newer,
    bob(
      actions.answerQuestion({ rowId: "row-r1", expectedRow, answer: "Mine" }),
    ),
    RowChanged,
  );
  refused(
    newer,
    bob(
      actions.writeRow({
        rowId: "row-r1",
        expectedRow,
        statements: [],
        evidenceIds: [],
      }),
    ),
    RowChanged,
  );
});
