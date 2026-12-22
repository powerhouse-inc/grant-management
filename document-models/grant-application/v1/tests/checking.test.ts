import { describe, expect, it } from "vitest";
import {
  AiNotAllowed,
  BlockerStaysOpen,
  DuplicateId,
  FindingNotFound,
  PackageNotFound,
  PackageOutdated,
  ReasonRequired,
} from "../errors.js";
import {
  actions,
  alice,
  at,
  bob,
  drafting,
  job,
  pack,
  preparing,
  refused,
  run,
  submitted,
} from "./fixtures.js";

const fault = (
  id: string,
  blocks: boolean,
  more: { rowId?: string; quote?: string } = {},
) => ({
  id,
  check: "length",
  blocks,
  text: `Fault ${id}.`,
  ...more,
});

const checks = (day: number, ...findings: ReturnType<typeof fault>[]) =>
  job(actions.recordChecks({ findings, at: at(day) }));

const review = (...ids: string[]) =>
  job(
    actions.recordReview({
      findings: ids.map((id) => ({
        id,
        check: "clarity",
        text: `Remark ${id}.`,
      })),
      notReviewed: ["evidence-2"],
    }),
  );

describe("Grant Application v1 checking: recordChecks", () => {
  it("stores every finding as code's, and when the checks ran", () => {
    const document = run(
      preparing(),
      checks(
        7,
        fault("f-1", true, { rowId: "row-r1", quote: "too long" }),
        fault("f-2", false),
      ),
    );
    expect(document.state.global.checkedAt).toBe(at(7));
    expect(document.state.global.findings).toStrictEqual([
      {
        id: "f-1",
        from: "CODE",
        check: "length",
        blocks: true,
        rowId: "row-r1",
        quote: "too long",
        text: "Fault f-1.",
        state: "OPEN",
        because: null,
        fix: null,
        serious: null,
        criterionId: null,
      },
      {
        id: "f-2",
        from: "CODE",
        check: "length",
        blocks: false,
        rowId: null,
        quote: null,
        text: "Fault f-2.",
        state: "OPEN",
        because: null,
        fix: null,
        serious: null,
        criterionId: null,
      },
    ]);
  });

  it("is accepted from a person and unsigned too", () => {
    const fromPerson = run(
      preparing(),
      bob(actions.recordChecks({ findings: [], at: at(7) })),
    );
    expect(fromPerson.state.global.checkedAt).toBe(at(7));
    const unsigned = run(
      preparing(),
      actions.recordChecks({ findings: [], at: at(8) }),
    );
    expect(unsigned.state.global.checkedAt).toBe(at(8));
  });

  it("replaces the earlier coded findings and keeps the model's", () => {
    const document = run(
      drafting(),
      checks(7, fault("f-1", true), fault("f-2", false)),
      review("f-model"),
      checks(8, fault("f-3", false)),
    );
    expect(document.state.global.findings.map((each) => each.id)).toStrictEqual(
      ["f-model", "f-3"],
    );
    expect(document.state.global.checkedAt).toBe(at(8));
  });

  it("keeps a dismissal when a finding that does not block comes back", () => {
    const dismissed = run(
      preparing(),
      checks(7, fault("f-1", false), fault("f-2", false), fault("f-3", false)),
      bob(
        actions.closeFinding({
          id: "f-1",
          dismissed: true,
          because: "Agreed with the funder.",
        }),
      ),
      bob(
        actions.closeFinding({
          id: "f-2",
          dismissed: true,
          because: "Not relevant.",
        }),
      ),
      bob(actions.closeFinding({ id: "f-3", dismissed: false })),
      checks(8, fault("f-1", false), fault("f-2", true), fault("f-3", false)),
    );
    expect(
      dismissed.state.global.findings.map((each) => [
        each.id,
        each.state,
        each.because,
      ]),
    ).toStrictEqual([
      ["f-1", "DISMISSED", "Agreed with the funder."],
      ["f-2", "OPEN", null],
      ["f-3", "OPEN", null],
    ]);
  });
});

