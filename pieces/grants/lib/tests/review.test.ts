import { describe, expect, it } from "vitest";
import { TYPES } from "../documents.js";
import { MOST_FINDINGS, askReviewer, review } from "../jobs/review.js";
import type { ApplicationState } from "../documents.js";
import type { Doc } from "../ports.js";
import {
  BRIEF,
  CALL_PAGE,
  ROWS,
  brokenOn,
  scene,
  type SceneOptions,
} from "./scene.js";
import {
  APPLICATION,
  CALL,
  EVIDENCE,
  NOW,
  OPEN,
  PRIVATE,
  REF_A,
  REF_B,
  SETTINGS,
  asAlice,
  world,
  type World,
} from "./world.js";

const EXTRACT = "Northwind Storage d.o.o., registered in Ljubljana in 2021.";
const ANSWER = "We install a battery at one site and measure it for a year.";

/**
 * An application with an answer, a budget, an open file, a CV and a file
 * without text, a package built from it, and a review asked for.
 */
function packed(options: SceneOptions = {}): World {
  const w = scene({
    stage: "PREPARING",
    applicationRule: "ALLOWED",
    ...options,
  })
    .file("extract", OPEN, [EXTRACT])
    .file("cv", { kind: "CV", confidential: true, personal: true }, [
      "SECRET of a CV",
    ])
    .put(
      TYPES.evidence,
      "scan",
      "drive-company",
      EVIDENCE.setFile({
        file: { ref: REF_B, name: "scan.png", mimeType: "image/png" },
        at: NOW,
        ...OPEN,
      }),
    );
  return w.act(
    "application",
    asAlice(
      APPLICATION.writeRow({
        rowId: ROWS.A,
        statements: [
          {
            id: "s1",
            text: ANSWER,
            sources: [{ kind: "PERSON", seenAt: NOW }],
          },
        ],
        evidenceIds: [],
      }),
    ),
    asAlice(
      APPLICATION.writeRow({
        rowId: ROWS.B,
        statements: [],
        evidenceIds: ["extract", "cv", "scan", "gone"],
      }),
    ),
    asAlice(APPLICATION.skipRow({ rowId: ROWS.D })),
    asAlice(
      APPLICATION.setBudgetLine({
        id: "b1",
        category: "Battery",
        description: "A 2 MWh unit",
        amount: 90000,
        eligible: true,
      }),
    ),
    asAlice(
      APPLICATION.setBudgetLine({
        id: "b2",
        category: "Party",
        description: "Opening day",
        amount: 1000,
        eligible: false,
      }),
    ),
    asAlice(APPLICATION.setRequested({ requested: 60000 })),
    asAlice(
      APPLICATION.addPackage({
        id: "pkg",
        purpose: "REVIEW",
        file: { ref: REF_A, name: "package.zip", mimeType: "application/zip" },
        personalFileIds: ["cv", "passport"],
        builtAt: NOW,
        callVersion: w.call("call").version,
      }),
    ),
    asAlice(APPLICATION.requestReview({ packageId: "pkg", at: NOW })),
  );
}

const finding = (over: object = {}) => ({
  about: "Excellence",
  row: `row:${ROWS.A}`,
  words: "measure it for a year",
  text: "The answer names no baseline to measure against.",
  ...over,
});

