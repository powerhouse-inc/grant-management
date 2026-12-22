/**
 * The match cases with a stand-in model. It checks that the cases run
 * through the app's Match and that the scoring is right. It says nothing
 * about the app's judgement: that needs the owner's cases and a real model
 * (`bun proofs/run.ts match`).
 */
import { describe, expect, it } from "vitest";
import { readCases } from "./cases.js";
import { MatchCases, matchReport, runMatches, scoreMatches } from "./match.js";

const CASES = readCases("proofs/cases/match.json", MatchCases);

describe("The match cases: the harness and its scoring (invented cases, stand-in model)", () => {
  it("runs every committed case through Match, twice, and they pass", async () => {
    const results = await runMatches(CASES, undefined, 2);
    expect(
      results.map((each) => [each.id, each.runs.map((run) => run.verdict)]),
    ).toEqual([
      ["fits-and-both-gain", ["MATCH", "MATCH"]],
      ["wrong-trade", ["NO_MATCH", "NO_MATCH"]],
      ["a-condition-nobody-recorded", ["UNSURE", "UNSURE"]],
      ["money-for-a-finished-product", ["MATCH", "MATCH"]],
      ["pays-nothing", ["NO_MATCH", "NO_MATCH"]],
    ]);
    expect(scoreMatches(results)).toEqual({
      passed: true,
      right: 10,
      total: 10,
      unsteady: [],
    });
    expect(matchReport(results)).toMatch(/PASS$/);
  });

  it("fails on a wrong label or question, and says why", async () => {
    const [first] = CASES;
    const results = await runMatches([
      {
        ...first,
        expect: { verdict: "UNSURE", questions: { FIT: "NOT_MET" } },
      },
    ]);
    expect(scoreMatches(results).passed).toBe(false);
    const report = matchReport(results);
    expect(report).toContain("expected UNSURE, got MATCH");
    expect(report).toContain("FIT: expected NOT_MET, got MET");
    expect(report).toMatch(/FAIL$/);
  });

  it("names a case whose label changes between runs", () => {
    const run = (verdict: "MATCH" | "UNSURE" | null, wrong: string[] = []) => ({
      verdict,
      questions: [],
      wrong,
    });
    const results = [
      {
        id: "shaky",
        expected: "MATCH",
        runs: [run("MATCH"), run("UNSURE", ["expected MATCH, got UNSURE"])],
      },
    ];
    expect(scoreMatches(results).unsteady).toEqual(["shaky"]);
    expect(matchReport(results)).toContain(
      "The label changed between runs: shaky.",
    );
    expect(scoreMatches([]).passed).toBe(false);
  });
});
