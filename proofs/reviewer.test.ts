/**
 * Proof 3 with invented proposals and a stand-in reviewer. It checks that
 * the proposals reach the app's own reviewer as a package and that the
 * scoring follows the spec. It is no proof of the reviewer: that needs the
 * owner's declined application, the 30 public proposals and a real model
 * (`bun proofs/run.ts reviewer`).
 */
import { describe, expect, it } from "vitest";
import { readCases } from "./cases.js";
import {
  ReviewerCases,
  reasonFound,
  runReviewer,
  runReviewerCase,
  scoreReviewer,
  type ReviewerCase,
  type ReviewerResult,
} from "./reviewer.js";

const CASES = readCases("proofs/cases/reviewer.json", ReviewerCases);
const declined = CASES.find(
  (each) => each.reasons !== undefined,
) as ReviewerCase;

const verdict = (
  fund: boolean | null,
  outcome: "FUNDED" | "REJECTED",
): ReviewerResult => ({
  id: "v",
  outcome,
  stopped: null,
  findings: [],
  fund,
  reasons: null,
});
const reasons: ReviewerResult = {
  ...verdict(false, "REJECTED"),
  reasons: [{ text: "r", found: true }],
};

describe("Proof 3: the harness and its scoring (invented proposals, stand-in reviewer)", () => {
  it("runs every committed proposal through the reviewer, and they pass at the line", async () => {
    const results = await runReviewer(CASES);
    expect(results.every((each) => each.stopped === null)).toBe(true);
    expect(scoreReviewer(results)).toMatchObject({
      passed: true,
      reasonCases: 1,
      reasonsFound: 1,
      verdictCases: 5,
      verdictsRight: 4,
      needed: 4,
    });
  });

  it("shows the reviewer the proposal's answers and the call's criteria", async () => {
    let sent = "";
    await runReviewerCase(declined, {
      // The reviewer must be another model than the main one, or the app stops.
      name: (which) => (which === "REVIEWER" ? "reviewer-1" : "main-1"),
      complete: (request) => {
        sent = request.user;
        return Promise.resolve({
          text: JSON.stringify({ findings: [], fund: false }),
          model: "reviewer-1",
          costEur: 0,
        });
      },
    });
    expect(sent).toContain(
      "Our answer: We will place river sensors and see how they work.",
    );
    expect(sent).toContain("[II] Impact (50 points)");
  });

  it("finds a reason only among the first three findings", async () => {
    const late = {
      about: "Other",
      row: null,
      words: null,
      text: "Something else.",
    };
    const result = await runReviewerCase({
      ...declined,
      standIn: {
        findings: [late, late, late, ...(declined.standIn?.findings ?? [])],
        fund: false,
      },
    });
    expect(result.reasons?.every((each) => !each.found)).toBe(true);
    expect(scoreReviewer([result, verdict(true, "FUNDED")]).passed).toBe(false);
    expect(
      reasonFound({ signals: ["BASELINE"] }, [
        { check: "x", text: "no baseline" },
      ]),
    ).toBe(true);
  });

  it("needs 24 of 30 verdicts right", () => {
    const thirty = (right: number) =>
      Array.from({ length: 30 }, (_, index) =>
        verdict(index < right, "FUNDED"),
      );
    expect(scoreReviewer([reasons, ...thirty(24)])).toMatchObject({
      passed: true,
      needed: 24,
    });
    expect(scoreReviewer([reasons, ...thirty(23)]).passed).toBe(false);
  });

  it("counts no answer as wrong, and needs both parts of the proof", async () => {
    expect(scoreReviewer([reasons, verdict(null, "REJECTED")]).passed).toBe(
      false,
    );
    expect(scoreReviewer([verdict(true, "FUNDED")]).passed).toBe(false);
    expect(scoreReviewer([reasons]).passed).toBe(false);
    const silent = await runReviewerCase({ ...CASES[1], standIn: undefined });
    expect(silent).toMatchObject({ stopped: null, fund: null });
    expect(scoreReviewer([reasons, silent]).passed).toBe(false);
  });
});