describe("Review", () => {
  it("does nothing without an application or without a request", async () => {
    expect(await review(world().ports, "nothing")).toMatchObject({
      skipped: "NO_APPLICATION",
    });
    const w = scene({ stage: "PREPARING", applicationRule: "ALLOWED" });
    expect(await review(w.ports, "application")).toMatchObject({
      skipped: "NOT_ASKED",
    });
    expect(w.sent).toEqual([]);
  });

  it("asks the other model, stores its findings and lists what it wasn't shown", async () => {
    const w = packed().reply({ findings: [finding()], fund: false });
    const result = await review(w.ports, "application");
    expect(result).toEqual({
      findings: 1,
      notReviewed: ["cv", "gone", "passport", "scan"],
    });
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0].which).toBe("REVIEWER");

    const state = w.application("application");
    expect(state.reviewAskedAt).toBeNull();
    expect(state.notReviewed).toEqual(["cv", "gone", "passport", "scan"]);
    expect(
      state.findings.filter((each) => each.from === "MODEL"),
    ).toMatchObject([
      {
        check: "Excellence",
        rowId: ROWS.A,
        quote: "measure it for a year",
        blocks: false,
        state: "OPEN",
      },
    ]);
    // By criterion, once more for one without an answer, then the rest.
    expect(state.aiUses).toMatchObject(
      Array.from({ length: 3 }, () => ({
        purpose: "REVIEW",
        model: "review-model-1",
      })),
    );
  });

  it("never stores the reviewer's yes or no", async () => {
    const w = packed().reply({ findings: [finding()], fund: true });
    const result = await review(w.ports, "application");
    expect(JSON.stringify(result)).not.toContain("fund");
    expect(JSON.stringify(w.written)).not.toMatch(/"fund"|wouldFund|verdict/);
    expect(JSON.stringify(w.application("application"))).not.toContain(
      '"fund"',
    );
  });

  it("gives the proof of the reviewer the yes or no, without a write of its own", async () => {
    const w = packed().reply({ findings: [finding()], fund: true });
    const application = (await w.ports.documents.get(
      "application",
    )) as Doc<ApplicationState>;
    const answer = await askReviewer(w.ports, application);
    expect(answer).toMatchObject({ ok: true, fund: true });
    expect(new Set(w.wrote("application"))).toEqual(new Set(["LOG_AI_USE"]));
  });

  it("shows the reviewer the call and the package, and nothing else", async () => {
    const w = packed().reply({ findings: [], fund: null });
    await review(w.ports, "application");
    const { user } = w.sent[0];
    // The call's text and its award criteria.
    expect(user).toContain("call for clean energy storage pilots");
    expect(w.asides[0].user).toContain("c1: [I] Excellence (50 points)");
    // The package: each answer, the files named by their block, the budget.
    expect(user).toContain(`key=row:${ROWS.A}`);
    expect(user).toContain(`Our answer: ${ANSWER}`);
    expect(user).toContain("The file in the block evidence:extract.");
    expect(user).toContain(EXTRACT);
    expect(user).toContain("Battery, A 2 MWh unit: 90000");
    expect(user).toContain("Party, Opening day: 1000 (not eligible)");
    expect(user).toContain("Total: 91000");
    expect(user).toContain("Requested: 60000");
    expect(user).toContain("Our answer: (none)");
    // A row marked not needed is not in the package.
    expect(user).not.toContain(`key=row:${ROWS.D}`);
    // Nothing else of ours: no brief, no facts, no private file.
    const text = w.sentText();
    expect(text).not.toContain(BRIEF.problem);
    expect(text).not.toContain("Battery storage systems for clean energy");
    expect(text).not.toContain("SECRET");
    expect(text).not.toContain("cv.pdf");
    expect(w.pagesRead).not.toContain("cv|");
  });

  it("shows no private file of any kind, and lists each one", async () => {
    const w = packed();
    for (const [name, labels] of PRIVATE) {
      w.file(name, labels, [`SECRET of ${name}`]);
    }
    w.file("kept", OPEN, ["SECRET of a kept file"]).act(
      "settings",
      asAlice(
        SETTINGS.keepFromModels({ id: "k1", documentId: "kept", at: NOW }),
      ),
    );
    w.act(
      "application",
      asAlice(
        APPLICATION.writeRow({
          rowId: ROWS.B,
          statements: [],
          evidenceIds: ["extract", "kept", ...PRIVATE.map(([name]) => name)],
        }),
      ),
      asAlice(
        APPLICATION.addPackage({
          id: "pkg-2",
          purpose: "REVIEW",
          file: { ref: REF_A, name: "p.zip", mimeType: "application/zip" },
          personalFileIds: [],
          builtAt: "2027-03-01T07:00:00.000Z",
          callVersion: w.call("call").version,
        }),
      ),
      asAlice(APPLICATION.requestReview({ packageId: "pkg-2", at: NOW })),
    ).reply({ findings: [] });
    const result = await review(w.ports, "application");
    expect(result.notReviewed).toEqual(
      ["kept", ...PRIVATE.map(([name]) => name)].toSorted(),
    );
    expect(w.sentText()).not.toContain("SECRET");
    for (const [name] of PRIVATE) expect(w.pagesRead).not.toContain(`${name}|`);
    expect(w.pagesRead).not.toContain("kept|");
  });

  it("keeps a finding without a quote that isn't ours, and without a row it doesn't know", async () => {
    const many = Array.from({ length: MOST_FINDINGS + 5 }, (_, index) =>
      finding({ row: null, words: null, text: `Fault ${index}.` }),
    );
    const w = packed().reply({
      findings: [
        finding({ words: "words that are nowhere" }),
        finding({ row: "row:unknown", words: "measure it for a year" }),
        finding({ row: "budget", words: "A 2 MWh unit: 90000" }),
        finding({ row: null, words: "no row at all" }),
        null,
        { about: "", text: "No subject." },
        ...many,
      ],
    });
    const result = await review(w.ports, "application");
    expect(result.findings).toBe(MOST_FINDINGS);
    const stored = w
      .application("application")
      .findings.filter((each) => each.from === "MODEL");
    expect(stored.slice(0, 4)).toMatchObject([
      { rowId: ROWS.A, quote: null },
      { rowId: null, quote: null },
      { rowId: null, quote: null },
      { rowId: null, quote: null },
    ]);
  });
});

