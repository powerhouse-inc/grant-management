/**
 * What the AI rule means on the screen. The application's own rule governs
 * its reducers. The call's own rule is read as well, because a funder's ban
 * closes what a decider opened: `askModel` refuses then, so the screen
 * doesn't offer it.
 */
import type { AiRuleKind, ApplicationState, CallView } from "./types.js";

/** The rule to show: the funder's ban when there is one, else the application's rule. */
export function shownAiRule(
  state: Pick<ApplicationState, "aiRule">,
  call: CallView | null,
): AiRuleKind {
  return call?.aiRule?.rule === "BANNED" ? "BANNED" : state.aiRule;
}

/** True when drafting and review may be offered at all. */
export function aiOffered(
  state: Pick<ApplicationState, "aiRule">,
  call: CallView | null,
): boolean {
  const rule = shownAiRule(state, call);
  return rule === "ALLOWED" || rule === "DISCLOSE";
}

/** True when the call bans AI and the application has not taken the ban over yet. */
export function banNotCopied(
  state: Pick<ApplicationState, "aiRule">,
  call: CallView | null,
): boolean {
  return call?.aiRule?.rule === "BANNED" && state.aiRule !== "BANNED";
}

/** What a ban would remove now, counted. */
export type BanRemoves = {
  /** Statements a model wrote, edited ones too. */
  statements: number;
  /** Questions a model asked while drafting. */
  questions: number;
  /** Judgements of conditions a model made. */
  judgements: number;
  /** Findings of the review by a second model. */
  findings: number;
};

type BanState = Pick<
  ApplicationState,
  "rows" | "judgements" | "findings" | "submission" | "stage" | "requests"
>;

/**
 * What a ban removes, as the reducer's ban does: before submission,
 * everything a model wrote; while answering a request, the model's text in
 * the rows of open requests; after that, nothing, because it was sent.
 */
export function banRemoves(state: BanState): BanRemoves {
  const beforeSubmission = state.submission == null;
  const open = new Set(
    state.requests
      .filter((request) => request.answeredAt == null)
      .flatMap((request) => request.rowIds),
  );
  const rows = beforeSubmission
    ? state.rows
    : state.stage === "ANSWERING"
      ? state.rows.filter((row) => open.has(row.id))
      : [];
  return {
    statements: rows.reduce(
      (sum, row) =>
        sum + row.statements.filter((each) => each.madeBy === "MODEL").length,
      0,
    ),
    questions: rows.filter((row) => row.question != null).length,
    judgements: beforeSubmission
      ? state.judgements.filter((each) => each.madeBy === "MODEL").length
      : 0,
    findings: beforeSubmission
      ? state.findings.filter((each) => each.from === "MODEL").length
      : 0,
  };
}

/** True when a ban would remove anything a model wrote: a statement, a question, a judgement or a finding. */
export function hasAiText(state: BanState): boolean {
  const removes = banRemoves(state);
  return (
    removes.statements +
      removes.questions +
      removes.judgements +
      removes.findings >
    0
  );
}

/** True when any row holds a model's statement or question. Recording a request under a ban removes them from the rows it names. */
export function rowsHoldAiText(
  rows: readonly Pick<
    ApplicationState["rows"][number],
    "statements" | "question"
  >[],
): boolean {
  return rows.some(
    (row) =>
      row.question != null ||
      row.statements.some((each) => each.madeBy === "MODEL"),
  );
}
