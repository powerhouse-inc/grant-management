/**
 * Proof 2 with invented cases and a stand-in model. It checks that the
 * cases run through Refresh and that the scoring follows the spec. It is no
 * proof of the app's judgement: that needs the owner's cases and a real
 * model (`bun proofs/run.ts conditions`).
 */
import { describe, expect, it } from "vitest";
import { readCases } from "./cases.js";
import {
  ConditionCases,
  runConditionCase,
  runConditions,
  scoreConditions,
  verdictOf,
  type ConditionCase,
} from "./conditions.js";

const CASES = readCases("proofs/cases/conditions.json", ConditionCases);
const byId = (id: string) =>
  CASES.find((each) => each.id === id) as ConditionCase;

describe("Proof 2: the harness and its scoring (invented cases, stand-in model)", () => {
  it("runs every committed case through Refresh, and they pass", async () => {
    const results = await runConditions(CASES);
    expect(results.map((each) => [each.id, each.verdict, each.madeBy])).toEqual(
      [
        ["country-listed", "RIGHT", "CODE"],
        ["country-not-listed", "RIGHT", "CODE"],
        ["employees-at-most", "RIGHT", "CODE"],
        ["country-not-on-file", "NOT_KNOWN", "CODE"],
        ["declared-by-the-signer", "RIGHT", "CODE"],
        ["no-earlier-award", "RIGHT", "CODE"],
        ["letter-of-support", "RIGHT", "MODEL"],
        ["claim-without-proof", "NOT_KNOWN", "MODEL"],
      ],
    );
    expect(scoreConditions(results)).toMatchObject({ passed: true, total: 8 });
  });

  it("judges a condition with a test by code, whatever the model would say", async () => {
    const result = await runConditionCase({
      ...byId("country-listed"),
      standIn: {
        outcome: "NOT_MET",
        why: "No.",
        from: null,
        page: null,
        words: null,
      },
    });
    expect(result).toMatchObject({
      outcome: "MET",
      madeBy: "CODE",
      verdict: "RIGHT",
    });
  });

  it("turns a model's claim whose words aren't on the page into not known", async () => {
    const result = await runConditionCase(byId("claim-without-proof"));
    expect(result).toMatchObject({
      outcome: "NOT_KNOWN",
      why: "No words from a source were given that prove it.",
    });
  });

  it("fails on one wrong judgement", async () => {
    const wrong = await runConditionCase({
      ...byId("letter-of-support"),
      standIn: {
        outcome: "NOT_MET",
        why: "The letter is from another site.",
        from: "evidence:support-letter",
        page: 1,
        words: "Old Mill Water Works supports the pilot",
      },
    });
    expect(wrong.verdict).toBe("WRONG");
    const right = await runConditions(CASES);
    expect(scoreConditions([...right, wrong]).passed).toBe(false);
  });

  it("allows not known only when the fact isn't on file", () => {
    expect(verdictOf({ outcome: "MET", factOnFile: false }, "NOT_KNOWN")).toBe(
      "NOT_KNOWN",
    );
    expect(verdictOf({ outcome: "MET", factOnFile: true }, "NOT_KNOWN")).toBe(
      "NOT_KNOWN_ON_FILE",
    );
    // "The signer declares it" says no more than "not known" about a condition the owner judged.
    expect(verdictOf({ outcome: "MET", factOnFile: true }, "TO_DECLARE")).toBe(
      "NOT_KNOWN_ON_FILE",
    );
    expect(
      verdictOf({ outcome: "TO_DECLARE", factOnFile: false }, "TO_DECLARE"),
    ).toBe("RIGHT");
    expect(verdictOf({ outcome: "MET", factOnFile: false }, "NOT_MET")).toBe(
      "WRONG",
    );
    expect(verdictOf({ outcome: "MET", factOnFile: false }, null)).toBe(
      "NOT_JUDGED",
    );
  });

  it("fails when the fact is on file and the app can't tell, and on no cases at all", async () => {
    const onFile = await runConditionCase({
      ...byId("country-not-on-file"),
      answer: { outcome: "MET", factOnFile: true },
    });
    expect(scoreConditions([onFile]).passed).toBe(false);
    expect(scoreConditions([]).passed).toBe(false);
  });
});
