import { describe, expect, it } from "vitest";
import {
  AlreadyRejected,
  DueBeforeReceived,
  DuplicateId,
  LessonNotFound,
  NotFunded,
  NothingAsked,
  NothingProposed,
  PackageNotFound,
  ReasonRequired,
  RequestAnswered,
  RequestNotFound,
  RowNotFound,
  WrongPackagePurpose,
  WrongStage,
} from "../errors.js";
import {
  actions,
  alice,
  answerable,
  answering,
  at,
  bob,
  decided,
  job,
  people,
  preparing,
  refused,
  request,
  rowOf,
  run,
  submitted,
} from "./fixtures.js";

const proposal = job(
  actions.proposeResult({
    company: "Example Ltd",
    url: "https://example.org/winners",
    foundAt: at(29),
  }),
);

const answered = (id: string, packageId = "pkg-answer") =>
  bob(actions.markRequestAnswered({ id, answeredAt: at(23), packageId }));

describe("Grant Application v1 after: requests from the funder", () => {
  it("records a request and starts the answering", () => {
    const document = run(
      submitted(),
      bob(
        actions.recordRequest({
          ...request("request-1", ["row-r1", "row-r1", "row-r2"]),
          letterId: "evidence-letter",
        }),
      ),
    );
    expect(document.state.global.stage).toBe("ANSWERING");
    expect(document.state.global.requests).toStrictEqual([
      {
        id: "request-1",
        receivedAt: at(22),
        dueAt: at(27),
        timeZone: "Europe/Ljubljana",
        text: "Please send the missing item.",
        rowIds: ["row-r1", "row-r2"],
        letterId: "evidence-letter",
        answeredAt: null,
        packageId: null,
      },
    ]);
    expect(answering().state.global.requests[0].letterId).toBeNull();
  });

  it("refuses a request before submission, or with an id that is taken", () => {
    refused(
      preparing(),
      bob(actions.recordRequest(request("request-1", ["row-r1"]))),
      WrongStage,
    );
    refused(
      answering(),
      bob(actions.recordRequest(request("request-1", ["row-r2"]))),
      DuplicateId,
    );
  });

  it("refuses a request that names no row, or a row that is not there", () => {
    refused(
      submitted(),
      bob(actions.recordRequest(request("request-1", []))),
      NothingAsked,
    );
    refused(
      submitted(),
      bob(actions.recordRequest(request("request-1", ["row-r1", "row-9"]))),
      RowNotFound,
    );
  });

  it("refuses a request due before it was received", () => {
    refused(
      submitted(),
      bob(
        actions.recordRequest({
          ...request("request-1", ["row-r1"]),
          receivedAt: at(22),
          dueAt: at(21),
        }),
      ),
      DueBeforeReceived,
    );
  });

  it("records the answer and the package it went out with", () => {
    const document = run(answerable(), answered("request-1"));
    expect(document.state.global.requests[0]).toMatchObject({
      answeredAt: at(23),
      packageId: "pkg-answer",
    });
    expect(document.state.global.stage).toBe("SUBMITTED");
  });

  it("refuses an answer to a missing request, or with a missing package", () => {
    refused(answerable(), answered("request-9"), RequestNotFound);
    refused(answerable(), answered("request-1", "pkg-9"), PackageNotFound);
  });

  it("refuses an answer with a package that was not built to answer the funder", () => {
    for (const packageId of ["pkg-review", "pkg-submit"]) {
      const next = refused(
        answerable(),
        answered("request-1", packageId),
        WrongPackagePurpose,
      );
      expect(next.operations.global.at(-1)?.error).toBe(
        "Record the answer with a package that was built to answer the funder.",
      );
    }
  });

  it("leaves a decided application decided when a late answer is recorded", () => {
    const document = run(
      answerable(),
      alice(
        actions.recordResult({ funded: true, decidedOn: at(30), points: [] }),
      ),
      answered("request-1"),
    );
    expect(document.state.global.stage).toBe("DECIDED");
    expect(document.state.global.requests[0].answeredAt).toBe(at(23));
  });
});