describe("Review writes no model text where AI isn't allowed", () => {
  it.each(["BANNED", "NOT_STATED"] as const)(
    "closes the request when the application says %s",
    async (rule) => {
      const w = packed();
      w.act("application", asAlice(APPLICATION.setAiRule({ rule })));
      const result = await review(w.ports, "application");
      expect(result).toEqual({
        findings: 0,
        notReviewed: [],
        stopped: "AI_RULE",
      });
      expect(w.sent).toEqual([]);
      expect(w.pagesRead).toEqual([]);
      expect(w.application("application").reviewStopped?.why).toContain(
        "AI rule",
      );
    },
  );

  it("reviews nothing when the call bans AI and the application still says allowed", async () => {
    const w = packed();
    w.act("call", CALL.setCallAiRule({ rule: "BANNED" }));
    const result = await review(w.ports, "application");
    expect(result).toMatchObject({ findings: 0, stopped: "AI_RULE" });
    expect(w.sent).toEqual([]);
    expect(w.application("application").reviewStopped?.why).toContain(
      "AI rule",
    );
  });

  it("stores nothing when a ban arrives while the reviewer reads", async () => {
    const w = packed();
    w.reply(() => {
      w.act("application", APPLICATION.setAiRule({ rule: "BANNED" }));
      return JSON.stringify({ findings: [finding()] });
    });
    expect(await review(w.ports, "application")).toMatchObject({
      findings: 0,
      stopped: "AI_RULE",
    });
    expect(
      w
        .application("application")
        .findings.filter((each) => each.from === "MODEL"),
    ).toEqual([]);
  });
});

