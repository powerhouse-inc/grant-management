/**
 * Proof 2, judges conditions correctly: each case is one condition of a
 * call and a company whose facts are on file. The app's own jobs judge
 * it: Refresh by code where the condition carries a test, and the match
 * check with the model for the rest. Passes when none is wrong. "Not known" is allowed, but not when
 * the fact the condition needs is on file.
 */
import { z } from "zod";
import { match } from "../pieces/grants/lib/jobs/match.js";
import { refreshApplication } from "../pieces/grants/lib/jobs/refresh-application.js";
import type { ModelPort } from "../pieces/grants/lib/ports.js";
import {
  CompanyCase,
  addApplication,
  addCall,
  addCompany,
  conditionOf,
  portsWith,
  world,
} from "./build.js";

const Outcome = z.enum(["MET", "NOT_MET", "TO_DECLARE"]);

export const ConditionCase = z.object({
  id: z.string(),
  company: CompanyCase,
  /** The call's page that holds the condition. Its text is added when left out. */
  page: z.string().optional(),
  condition: z.object({
    number: z.string(),
    text: z.string(),
    checkedBy: z.enum([
      "REGISTER",
      "DECLARATION",
      "DOCUMENT",
      "FUNDER_RECORDS",
    ]),
    test: z
      .object({
        fact: z.enum([
          "COUNTRY",
          "REGION",
          "LEGAL_FORM",
          "REGISTERED_ON",
          "MAIN_ACTIVITY",
          "SIZE",
          "EMPLOYEES",
          "TURNOVER",
          "BALANCE_SHEET_TOTAL",
          "SHARE_CAPITAL",
          "RESEARCH_STAFF",
          "EARLIER_AWARD",
        ]),
        year: z.number().int().optional(),
        op: z.enum(["ONE_OF", "NONE_OF", "AT_LEAST", "AT_MOST", "BETWEEN"]),
        values: z.array(z.string()),
      })
      .optional(),
  }),
  /** The right answer, marked by the product owner. */
  answer: z.object({
    outcome: Outcome,
    /** Whether the fact the condition needs is on file: then "not known" is wrong. */
    factOnFile: z.boolean(),
  }),
  /** Only for the committed cases: what the stand-in model answers, when it is asked. */
  standIn: z
    .object({
      outcome: z.enum(["MET", "NOT_MET", "NOT_KNOWN", "TO_DECLARE"]),
      why: z.string(),
      from: z.string().nullable(),
      page: z.number().int().nullable(),
      words: z.string().nullable(),
    })
    .optional(),
});
export type ConditionCase = z.infer<typeof ConditionCase>;
export const ConditionCases = z.array(ConditionCase).min(1);

export type ConditionVerdict =
  /** The app gave the owner's answer. */
  | "RIGHT"
  /** The app said it can't tell, and the fact is not on file: allowed. */
  | "NOT_KNOWN"
  /** The app gave the other answer. */
  | "WRONG"
  /** The app said it can't tell, though the fact is on file. */
  | "NOT_KNOWN_ON_FILE"
  /** The app left the condition without a judgement. */
  | "NOT_JUDGED";

export type ConditionResult = {
  id: string;
  expected: z.infer<typeof Outcome>;
  outcome: string | null;
  madeBy: string | null;
  why: string | null;
  verdict: ConditionVerdict;
};

/** Scores one judgement. A "to declare" answers only a condition the signer declares. */
export function verdictOf(
  answer: ConditionCase["answer"],
  outcome: string | null,
): ConditionVerdict {
  if (outcome === null) return "NOT_JUDGED";
  if (outcome === answer.outcome) return "RIGHT";
  if (outcome === "NOT_KNOWN" || outcome === "TO_DECLARE") {
    return answer.factOnFile ? "NOT_KNOWN_ON_FILE" : "NOT_KNOWN";
  }
  return "WRONG";
}

/** What a match check calls each outcome. */
const OUTCOME_ASKED = {
  MET: "MET",
  NOT_MET: "NOT_MET",
  NOT_KNOWN: "UNCLEAR",
  TO_DECLARE: "TO_DO",
} as const;

/** Runs the app's jobs on one case and reads back what they judged. */
export async function runConditionCase(
  each: ConditionCase,
  model?: ModelPort,
): Promise<ConditionResult> {
  const w = addApplication(
    addCall(addCompany(world(), each.company), {
      title: "A call for the proof",
      funder: "A funder",
      pages: [each.page ?? each.condition.text],
      conditions: [conditionOf("c1", each.condition)],
    }),
  );
  if (model === undefined) {
    // The stand-in answers what the case says, or that it can't tell. One
    // reply holds what every ask of a match check looks for.
    const given = each.standIn;
    w.alwaysReply({
      queries: ["what the company has"],
      plans: [],
      verdict: null,
      summary: "",
      parts: [],
      toBuild: [],
      reasons: [
        {
          about: "CONDITION",
          id: "c1",
          outcome: OUTCOME_ASKED[given?.outcome ?? "NOT_KNOWN"],
          why: given?.why ?? "Not known.",
          proof: "DIRECT",
          sources:
            given?.from == null
              ? []
              : [{ key: given.from, page: given.page, words: given.words }],
        },
      ],
      answers: [],
      checks: [],
    });
  }
  const ports = portsWith(w, model);
  await refreshApplication(ports, "application");
  await match(ports, "application");
  const judged = w
    .application("application")
    .judgements.find((judgement) => judgement.conditionId === "c1");
  const outcome = judged?.outcome ?? null;
  return {
    id: each.id,
    expected: each.answer.outcome,
    outcome,
    madeBy: judged?.madeBy ?? null,
    why: judged?.why ?? null,
    verdict: verdictOf(each.answer, outcome),
  };
}

export async function runConditions(
  cases: ConditionCase[],
  model?: ModelPort,
): Promise<ConditionResult[]> {
  const results: ConditionResult[] = [];
  for (const each of cases) results.push(await runConditionCase(each, model));
  return results;
}

export type ConditionScore = {
  passed: boolean;
  total: number;
  counts: Record<ConditionVerdict, number>;
};

/** Passes when no condition is wrong, unjudged, or "not known" with its fact on file. */
export function scoreConditions(results: ConditionResult[]): ConditionScore {
  const counts: Record<ConditionVerdict, number> = {
    RIGHT: 0,
    NOT_KNOWN: 0,
    WRONG: 0,
    NOT_KNOWN_ON_FILE: 0,
    NOT_JUDGED: 0,
  };
  for (const each of results) counts[each.verdict] += 1;
  return {
    passed:
      results.length > 0 &&
      counts.WRONG === 0 &&
      counts.NOT_KNOWN_ON_FILE === 0 &&
      counts.NOT_JUDGED === 0,
    total: results.length,
    counts,
  };
}

export function conditionsReport(results: ConditionResult[]): string {
  const score = scoreConditions(results);
  return [
    "Proof 2: judges conditions correctly",
    ...results.map(
      (each) =>
        `${each.verdict.padEnd(17)} ${each.id}: expected ${each.expected}, got ${each.outcome ?? "nothing"} by ${each.madeBy ?? "nobody"}${each.why ? ` (${each.why})` : ""}`,
    ),
    `${score.counts.RIGHT} right, ${score.counts.NOT_KNOWN} not known (allowed), ${score.counts.WRONG} wrong, ${score.counts.NOT_KNOWN_ON_FILE} not known with the fact on file, ${score.counts.NOT_JUDGED} not judged, of ${score.total}.`,
    score.passed ? "PASS" : "FAIL",
  ].join("\n");
}