describe("Grant Application v1 after: a request recorded wrongly", () => {
  const correct = (input: Parameters<typeof actions.correctRequest>[0]) =>
    bob(actions.correctRequest(input));
  const remove = (id: string) => bob(actions.removeRequest({ id }));
  const reopen = (rowId: string) => bob(actions.reopenRow({ rowId }));

  it("corrects everything a person typed, and which rows can change", () => {
    const document = run(
      answering(),
      correct({
        id: "request-1",
        receivedAt: at(21),
        dueAt: at(26),
        timeZone: "Europe/Vienna",
        text: "Please send the signed form.",
        rowIds: ["row-r2", "row-r2"],
        letterId: "evidence-letter",
      }),
    );
    expect(document.state.global.stage).toBe("ANSWERING");
    expect(document.state.global.requests).toStrictEqual([
      {
        id: "request-1",
        receivedAt: at(21),
        dueAt: at(26),
        timeZone: "Europe/Vienna",
        text: "Please send the signed form.",
        rowIds: ["row-r2"],
        letterId: "evidence-letter",
        answeredAt: null,
        packageId: null,
      },
    ]);
    expect(run(document, reopen("row-r2")).state.global.rows[1].state).toBe(
      "OPEN",
    );
    refused(document, reopen("row-r1"), WrongStage);
  });

  it("changes only the fields that are given, and empties the letter on null", () => {
    const withLetter = run(
      answering(),
      correct({ id: "request-1", letterId: "evidence-letter" }),
    );
    expect(withLetter.state.global.requests[0]).toStrictEqual({
      ...answering().state.global.requests[0],
      letterId: "evidence-letter",
    });

    const untouched = run(withLetter, correct({ id: "request-1" }));
    expect(untouched.state.global).toStrictEqual(withLetter.state.global);

    const moved = run(withLetter, correct({ id: "request-1", dueAt: at(28) }));
    expect(moved.state.global.requests[0]).toStrictEqual({
      ...withLetter.state.global.requests[0],
      dueAt: at(28),
    });

    const withoutLetter = run(
      withLetter,
      correct({ id: "request-1", letterId: null }),
    );
    expect(withoutLetter.state.global.requests[0].letterId).toBeNull();
  });

  it("keeps a model's text in the rows a corrected request names while AI isn't banned", () => {
    const drafted = run(
      answering(),
      alice(actions.setAiRule({ rule: "ALLOWED" })),
      bob(
        actions.writeRow({ rowId: "row-r1", statements: [], evidenceIds: [] }),
      ),
      job(
        actions.draftRow({
          rowId: "row-r1",
          statements: [
            {
              id: "s-model",
              text: "A model wrote this.",
              sources: [{ kind: "EVIDENCE", seenAt: at(1) }],
            },
          ],
          evidenceIds: [],
        }),
      ),
      correct({ id: "request-1", rowIds: ["row-r1", "row-r2"] }),
    );
    expect(rowOf(drafted, "row-r1").statements).toHaveLength(1);
  });

  it("refuses a correction that would break what a request must hold", () => {
    refused(answering(), correct({ id: "request-9" }), RequestNotFound);
    refused(
      answering(),
      correct({ id: "request-1", rowIds: [] }),
      NothingAsked,
    );
    refused(
      answering(),
      correct({ id: "request-1", rowIds: ["row-r1", "row-9"] }),
      RowNotFound,
    );
    refused(
      answering(),
      correct({ id: "request-1", dueAt: at(21) }),
      DueBeforeReceived,
    );
    refused(
      answering(),
      correct({ id: "request-1", receivedAt: at(28) }),
      DueBeforeReceived,
    );
  });

  it("refuses to correct or remove an answered request", () => {
    const closed = run(answerable(), answered("request-1"));
    const corrected = refused(
      closed,
      correct({ id: "request-1", text: "Changed." }),
      RequestAnswered,
    );
    expect(corrected.operations.global.at(-1)?.error).toBe(
      "The request is already answered, so it stays as it is.",
    );
    refused(closed, remove("request-1"), RequestAnswered);
  });

  it("removes a request, so its rows can no longer change", () => {
    const document = run(answering(), remove("request-1"));
    expect(document.state.global.requests).toStrictEqual([]);
    expect(document.state.global.stage).toBe("SUBMITTED");
    refused(document, reopen("row-r1"), WrongStage);
    refused(answering(), remove("request-9"), RequestNotFound);
  });

  it("keeps answering while another request is open, and keeps answered requests", () => {
    const two = run(
      answerable(),
      bob(actions.recordRequest(request("request-2", ["row-r2"]))),
    );
    const oneLeft = run(two, remove("request-1"));
    expect(oneLeft.state.global.stage).toBe("ANSWERING");
    expect(oneLeft.state.global.requests.map((each) => each.id)).toStrictEqual([
      "request-2",
    ]);
    refused(oneLeft, reopen("row-r1"), WrongStage);

    const answeredOneLeft = run(
      two,
      answered("request-1"),
      remove("request-2"),
    );
    expect(answeredOneLeft.state.global.stage).toBe("SUBMITTED");
    expect(
      answeredOneLeft.state.global.requests.map((each) => each.id),
    ).toStrictEqual(["request-1"]);
  });

  it("corrects and removes a request of a decided application without reopening it", () => {
    const closed = run(
      answering(),
      alice(
        actions.recordResult({ funded: true, decidedOn: at(30), points: [] }),
      ),
    );
    const corrected = run(
      closed,
      correct({ id: "request-1", text: "Please send the signed form." }),
    );
    expect(corrected.state.global.stage).toBe("DECIDED");
    expect(corrected.state.global.requests[0].text).toBe(
      "Please send the signed form.",
    );
    const removed = run(corrected, remove("request-1"));
    expect(removed.state.global.stage).toBe("DECIDED");
    expect(removed.state.global.requests).toStrictEqual([]);
    expect(run(removed, alice(actions.undoResult())).state.global.stage).toBe(
      "SUBMITTED",
    );
  });
});

