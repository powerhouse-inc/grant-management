/**
 * Whether the match check says what a person would: each case is a call, a
 * company and what the vault says about it, with the label the owner
 * expects. The app's own Match runs it, several times when asked, because
 * an answer that changes between runs is no answer. Not a proof of the
 * specification: run it before and after a change to a prompt, a model or
 * the rules of a verdict, and compare.
 */
import { z } from "zod";
import { match } from "../pieces/grants/lib/jobs/match.js";
import type { ModelPort } from "../pieces/grants/lib/ports.js";
import { SETTINGS, asAlice } from "../pieces/grants/lib/tests/world.js";
import {
  CompanyCase,
  addApplication,
  addCall,
  addCompany,
  conditionOf,
  portsWith,
  world,
} from "./build.js";

const Verdict = z.enum(["MATCH", "NO_MATCH", "UNSURE"]);
const Outcome = z.enum(["MET", "NOT_MET", "UNCLEAR", "TO_DO"]);
const QUESTIONS = ["FIT", "FUNDER_GAIN", "COMPANY_GAIN"] as const;
/** The ids Match gives its three questions. */
const QUESTION_IDS = {
  FIT: "fit",
  FUNDER_GAIN: "funder-gain",
  COMPANY_GAIN: "company-gain",
};
const PerQuestion = z.object({
  FIT: Outcome.optional(),
  FUNDER_GAIN: Outcome.optional(),
  COMPANY_GAIN: Outcome.optional(),
});

export const MatchCase = z.object({
  id: z.string(),
  call: z.object({
    title: z.string(),
    funder: z.string(),
    /** The call's own text, by page. */
    pages: z.array(z.string()).min(1),
    /** Conditions as the reading has them. Their text must be on page 1. */
    conditions: z
      .array(z.object({ number: z.string(), text: z.string() }))
      .default([]),
  }),
  company: CompanyCase,
  /** What the vault holds about the company. */
  notes: z
    .array(z.object({ id: z.string(), title: z.string(), text: z.string() }))
    .default([]),
  /** The owner's answer: the label, and any of the three questions they are sure of. */
  expect: z.object({ verdict: Verdict, questions: PerQuestion.default({}) }),
  /** Only for the committed cases: what the stand-in model answers. */
  standIn: z
    .object({
      outcomes: PerQuestion,
      from: z.string(),
      words: z.string(),
    })
    .optional(),
});
export type MatchCase = z.infer<typeof MatchCase>;
export const MatchCases = z.array(MatchCase).min(1);

export type MatchRun = {
  /** Null when the check stopped without an answer. */
  verdict: z.infer<typeof Verdict> | null;
  /** Each question's outcome and why. */
  questions: { about: string; outcome: string; why: string }[];
  /** What differs from the owner's answer. Empty when all of it is right. */
  wrong: string[];
};
export type MatchResult = { id: string; expected: string; runs: MatchRun[] };

async function runOnce(each: MatchCase, model?: ModelPort): Promise<MatchRun> {
  const w = addApplication(
    addCall(addCompany(world(), each.company), {
      ...each.call,
      conditions: each.call.conditions.map((condition, index) =>
        conditionOf(`c${index + 1}`, { ...condition, checkedBy: "REGISTER" }),
      ),
    }),
  ).act("settings", asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })));
  w.notes = each.notes.map((note) => ({ ...note, topics: [] }));
  if (model === undefined) {
    // One reply that holds what every ask of a match check looks for.
    const given = each.standIn;
    w.alwaysReply({
      queries: [each.company.name],
      plans: [],
      summary: "",
      parts: [],
      toBuild: [],
      reasons: QUESTIONS.map((about) => ({
        about,
        id: QUESTION_IDS[about],
        outcome: given?.outcomes[about] ?? "UNCLEAR",
        why: `The stand-in's word on ${about}.`,
        proof: "DIRECT",
        advances: "Bench Planner",
        sources:
          given === undefined
            ? []
            : [{ key: given.from, page: 1, words: given.words }],
      })),
      answers: [],
      checks: [],
    });
  }
  await match(portsWith(w, model), "application");
  const made = w.application("application").match;
  const verdict = made?.verdict ?? null;
  const questions = QUESTIONS.flatMap((about) => {
    const reason = made?.reasons.find((one) => one.about === about);
    return reason === undefined
      ? []
      : [{ about, outcome: reason.outcome, why: reason.why }];
  });
  const wrong = [
    ...(verdict === each.expect.verdict
      ? []
      : [`expected ${each.expect.verdict}, got ${verdict ?? "no answer"}`]),
    ...QUESTIONS.flatMap((about) => {
      const expected = each.expect.questions[about];
      const got = questions.find((one) => one.about === about)?.outcome;
      return expected === undefined || expected === got
        ? []
        : [`${about}: expected ${expected}, got ${got ?? "nothing"}`];
    }),
  ];
  return { verdict, questions, wrong };
}

export async function runMatches(
  cases: MatchCase[],
  model?: ModelPort,
  times = 1,
): Promise<MatchResult[]> {
  const results: MatchResult[] = [];
  for (const each of cases) {
    const runs: MatchRun[] = [];
    for (let run = 0; run < times; run++) runs.push(await runOnce(each, model));
    results.push({ id: each.id, expected: each.expect.verdict, runs });
  }
  return results;
}

/** Passes when every run of every case gives the owner's answer. */
export function scoreMatches(results: MatchResult[]) {
  const runs = results.flatMap((each) => each.runs);
  const right = runs.filter((run) => run.wrong.length === 0).length;
  return {
    passed: runs.length > 0 && right === runs.length,
    right,
    total: runs.length,
    /** Cases whose label changed between runs. */
    unsteady: results
      .filter((each) => new Set(each.runs.map((run) => run.verdict)).size > 1)
      .map((each) => each.id),
  };
}

export function matchReport(results: MatchResult[]): string {
  const score = scoreMatches(results);
  const lines = ["The match check against the owner's answers"];
  for (const each of results) {
    const right = each.runs.filter((run) => run.wrong.length === 0).length;
    lines.push(
      `${right === each.runs.length ? "RIGHT" : "WRONG"} ${each.id}: ${right} of ${each.runs.length} runs say ${each.expected}`,
    );
    for (const run of each.runs.filter((one) => one.wrong.length > 0)) {
      lines.push(
        `    ${run.wrong.join("; ")}`,
        ...run.questions.map(
          (one) => `      ${one.about} ${one.outcome}: ${one.why}`,
        ),
      );
    }
  }
  if (score.unsteady.length > 0) {
    lines.push(`The label changed between runs: ${score.unsteady.join(", ")}.`);
  }
  lines.push(
    `${score.right} of ${score.total} runs right.`,
    score.passed ? "PASS" : "FAIL",
  );
  return lines.join("\n");
}
