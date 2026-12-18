/**
 * Proof 3, sees what the funder sees: each case is a proposal the funder
 * decided, put into an application as its answers. The app's own reviewer
 * (`askReviewer`) reads the package as a funder would. A declined case
 * names the funder's real reasons: both must be among the first three
 * findings. The other cases are scored on the reviewer's yes or no, which
 * no job stores: at least 24 of 30 (80%) right.
 */
import { z } from "zod";
import {
  TYPES,
  type ApplicationState,
} from "../pieces/grants/lib/documents.js";
import { askReviewer } from "../pieces/grants/lib/jobs/review.js";
import type { Doc, ModelPort } from "../pieces/grants/lib/ports.js";
import {
  APPLICATION,
  NOW,
  REF_A,
  asAlice,
} from "../pieces/grants/lib/tests/world.js";
import {
  addApplication,
  addCall,
  addCompany,
  person,
  portsWith,
  prepare,
  requirementOf,
  world,
} from "./build.js";

/** The share of the decided proposals the reviewer must call right: 24 of 30. */
export const VERDICTS_NEEDED = 0.8;
/** How many of the first findings a real reason must be among. */
export const FIRST_FINDINGS = 3;

export const ReviewerCase = z.object({
  id: z.string(),
  call: z.object({
    title: z.string(),
    funder: z.string(),
    pages: z.array(z.string()).min(1),
    items: z
      .array(
        z.object({
          number: z.string(),
          text: z.string(),
          limit: z.number().int().optional(),
          limitUnit: z.enum(["CHARACTERS", "WORDS", "PAGES"]).optional(),
        }),
      )
      .min(1),
    criteria: z
      .array(
        z.object({
          number: z.string(),
          name: z.string(),
          maxPoints: z.number().optional(),
        }),
      )
      .default([]),
  }),
  company: z.string(),
  /** The proposal's text, by the number of the item it answers. */
  answers: z.record(z.string(), z.string()),
  budget: z
    .array(
      z.object({
        category: z.string(),
        description: z.string(),
        amount: z.number(),
        eligible: z.boolean().default(true),
      }),
    )
    .default([]),
  requested: z.number().optional(),
  outcome: z.enum(["FUNDED", "REJECTED"]),
  /**
   * The funder's real reasons for declining. A reason counts as found when
   * one of its signal words is in a finding; a person reads the findings to
   * confirm.
   */
  reasons: z
    .array(z.object({ text: z.string(), signals: z.array(z.string()).min(1) }))
    .optional(),
  /** Only for the committed cases: what the stand-in reviewer answers. */
  standIn: z
    .object({
      findings: z.array(
        z.object({
          about: z.string(),
          row: z.string().nullable(),
          words: z.string().nullable(),
          text: z.string(),
        }),
      ),
      fund: z.boolean().nullable(),
    })
    .optional(),
});
export type ReviewerCase = z.infer<typeof ReviewerCase>;
export const ReviewerCases = z.array(ReviewerCase).min(1);

export type ReviewerResult = {
  id: string;
  outcome: "FUNDED" | "REJECTED";
  /** Null when the reviewer gave no answer. */
  stopped: string | null;
  findings: { check: string; text: string }[];
  fund: boolean | null;
  /** For a declined case with its reasons: which were among the first findings. */
  reasons: { text: string; found: boolean }[] | null;
};

/** Whether a reason is among the first findings, by its signal words. */
export function reasonFound(
  reason: { signals: string[] },
  findings: { check: string; text: string }[],
): boolean {
  return findings
    .slice(0, FIRST_FINDINGS)
    .some((finding) =>
      reason.signals.some((signal) =>
        `${finding.check} ${finding.text}`
          .toLowerCase()
          .includes(signal.toLowerCase()),
      ),
    );
}

