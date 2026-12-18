import { describe, expect, it } from "vitest";
import {
  AlreadyAnswered,
  BlockersOpen,
  DuplicateId,
  NotChecked,
  PackageNotFound,
  RowsNotConfirmed,
  WrongPackagePurpose,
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
  file,
  job,
  missed,
  noGo,
  pack,
  packed,
  people,
  preparing,
  ready,
  refused,
  request,
  run,
  statement,
  submitted,
  withdrawn,
} from "./fixtures.js";

const add = (
  id: string,
  purpose: "REVIEW" | "SUBMIT" | "ANSWER",
  callVersion = 1,
) => bob(actions.addPackage(pack(id, purpose, callVersion)));

const blocker = job(
  actions.recordChecks({
    findings: [
      { id: "f-1", check: "signature", blocks: true, text: "Not signed." },
    ],
    at: at(9),
  }),
);

describe("Grant Application v1 sending: addPackage", () => {
  it("records a review package in any stage, whatever is open", () => {
    const stuck = run(preparing(), blocker);
    for (const document of [
      considering(),
      stuck,
      noGo(),
      submitted(),
      decided(),
    ]) {
      const added = run(
        document,
        bob(
          actions.addPackage({
            ...pack("pkg-2", "REVIEW"),
            personalFileIds: ["evidence-cv"],
          }),
        ),
      );
      expect(added.state.global.packages.at(-1)).toStrictEqual({
        id: "pkg-2",
        purpose: "REVIEW",
        file,
        personalFileIds: ["evidence-cv"],
        builtAt: at(10),
        callVersion: 1,
        outdated: false,
      });
    }
  });

  it("marks a package built for another call version as outdated", () => {
    const document = run(preparing(), add("pkg-2", "REVIEW", 0));
    expect(document.state.global.packages.at(-1)?.outdated).toBe(true);
  });

  it("refuses an id that is taken", () => {
    refused(preparing(), add("pkg-review", "REVIEW"), DuplicateId);
  });

  it("records a package to submit once everything is in order", () => {
    const document = run(ready(), add("pkg-submit", "SUBMIT"));
    expect(document.state.global.packages.at(-1)).toMatchObject({
      id: "pkg-submit",
      purpose: "SUBMIT",
      outdated: false,
    });
  });

  it("refuses a package to submit unless the application is being prepared or was missed", () => {
    for (const document of [
      considering(),
      noGo(),
      submitted(),
      answering(),
      decided(),
      withdrawn(),
    ]) {
      refused(document, add("pkg-2", "SUBMIT"), WrongStage);
    }
  });

  it("records a package to submit for a missed application that was ready", () => {
    const document = run(missed(ready()), add("pkg-submit", "SUBMIT"));
    expect(document.state.global.stage).toBe("MISSED");
    expect(document.state.global.packages.at(-1)?.purpose).toBe("SUBMIT");
    refused(missed(), add("pkg-submit", "SUBMIT"), NotChecked);
  });

  it("refuses a package to submit without current checks", () => {
    refused(preparing(), add("pkg-2", "SUBMIT"), NotChecked);
    const changedAfterChecks = run(
      ready(),
      bob(actions.reopenRow({ rowId: "row-r2" })),
    );
    refused(changedAfterChecks, add("pkg-2", "SUBMIT"), NotChecked);
  });

  it("refuses a package to submit while a blocking finding is open", () => {
    refused(run(ready(), blocker), add("pkg-2", "SUBMIT"), BlockersOpen);
  });

  it("refuses a package to submit until every mandatory row is confirmed", () => {
    const unconfirmed = run(
      preparing(),
      bob(
        actions.writeRow({
          rowId: "row-r1",
          statements: [statement("s-1")],
          evidenceIds: [],
        }),
      ),
      job(actions.recordChecks({ findings: [], at: at(9) })),
    );
    refused(unconfirmed, add("pkg-2", "SUBMIT"), RowsNotConfirmed);
    const optionalLeftOpen = run(
      unconfirmed,
      bob(actions.confirmRow({ rowId: "row-r1" })),
      job(actions.recordChecks({ findings: [], at: at(10) })),
      add("pkg-2", "SUBMIT"),
    );
    expect(optionalLeftOpen.state.global.packages).toHaveLength(2);
  });

  it("records a package that answers the funder once the rows asked for are confirmed", () => {
    const reopened = run(
      answering(),
      bob(actions.reopenRow({ rowId: "row-r1" })),
    );
    refused(reopened, add("pkg-answer", "ANSWER"), RowsNotConfirmed);
    const confirmed = run(
      reopened,
      bob(actions.confirmRow({ rowId: "row-r1" })),
      add("pkg-answer", "ANSWER"),
    );
    expect(confirmed.state.global.packages.at(-1)?.purpose).toBe("ANSWER");
  });

  it("refuses a package that answers the funder while no request is open", () => {
    for (const document of [preparing(), submitted()]) {
      refused(document, add("pkg-answer", "ANSWER"), WrongStage);
    }
  });
});