describe("Review stops cleanly", () => {
  it("won't let the model that drafted review", async () => {
    const w = packed();
    w.modelNames.REVIEWER = w.modelNames.MAIN;
    expect(await review(w.ports, "application")).toMatchObject({
      stopped: "SAME_MODEL",
    });
    expect(w.sent).toEqual([]);
    expect(w.application("application").reviewAskedAt).toBeNull();
  });

  it("reviews nothing once the package is out of date", async () => {
    const w = packed();
    w.act(
      "application",
      asAlice(
        APPLICATION.writeRow({
          rowId: ROWS.A,
          statements: [
            {
              id: "s2",
              text: "Changed.",
              sources: [{ kind: "PERSON", seenAt: NOW }],
            },
          ],
          evidenceIds: [],
        }),
      ),
    );
    expect(await review(w.ports, "application")).toMatchObject({
      stopped: "NO_PACKAGE",
    });
    expect(w.sent).toEqual([]);
  });

  it("stops at the spending limit, on an answer without shape, and without the call or the settings", async () => {
    const limit = packed();
    await limit.ports.writer.execute("settings", [
      SETTINGS.recordSpending({ month: "2027-03", eur: 100 }),
    ]);
    expect(await review(limit.ports, "application")).toMatchObject({
      stopped: "SPENDING_LIMIT",
    });

    const bad = packed().reply("no json");
    expect(await review(bad.ports, "application")).toMatchObject({
      stopped: "BAD_ANSWER",
    });
    expect(bad.wrote("application").at(-1)).toBe("FINISH_REVIEW");
    expect(bad.wrote("application")).not.toContain("RECORD_REVIEW");

    const noCall = packed();
    noCall.entries.delete("call");
    expect(await review(noCall.ports, "application")).toMatchObject({
      stopped: "NO_CALL",
    });

    const noSettings = packed();
    noSettings.entries.delete("settings");
    expect(await review(noSettings.ports, "application")).toMatchObject({
      stopped: "NOT_READABLE",
    });
    for (const example of [limit, bad, noCall, noSettings]) {
      const state = example.application("application");
      expect(state.reviewAskedAt).toBeNull();
      expect(state.reviewStopped?.why).toBeTruthy();
    }
  });

  it("reviews a package without a budget and a call without files or criteria", async () => {
    const w = scene({ stage: "PREPARING", applicationRule: "ALLOWED" });
    w.put(
      TYPES.call,
      "bare",
      "drive-company",
      CALL.setCallAiRule({ rule: "ALLOWED" }),
    )
      .put(
        TYPES.application,
        "second",
        "drive-company",
        APPLICATION.setCall({
          callId: "bare",
          companyId: "company",
          role: "ALONE",
          people: [
            {
              address: "0x00000000000000000000000000000000000000a1",
              name: "Alice Example",
              mayDecide: true,
            },
          ],
        }),
        asAlice(APPLICATION.setAiRule({ rule: "ALLOWED" })),
        asAlice(
          APPLICATION.addPackage({
            id: "pkg",
            purpose: "REVIEW",
            file: { ref: REF_A, name: "p.zip", mimeType: "application/zip" },
            personalFileIds: [],
            builtAt: NOW,
            callVersion: 0,
          }),
        ),
        asAlice(APPLICATION.requestReview({ packageId: "pkg", at: NOW })),
      )
      .reply({ findings: [finding({ row: null, words: null })] });
    expect(await review(w.ports, "second")).toEqual({
      findings: 1,
      notReviewed: [],
    });
    expect(w.sent[0].user).toBe("");
    expect(CALL_PAGE).toContain("Excellence");
  });
});

describe("Review when the server fails", () => {
  it("passes the error on, so the step is tried again", async () => {
    const w = packed().reply({ fund: true, findings: [] });
    await expect(
      review(brokenOn(w, "RECORD_REVIEW"), "application"),
    ).rejects.toThrow("The server is gone.");
  });
});

describe("Review and an application with two packages", () => {
  it("goes by the personal files of the newest package", async () => {
    const w = packed();
    w.act(
      "application",
      asAlice(
        APPLICATION.addPackage({
          id: "pkg-newer",
          purpose: "REVIEW",
          file: { ref: REF_A, name: "p.zip", mimeType: "application/zip" },
          personalFileIds: ["employment-form"],
          builtAt: "2027-03-02T09:00:00.000Z",
          callVersion: w.call("call").version,
        }),
      ),
      asAlice(
        APPLICATION.addPackage({
          id: "pkg-older",
          purpose: "REVIEW",
          file: { ref: REF_A, name: "p.zip", mimeType: "application/zip" },
          personalFileIds: ["old-cv"],
          builtAt: "2027-02-01T09:00:00.000Z",
          callVersion: w.call("call").version,
        }),
      ),
    ).reply({ fund: true, findings: [] });
    const result = await review(w.ports, "application");
    expect(result.notReviewed).toContain("employment-form");
    expect(result.notReviewed).not.toContain("passport");
    expect(result.notReviewed).not.toContain("old-cv");
  });
});