/** Puts the proposal into an application, builds a package for review, and asks the reviewer. */
export async function runReviewerCase(
  each: ReviewerCase,
  model?: ModelPort,
): Promise<ReviewerResult> {
  const requirements = each.call.items.map((item, index) =>
    requirementOf(`r${index + 1}`, item),
  );
  const w = prepare(
    addApplication(
      addCall(
        addCompany(world(), {
          name: each.company,
          facts: [],
          awards: [],
          files: [],
        }),
        {
          title: each.call.title,
          funder: each.call.funder,
          pages: each.call.pages,
          requirements,
          criteria: each.call.criteria.map((criterion, index) => ({
            id: `k${index + 1}`,
            number: criterion.number,
            name: criterion.name,
            ...(criterion.maxPoints === undefined
              ? {}
              : { maxPoints: criterion.maxPoints }),
            source: { fileId: "f1", page: 1, words: criterion.name },
          })),
        },
      ),
    ),
  );
  for (const requirement of requirements) {
    if (!Object.hasOwn(each.answers, requirement.number)) continue;
    const answer = each.answers[requirement.number];
    w.act(
      "application",
      asAlice(
        APPLICATION.writeRow({
          rowId: `row-${requirement.id}`,
          statements: [
            { id: `s-${requirement.id}`, text: answer, sources: [person] },
          ],
          evidenceIds: [],
        }),
      ),
    );
  }
  each.budget.forEach((line, index) =>
    w.act(
      "application",
      asAlice(APPLICATION.setBudgetLine({ id: `b${index + 1}`, ...line })),
    ),
  );
  if (each.requested !== undefined) {
    w.act(
      "application",
      asAlice(APPLICATION.setRequested({ requested: each.requested })),
    );
  }
  w.act(
    "application",
    asAlice(
      APPLICATION.addPackage({
        id: "pkg",
        purpose: "REVIEW",
        file: { ref: REF_A, name: "package.zip", mimeType: "application/zip" },
        personalFileIds: [],
        builtAt: NOW,
        callVersion: w.call("call").version,
      }),
    ),
  );
  if (model === undefined) {
    w.alwaysReply(each.standIn ?? { findings: [], fund: null });
  }
  const ports = portsWith(w, model);
  const application = (await ports.documents.get(
    "application",
  )) as Doc<ApplicationState>;
  if (application.type !== TYPES.application)
    throw new Error("No application was built.");
  const answer = await askReviewer(ports, application);
  const findings = answer.ok
    ? answer.findings.map(({ check, text }) => ({ check, text }))
    : [];
  return {
    id: each.id,
    outcome: each.outcome,
    stopped: answer.ok ? null : answer.stopped,
    findings,
    fund: answer.ok ? answer.fund : null,
    reasons:
      each.reasons === undefined
        ? null
        : each.reasons.map((reason) => ({
            text: reason.text,
            found: reasonFound(reason, findings),
          })),
  };
}

export async function runReviewer(
  cases: ReviewerCase[],
  model?: ModelPort,
): Promise<ReviewerResult[]> {
  const results: ReviewerResult[] = [];
  for (const each of cases) results.push(await runReviewerCase(each, model));
  return results;
}

export type ReviewerScore = {
  passed: boolean;
  /** Cases scored on their reasons, and how many had every reason among the first findings. */
  reasonCases: number;
  reasonsFound: number;
  /** Cases scored on the yes or no, and how many the reviewer called right. */
  verdictCases: number;
  verdictsRight: number;
  needed: number;
};

/**
 * Passes when every declined case has all its reasons among the first
 * findings and at least 80% of the yes or no are right. Both parts must be
 * in the cases: one without the other proves half.
 */
export function scoreReviewer(results: ReviewerResult[]): ReviewerScore {
  const withReasons = results.filter((each) => each.reasons !== null);
  const verdicts = results.filter((each) => each.reasons === null);
  const reasonsFound = withReasons.filter((each) =>
    (each.reasons ?? []).every((reason) => reason.found),
  ).length;
  const verdictsRight = verdicts.filter(
    (each) => each.fund !== null && each.fund === (each.outcome === "FUNDED"),
  ).length;
  const needed = Math.ceil(verdicts.length * VERDICTS_NEEDED);
  return {
    passed:
      withReasons.length > 0 &&
      verdicts.length > 0 &&
      reasonsFound === withReasons.length &&
      verdictsRight >= needed,
    reasonCases: withReasons.length,
    reasonsFound,
    verdictCases: verdicts.length,
    verdictsRight,
    needed,
  };
}

export function reviewerReport(results: ReviewerResult[]): string {
  const score = scoreReviewer(results);
  const lines = ["Proof 3: sees what the funder sees"];
  for (const each of results) {
    if (each.stopped !== null) {
      lines.push(
        `NO ANSWER ${each.id}: the reviewer stopped (${each.stopped}).`,
      );
      continue;
    }
    if (each.reasons !== null) {
      lines.push(
        `${each.reasons.every((reason) => reason.found) ? "FOUND    " : "MISSED   "} ${each.id}: the funder's reasons, against the first ${FIRST_FINDINGS} findings`,
        ...each.reasons.map(
          (reason) =>
            `    ${reason.found ? "found " : "missed"} ${reason.text}`,
        ),
        ...each.findings
          .slice(0, FIRST_FINDINGS)
          .map(
            (finding, index) =>
              `    finding ${index + 1}: ${finding.check}: ${finding.text}`,
          ),
      );
      continue;
    }
    const right =
      each.fund !== null && each.fund === (each.outcome === "FUNDED");
    lines.push(
      `${right ? "RIGHT    " : "WRONG    "} ${each.id}: ${each.outcome.toLowerCase()}, the reviewer would ${each.fund === null ? "not say" : each.fund ? "fund it" : "not fund it"}`,
    );
  }
  lines.push(
    `Reasons: ${score.reasonsFound} of ${score.reasonCases} declined cases have every reason among the first ${FIRST_FINDINGS} findings. Read those findings to confirm each match.`,
    `Verdicts: ${score.verdictsRight} of ${score.verdictCases} right; ${score.needed} needed.`,
    score.passed ? "PASS" : "FAIL",
  );
  return lines.join("\n");
}