describe("Grant Application v1 sending: the submission", () => {
  it("records the submission, who recorded it and the reference", () => {
    const state = submitted().state.global;
    expect(state.stage).toBe("SUBMITTED");
    expect(state.submission).toStrictEqual({
      packageId: "pkg-submit",
      at: at(11),
      by: people[0].address,
      reference: "REF-1",
    });
  });

  it("never refuses because the package is outdated", () => {
    const document = run(
      packed(),
      bob(actions.reopenRow({ rowId: "row-r2" })),
      alice(actions.markSubmitted({ packageId: "pkg-submit", at: at(11) })),
    );
    expect(document.state.global.packages.at(-1)).toMatchObject({
      id: "pkg-submit",
      outdated: true,
    });
    expect(document.state.global.stage).toBe("SUBMITTED");
    expect(document.state.global.submission?.reference).toBeNull();
  });

  it("records a submission that was made in time for a missed application", () => {
    const document = run(
      missed(packed()),
      alice(actions.markSubmitted({ packageId: "pkg-submit", at: at(19) })),
    );
    expect(document.state.global.stage).toBe("SUBMITTED");
    expect(document.state.global.closedOn).toBeNull();
  });

  it("refuses a package that was not built to submit", () => {
    for (const document of [preparing(), missed()]) {
      const next = refused(
        document,
        alice(actions.markSubmitted({ packageId: "pkg-review", at: at(11) })),
        WrongPackagePurpose,
      );
      expect(next.operations.global.at(-1)?.error).toBe(
        "Record a submission with a package that was built to submit.",
      );
    }
  });

  it("refuses a package that is not there, and a stage that is not preparing or missed", () => {
    refused(
      preparing(),
      alice(actions.markSubmitted({ packageId: "pkg-9", at: at(11) })),
      PackageNotFound,
    );
    for (const document of [considering(), noGo(), submitted(), withdrawn()]) {
      refused(
        document,
        alice(actions.markSubmitted({ packageId: "pkg-review", at: at(11) })),
        WrongStage,
      );
    }
  });

  it("undoes a submission recorded by mistake, and lets rows change again", () => {
    const document = run(
      submitted(),
      alice(actions.undoSubmission()),
      bob(actions.reopenRow({ rowId: "row-r1" })),
    );
    expect(document.state.global.stage).toBe("PREPARING");
    expect(document.state.global.submission).toBeNull();
    expect(document.state.global.packages.every((each) => each.outdated)).toBe(
      true,
    );
  });

  it("keeps a submission the funder already answered, even after the request is closed", () => {
    const closed = run(
      answering(),
      bob(actions.addPackage(pack("pkg-answer", "ANSWER"))),
      bob(
        actions.markRequestAnswered({
          id: "request-1",
          answeredAt: at(23),
          packageId: "pkg-answer",
        }),
      ),
    );
    expect(closed.state.global.stage).toBe("SUBMITTED");
    refused(closed, alice(actions.undoSubmission()), AlreadyAnswered);
  });

  it("undoes a submission once a request recorded by mistake is removed", () => {
    refused(answering(), alice(actions.undoSubmission()), AlreadyAnswered);
    const document = run(
      answering(),
      bob(actions.removeRequest({ id: "request-1" })),
      alice(actions.undoSubmission()),
    );
    expect(document.state.global.stage).toBe("PREPARING");
    expect(document.state.global.submission).toBeNull();
  });

  it("withdraws an application that is being prepared or was submitted", () => {
    for (const document of [preparing(), submitted(), answering()]) {
      const gone = run(document, alice(actions.withdraw({ at: at(25) })));
      expect(gone.state.global.stage).toBe("WITHDRAWN");
      expect(gone.state.global.closedOn).toBe(at(25, 0));
    }
    for (const document of [considering(), noGo(), decided(), withdrawn()]) {
      refused(document, alice(actions.withdraw({ at: at(25) })), WrongStage);
    }
  });

  it("answers a second request with its own rows", () => {
    const document = run(
      answering(),
      bob(actions.recordRequest(request("request-2", ["row-r2"]))),
      bob(actions.reopenRow({ rowId: "row-r2" })),
    );
    refused(document, add("pkg-answer", "ANSWER"), RowsNotConfirmed);
  });
});