describe("Review never loses an earlier review or a person's word on it", () => {
  /** A package reviewed once, with one finding. */
  const dismissed = (): World =>
    packed().reply({ findings: [finding()], fund: false });

  it("stops with a reason on an answer without findings, and keeps the review before it", async () => {
    const w = dismissed();
    await review(w.ports, "application");
    const first = w
      .application("application")
      .findings.find((each) => each.from === "MODEL");
    w.act(
      "application",
      asAlice(
        APPLICATION.closeFinding({
          id: first!.id,
          dismissed: true,
          because: "The baseline is in annex 2.",
        }),
      ),
      asAlice(
        APPLICATION.requestReview({
          packageId: "pkg",
          at: "2027-03-01T07:00:00.000Z",
        }),
      ),
    );
    for (const weak of ['{"error":"context window exceeded"}', "{}"]) {
      w.reply(weak);
      expect(await review(w.ports, "application")).toMatchObject({
        stopped: "BAD_ANSWER",
      });
      const state = w.application("application");
      expect(state.reviewStopped?.why).toBe(
        "The reviewer did not return a usable answer.",
      );
      expect(
        state.findings.filter((each) => each.from === "MODEL"),
      ).toMatchObject([
        {
          id: first!.id,
          state: "DISMISSED",
          because: "The baseline is in annex 2.",
        },
      ]);
      w.act(
        "application",
        asAlice(
          APPLICATION.requestReview({
            packageId: "pkg",
            at: "2027-03-01T08:00:00.000Z",
          }),
        ),
      );
    }
  });

  it("keeps a dismissal when the next review finds the same fault, and only then", async () => {
    const w = dismissed();
    await review(w.ports, "application");
    const first = w
      .application("application")
      .findings.find((each) => each.from === "MODEL");
    w.act(
      "application",
      asAlice(
        APPLICATION.closeFinding({
          id: first!.id,
          dismissed: true,
          because: "The baseline is in annex 2.",
        }),
      ),
      asAlice(
        APPLICATION.requestReview({
          packageId: "pkg",
          at: "2027-03-01T07:00:00.000Z",
        }),
      ),
    );
    // The same fault, written with other spaces and capitals, and a new one twice.
    const fresh = finding({
      text: "The answer gives no budget for the measuring.",
    });
    w.reply({
      findings: [
        finding({
          about: "excellence ",
          text: "The answer names  no baseline to measure against",
        }),
        fresh,
        fresh,
      ],
      fund: false,
    });
    await review(w.ports, "application");
    const model = w
      .application("application")
      .findings.filter((each) => each.from === "MODEL");
    expect(model.map((each) => [each.id === first!.id, each.state])).toEqual([
      [true, "DISMISSED"],
      [false, "OPEN"],
      [false, "OPEN"],
    ]);
    expect(model[0].because).toBe("The baseline is in annex 2.");
    // Two findings that read the same keep ids of their own.
    expect(new Set(model.map((each) => each.id)).size).toBe(3);
  });

  it("leaves a newer request open when the review of an older package lands late", async () => {
    const w = packed();
    const later = "2027-03-01T06:05:00.000Z";
    w.reply(() => {
      // While the reviewer reads, the person builds a new package and asks again.
      w.act(
        "application",
        asAlice(
          APPLICATION.addPackage({
            id: "pkg-2",
            purpose: "REVIEW",
            file: { ref: REF_A, name: "p2.zip", mimeType: "application/zip" },
            personalFileIds: [],
            builtAt: later,
            callVersion: w.call("call").version,
          }),
        ),
        asAlice(APPLICATION.requestReview({ packageId: "pkg-2", at: later })),
      );
      return JSON.stringify({
        findings: [finding({ text: "About the old package." })],
        fund: false,
      });
    });
    await review(w.ports, "application");
    expect(w.application("application").reviewAskedAt).toBe(later);
    // The queued run reviews the newer package and ends that request.
    w.reply({ findings: [], fund: false });
    expect(await review(w.ports, "application")).not.toHaveProperty("skipped");
    const state = w.application("application");
    expect(state.reviewAskedAt).toBeNull();
    expect(state.findings.filter((each) => each.from === "MODEL")).toEqual([]);
  });
});