describe("Grant Application v1 checking: review", () => {
  const withPackage = () =>
    run(drafting(), bob(actions.addPackage(pack("pkg-2", "REVIEW"))));

  it("closes only the requested review and clears the reason on retry", () => {
    const ask = bob(actions.requestReview({ packageId: "pkg-2", at: at(6) }));
    const stop = (askedAt?: string, why = "Limit reached") =>
      job(actions.finishReview({ askedAt, at: at(7), why }));
    const pending = run(withPackage(), ask);
    refused(pending, stop(at(6), " "), ReasonRequired);
    expect(run(withPackage(), stop()).state.global.reviewStopped).toBeNull();
    expect(run(pending, stop(at(5))).state.global.reviewAskedAt).toBe(at(6));
    const done = run(pending, stop(at(6)));
    expect(done.state.global.reviewStopped).toEqual({
      at: at(7),
      why: "Limit reached",
    });
    expect(done.state.global.reviewAskedAt).toBeNull();
    expect(run(pending, stop()).state.global.reviewAskedAt).toBeNull();
    expect(run(done, ask).state.global.reviewStopped).toBeNull();
  });

  it("asks for a review of a current package", () => {
    const document = run(
      withPackage(),
      bob(actions.requestReview({ packageId: "pkg-2", at: at(6) })),
    );
    expect(document.state.global.reviewAskedAt).toBe(at(6));
  });

  it("refuses to ask without the AI rule, for a missing package, or for an outdated one", () => {
    const askFor = (packageId: string) =>
      bob(actions.requestReview({ packageId, at: at(6) }));
    refused(preparing(), askFor("pkg-review"), AiNotAllowed);
    refused(withPackage(), askFor("pkg-9"), PackageNotFound);
    const changed = run(
      withPackage(),
      bob(actions.skipRow({ rowId: "row-r2" })),
    );
    refused(changed, askFor("pkg-2"), PackageOutdated);
  });

  it("stores the review as the model's, never blocking, with what it was not shown", () => {
    const document = run(
      withPackage(),
      bob(actions.requestReview({ packageId: "pkg-2", at: at(6) })),
      job(
        actions.recordReview({
          findings: [
            {
              id: "f-model",
              check: "clarity",
              rowId: "row-r1",
              quote: "we will try",
              text: "The aim is vague.",
              fix: "Name the aim in one sentence.",
              serious: true,
              criterionId: "k1",
            },
          ],
          criteria: [
            {
              criterionId: "k1",
              name: "Excellence",
              standing: "WEAK",
              because: "The aim is not measured.",
              rowId: "row-r1",
              quote: "we will try",
            },
            {
              name: "Works in the open",
              standing: "MISSING",
              because: "Nothing says so.",
            },
          ],
          notReviewed: ["evidence-2", "evidence-3"],
        }),
      ),
    );
    expect(document.state.global.findings).toStrictEqual([
      {
        id: "f-model",
        from: "MODEL",
        check: "clarity",
        blocks: false,
        rowId: "row-r1",
        quote: "we will try",
        text: "The aim is vague.",
        state: "OPEN",
        because: null,
        fix: "Name the aim in one sentence.",
        serious: true,
        criterionId: "k1",
      },
    ]);
    expect(document.state.global.criteriaReviewed).toStrictEqual([
      {
        criterionId: "k1",
        name: "Excellence",
        standing: "WEAK",
        because: "The aim is not measured.",
        rowId: "row-r1",
        quote: "we will try",
      },
      {
        criterionId: null,
        name: "Works in the open",
        standing: "MISSING",
        because: "Nothing says so.",
        rowId: null,
        quote: null,
      },
    ]);
    // A ban takes a model's words out, these too.
    expect(
      run(document, job(actions.setAiRule({ rule: "BANNED" }))).state.global
        .criteriaReviewed,
    ).toBeNull();
    // A review that wasn't asked about criteria keeps none of an earlier one.
    expect(
      run(document, review("f-a")).state.global.criteriaReviewed,
    ).toBeNull();
    expect(document.state.global.notReviewed).toStrictEqual([
      "evidence-2",
      "evidence-3",
    ]);
    expect(document.state.global.reviewAskedAt).toBeNull();
  });

  it("replaces the earlier review and keeps the coded findings", () => {
    const document = run(
      drafting(),
      checks(7, fault("f-1", true)),
      review("f-a", "f-b"),
      review("f-c"),
    );
    expect(document.state.global.findings.map((each) => each.id)).toStrictEqual(
      ["f-1", "f-c"],
    );
    expect(document.state.global.findings[1].rowId).toBeNull();
  });

  it("keeps a person's dismissal when the same finding comes back", () => {
    const dismissed = run(
      drafting(),
      review("f-a", "f-b"),
      bob(
        actions.closeFinding({
          id: "f-a",
          dismissed: true,
          because: "The baseline is in annex 2.",
        }),
      ),
      bob(actions.closeFinding({ id: "f-b", dismissed: false })),
      review("f-a", "f-b", "f-c"),
    );
    expect(
      dismissed.state.global.findings.map((each) => [
        each.id,
        each.state,
        each.because,
      ]),
    ).toStrictEqual([
      ["f-a", "DISMISSED", "The baseline is in annex 2."],
      // Fixed is not kept: the reviewer found it again.
      ["f-b", "OPEN", null],
      ["f-c", "OPEN", null],
    ]);
  });

  it("leaves a newer request open when a review of an older one lands late", () => {
    const late = (askedAt?: string) =>
      job(
        actions.recordReview({
          findings: [{ id: "f-old", check: "clarity", text: "Old remark." }],
          notReviewed: [],
          ...(askedAt === undefined ? {} : { askedAt }),
        }),
      );
    const asked = run(
      withPackage(),
      bob(actions.requestReview({ packageId: "pkg-2", at: at(6) })),
    );
    const again = run(
      asked,
      bob(actions.addPackage(pack("pkg-3", "REVIEW"))),
      bob(actions.requestReview({ packageId: "pkg-3", at: at(8) })),
    );
    const document = run(again, late(at(6)));
    expect(document.state.global.reviewAskedAt).toBe(at(8));
    // The older review is still the latest one there is, until the newer lands.
    expect(document.state.global.findings.map((each) => each.id)).toEqual([
      "f-old",
    ]);
    expect(run(asked, late(at(6))).state.global.reviewAskedAt).toBeNull();
    // Left out, as an operation stored before it existed: any request ends.
    expect(run(again, late()).state.global.reviewAskedAt).toBeNull();
    const stopped = run(
      asked,
      job(actions.finishReview({ askedAt: at(6), at: at(7), why: "Limit." })),
    );
    expect(run(stopped, late(at(5))).state.global.reviewStopped).toStrictEqual({
      at: at(7),
      why: "Limit.",
    });
  });

  it("refuses a review until a decider allows AI", () => {
    refused(preparing(), review("f-a"), AiNotAllowed);
    refused(
      run(preparing(), alice(actions.setAiRule({ rule: "BANNED" }))),
      review("f-a"),
      AiNotAllowed,
    );
  });
});