describe("Grant Application v1 after: the result", () => {
  it("stores a result a job found, for a person to confirm", () => {
    const document = run(submitted(), proposal);
    expect(document.state.global.proposedResult).toStrictEqual({
      company: "Example Ltd",
      amount: null,
      url: "https://example.org/winners",
      page: null,
      foundAt: at(29),
      rejected: false,
    });
    const fuller = run(
      answering(),
      job(
        actions.proposeResult({
          company: "Example Ltd",
          amount: 40000,
          url: "https://example.org/winners.pdf",
          page: 3,
          foundAt: at(29),
        }),
      ),
    );
    expect(fuller.state.global.proposedResult).toMatchObject({
      amount: 40000,
      page: 3,
    });
    expect(fuller.state.global.stage).toBe("ANSWERING");
  });

  it("refuses a proposed result before submission and after the decision", () => {
    refused(preparing(), proposal, WrongStage);
    refused(decided(), proposal, WrongStage);
  });

  it("lets a person reject the proposed result, for good", () => {
    refused(submitted(), bob(actions.rejectProposedResult()), NothingProposed);
    const rejected = run(
      submitted(),
      proposal,
      bob(actions.rejectProposedResult()),
    );
    expect(rejected.state.global.proposedResult?.rejected).toBe(true);
    refused(rejected, proposal, AlreadyRejected);
    const replaced = run(submitted(), proposal, proposal);
    expect(replaced.state.global.proposedResult?.rejected).toBe(false);
  });

  it("records a funded result and closes the application on the day of the decision", () => {
    const document = run(
      submitted(),
      alice(
        actions.recordResult({
          funded: true,
          reason: "OTHER",
          decidedOn: at(30),
          amount: 40000,
          total: 82.5,
          points: [
            {
              id: "points-1",
              criterionId: "criterion-1",
              points: 42.5,
              comment: "Strong.",
            },
            { id: "points-2", criterionId: "criterion-2" },
          ],
          letterId: "evidence-letter",
        }),
      ),
    );
    expect(document.state.global.stage).toBe("DECIDED");
    expect(document.state.global.closedOn).toBe(at(30));
    expect(document.state.global.result).toStrictEqual({
      funded: true,
      reason: null,
      decidedOn: at(30),
      amount: 40000,
      total: 82.5,
      points: [
        {
          id: "points-1",
          criterionId: "criterion-1",
          points: 42.5,
          comment: "Strong.",
        },
        {
          id: "points-2",
          criterionId: "criterion-2",
          points: null,
          comment: null,
        },
      ],
      letterId: "evidence-letter",
      by: people[0].address,
    });
  });

  it("records a rejection with its reason", () => {
    const state = decided(false).state.global;
    expect(state.result).toStrictEqual({
      funded: false,
      reason: "BELOW_THRESHOLD",
      decidedOn: at(30),
      amount: null,
      total: null,
      points: [],
      letterId: null,
      by: people[0].address,
    });
  });

  it("refuses a rejection without a reason, and a result before submission", () => {
    refused(
      submitted(),
      alice(
        actions.recordResult({ funded: false, decidedOn: at(30), points: [] }),
      ),
      ReasonRequired,
    );
    refused(
      preparing(),
      alice(
        actions.recordResult({ funded: true, decidedOn: at(30), points: [] }),
      ),
      WrongStage,
    );
  });

  it("undoes a result recorded by mistake", () => {
    const kept = run(
      decided(),
      bob(actions.setKeepFilesUntil({ date: at(31) })),
    );
    expect(kept.state.global.keepFilesUntil).toBe(at(31));
    const undone = run(kept, alice(actions.undoResult()));
    expect(undone.state.global.stage).toBe("SUBMITTED");
    expect(undone.state.global.result).toBeNull();
    expect(undone.state.global.closedOn).toBeNull();
    expect(undone.state.global.keepFilesUntil).toBeNull();
    refused(submitted(), alice(actions.undoResult()), WrongStage);
  });

  it("keeps files longer only after a funded result", () => {
    refused(
      submitted(),
      bob(actions.setKeepFilesUntil({ date: at(31) })),
      NotFunded,
    );
    refused(
      decided(false),
      bob(actions.setKeepFilesUntil({ date: at(31) })),
      NotFunded,
    );
  });
});