describe("Review by criterion", () => {
  const strong = {
    id: "c1",
    standing: "STRONG",
    because: "The answer measures the battery for a year.",
    row: `row:${ROWS.A}`,
    words: "measure it for a year",
  };

  it("stores how each criterion stands, and its faults before the others, the serious first", async () => {
    const w = packed().reply({
      findings: [finding({ about: "Budget", text: "The sums disagree." })],
    });
    w.side.criteria = {
      criteria: [
        {
          ...strong,
          standing: "WEAK",
          faults: [
            { text: "No baseline is named.", fix: "Name the baseline." },
            {
              text: "No partner is named.",
              fix: "Name the site's owner.",
              serious: true,
              row: `row:${ROWS.A}`,
              words: "words that are nowhere",
            },
            { fix: "No fault at all." },
          ],
        },
      ],
    };
    await review(w.ports, "application");
    const state = w.application("application");
    expect(w.asides).toHaveLength(1);
    const [criterion] = w.call("call").criteria;
    expect(state.criteriaReviewed).toMatchObject([
      {
        criterionId: criterion.id,
        name: "Excellence",
        standing: "WEAK",
        because: strong.because,
        rowId: ROWS.A,
        quote: "measure it for a year",
      },
    ]);
    expect(
      state.findings.filter((each) => each.from === "MODEL"),
    ).toMatchObject([
      {
        check: "Excellence",
        text: "No partner is named.",
        fix: "Name the site's owner.",
        serious: true,
        criterionId: criterion.id,
        quote: null,
      },
      { check: "Excellence", text: "No baseline is named.", serious: null },
      { check: "Budget", criterionId: null },
    ]);
    // The second ask is told what the first found.
    expect(w.sent[0].user).toContain("No baseline is named.\nNo partner");
  });

  it("asks once more for a criterion without an answer, or a strong one without words of ours", async () => {
    const answers: object[] = [
      { criteria: [{ ...strong, words: "words that are nowhere" }] },
      { criteria: [strong] },
      { findings: [] },
    ];
    const w = packed().reply(...answers);
    w.side.criteria = null;
    await review(w.ports, "application");
    expect(w.sent).toHaveLength(3);
    expect(w.application("application").criteriaReviewed).toMatchObject([
      { standing: "STRONG", quote: "measure it for a year" },
    ]);
  });

  it("leaves out a criterion that never got a sound answer", async () => {
    const w = packed().reply({ findings: [] });
    w.side.criteria = { criteria: [{ ...strong, words: null }, null] };
    await review(w.ports, "application");
    expect(w.asides).toHaveLength(2);
    expect(w.application("application").criteriaReviewed).toEqual([]);
  });

  it("judges by what the call says it wants when it lists no criteria", async () => {
    const w = packed();
    w.act(
      "call",
      CALL.recordReading({
        conditions: [],
        requirements: [],
        criteria: [],
        points: [
          {
            kind: "AIM",
            text: "It wants storage that others can copy.",
            source: { fileId: "f1", page: 1, words: "clean energy storage" },
          },
          {
            kind: "FUNDED",
            text: "It pays for hardware.",
            source: { fileId: "f1", page: 1, words: "clean energy storage" },
          },
        ],
        readWith: "main-model-1",
      }),
    );
    // The reading left no item, so no answer of ours can be quoted.
    w.side.criteria = { criteria: [{ ...strong, standing: "WEAK" }] };
    w.reply({ findings: [] });
    const application = (await w.ports.documents.get(
      "application",
    )) as Doc<ApplicationState>;
    expect(await askReviewer(w.ports, application)).toMatchObject({
      criteria: [
        { name: "It wants storage that others can copy.", standing: "WEAK" },
      ],
    });
    expect(w.asides[0].user).not.toContain("It pays for hardware.");
  });

  it("stops when the first ask fails, and stores nothing", async () => {
    const w = packed().reply("no json");
    w.side.criteria = null;
    expect(await review(w.ports, "application")).toMatchObject({
      stopped: "BAD_ANSWER",
    });
    expect(w.application("application").criteriaReviewed).toBeNull();
  });

  it("shows the first pages of a long file, and says so", async () => {
    const w = packed()
      .file("extract", OPEN, ["First page.", "x".repeat(50_000)])
      .reply({ findings: [] });
    await review(w.ports, "application");
    expect(w.sent[0].user).toContain("a long one: you see its first pages");
    expect(w.sent[0].user).not.toContain("x".repeat(50));
  });
});