describe("Grant Application v1 checking: closeFinding", () => {
  const found = () =>
    run(
      drafting(),
      checks(7, fault("f-1", true), fault("f-2", false)),
      review("f-3"),
    );

  it("marks a finding fixed, or dismisses it with a reason", () => {
    const document = run(
      found(),
      bob(actions.closeFinding({ id: "f-2", dismissed: false })),
      bob(
        actions.closeFinding({
          id: "f-3",
          dismissed: true,
          because: "A matter of taste.",
        }),
      ),
    );
    expect(
      document.state.global.findings.map((each) => [
        each.id,
        each.state,
        each.because,
      ]),
    ).toStrictEqual([
      ["f-1", "OPEN", null],
      ["f-2", "FIXED", null],
      ["f-3", "DISMISSED", "A matter of taste."],
    ]);
  });

  it("refuses a dismissal without a reason", () => {
    refused(
      found(),
      bob(actions.closeFinding({ id: "f-2", dismissed: true })),
      ReasonRequired,
    );
    refused(
      found(),
      bob(actions.closeFinding({ id: "f-2", dismissed: true, because: " " })),
      ReasonRequired,
    );
  });

  it("refuses a missing finding", () => {
    refused(
      found(),
      bob(actions.closeFinding({ id: "f-9", dismissed: false })),
      FindingNotFound,
    );
  });

  it("leaves a blocking finding open until the checks run again", () => {
    for (const dismissed of [true, false]) {
      refused(
        found(),
        alice(
          actions.closeFinding({
            id: "f-1",
            dismissed,
            because: "It is fine.",
          }),
        ),
        BlockerStaysOpen,
      );
    }
    const cleared = run(found(), checks(8, fault("f-2", false)));
    expect(cleared.state.global.findings.some((each) => each.blocks)).toBe(
      false,
    );
  });
});

describe("Grant Application v1 checking: logAiUse", () => {
  const use = (id: string, rowId?: string) =>
    job(
      actions.logAiUse({
        id,
        at: at(6),
        model: "model-a",
        purpose: "DRAFT",
        rowId,
      }),
    );

  it("logs each use of AI, after submission and under a ban too", () => {
    const document = run(
      submitted(),
      job(actions.setAiRule({ rule: "BANNED" })),
      use("use-1", "row-r1"),
      use("use-2"),
    );
    expect(document.state.global.aiUses).toStrictEqual([
      {
        id: "use-1",
        at: at(6),
        model: "model-a",
        purpose: "DRAFT",
        rowId: "row-r1",
      },
      {
        id: "use-2",
        at: at(6),
        model: "model-a",
        purpose: "DRAFT",
        rowId: null,
      },
    ]);
  });

  it("refuses an id that is already logged", () => {
    refused(run(preparing(), use("use-1")), use("use-1"), DuplicateId);
  });
});