describe("Grant Application v1 after: lessons", () => {
  it("adds a lesson, changes it in place, and removes it, in any stage", () => {
    const two = run(
      decided(),
      bob(actions.setLesson({ id: "lesson-1", text: "Start earlier." })),
      bob(
        actions.setLesson({
          id: "lesson-2",
          text: "Ask for the form sooner.",
          requirementId: "r1",
          criterionId: "criterion-1",
        }),
      ),
      bob(
        actions.setLesson({ id: "lesson-1", text: "Start two weeks earlier." }),
      ),
    );
    expect(two.state.global.lessons).toStrictEqual([
      {
        id: "lesson-1",
        text: "Start two weeks earlier.",
        requirementId: null,
        criterionId: null,
      },
      {
        id: "lesson-2",
        text: "Ask for the form sooner.",
        requirementId: "r1",
        criterionId: "criterion-1",
      },
    ]);
    const one = run(two, bob(actions.removeLesson({ id: "lesson-1" })));
    expect(one.state.global.lessons.map((each) => each.id)).toStrictEqual([
      "lesson-2",
    ]);
  });

  it("refuses to remove a lesson that is not there", () => {
    refused(
      preparing(),
      bob(actions.removeLesson({ id: "lesson-9" })),
      LessonNotFound,
    );
  });
});
