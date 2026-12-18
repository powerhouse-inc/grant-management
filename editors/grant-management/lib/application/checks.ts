/**
 * Turns the application, its call, the company and the evidence into what
 * the rules in `kit/rules` take. The rules decide. Nothing here judges
 * anything: it only gathers the inputs, the same way on every screen.
 */
import type {
  BudgetLine as RuleBudgetLine,
  CheckInput,
  CodeFinding,
  ConfirmedForm,
  RuleAward,
  RuleEvidence,
} from "../../kit/rules/index.js";
import {
  checkBudget,
  fundingRateFor,
  rateIn,
  rowText,
} from "../../kit/rules/index.js";
import type {
  ApplicationState,
  CallView,
  EvidenceState,
  Row,
} from "./types.js";

/** An evidence document, as far as the checks and the package need it. */
export type EvidenceEntry = { id: string; state: EvidenceState };

/** The company we apply as, as far as the checks need it. */
export type CompanyFacts = {
  signers: readonly { name: string }[];
  awards: readonly { id: string; programme: string; project: string }[];
  /** The company's SIZE fact, for a call that sets its rate by size. */
  size?: string | null;
};

const NO_COMPANY: CompanyFacts = { signers: [], awards: [] };

/** The evidence the rules read, by document id. A document without a file still counts as there. */
export function ruleEvidence(
  evidence: readonly EvidenceEntry[],
): Record<string, RuleEvidence> {
  const byId: Record<string, RuleEvidence> = {};
  for (const each of evidence) {
    byId[each.id] = {
      kind: each.state.kind ?? null,
      fileName: each.state.file?.name ?? null,
      // A finding never names a personal file.
      personal: each.state.personal,
      issuer: each.state.issuer ?? null,
      issuedOn: each.state.issuedOn ?? null,
      validUntil: each.state.validUntil ?? null,
      signedBy: each.state.signedBy ?? null,
      pages: each.state.pages ?? null,
    };
  }
  return byId;
}

/** The funding rate that holds for the company: the call's one rate, else the rate for its size (ADR 0031). */
const rateForCompany = (
  call: Pick<CallView, "fundingRate" | "fundingRatesBySize"> | null,
  company: CompanyFacts | null,
): number | null =>
  call === null ? null : rateIn(fundingRateFor(call, company?.size));

const awardsOf = (company: CompanyFacts): RuleAward[] =>
  company.awards.map((each) => ({
    id: each.id,
    programme: each.programme,
    project: each.project,
  }));

const budgetLines = (
  state: Pick<ApplicationState, "budget">,
): RuleBudgetLine[] =>
  state.budget.map((line) => ({
    id: line.id,
    amount: line.amount,
    eligible: line.eligible,
    category: line.category,
    description: line.description,
  }));

type CheckedState = Pick<
  ApplicationState,
  | "rows"
  | "extraItems"
  | "budget"
  | "requested"
  | "judgements"
  | "cutOff"
  | "brief"
>;

/** What `checkApplication` takes. */
export function checkInput(
  state: CheckedState,
  call: CallView,
  evidence: readonly EvidenceEntry[],
  company: CompanyFacts | null,
  now: string,
): CheckInput {
  const applicant = company ?? NO_COMPANY;
  return {
    application: {
      rows: state.rows.map((row) => ({
        id: row.id,
        askedById: row.askedById,
        mandatory: row.mandatory,
        state: row.state,
        statements: row.statements.map((each) => ({
          id: each.id,
          text: each.text,
          madeBy: each.madeBy,
        })),
        evidenceIds: [...row.evidenceIds],
      })),
      extraItems: state.extraItems.map((item) => ({
        id: item.id,
        kind: item.kind,
        mandatory: item.mandatory,
        limit: item.limit ?? null,
        limitUnit: item.limitUnit ?? null,
      })),
      budget: budgetLines(state),
      requested: state.requested ?? null,
      judgements: state.judgements.map((each) => ({
        conditionId: each.conditionId,
        madeBy: each.madeBy,
      })),
      cutOff:
        state.cutOff == null
          ? null
          : {
              at: state.cutOff.at,
              timeKnown: state.cutOff.timeKnown,
              timeZone: state.cutOff.timeZone,
            },
      brief: state.brief == null ? null : { name: state.brief.name },
    },
    call: {
      aiRule: call.aiRule === null ? null : { rule: call.aiRule.rule },
      requirements: call.requirements.map((each) => ({
        id: each.id,
        number: each.number,
        kind: each.kind,
        mandatory: each.mandatory,
        limit: each.limit,
        limitUnit: each.limitUnit,
        copies: each.copies,
        maxAgeDays: each.maxAgeDays,
        formats: each.formats,
        gone: each.gone,
      })),
      amountMin: call.amountMin,
      amountMax: call.amountMax,
      fundingRate: rateForCompany(call, company),
    },
    evidence: ruleEvidence(evidence),
    company: {
      signers: applicant.signers.map((each) => ({ name: each.name })),
      awards: awardsOf(applicant),
    },
    now,
  };
}

/** What `checkBudget` takes. Without the call, the sums still add up and the call's limits are left out. */
export function budgetInput(
  state: Pick<ApplicationState, "budget" | "requested" | "brief">,
  call: CallView | null,
  company: CompanyFacts | null,
): Parameters<typeof checkBudget>[0] {
  return {
    lines: budgetLines(state),
    requested: state.requested ?? null,
    call: {
      amountMin: call?.amountMin ?? null,
      amountMax: call?.amountMax ?? null,
      fundingRate: rateForCompany(call, company),
    },
    projectName: state.brief?.name ?? null,
    awards: awardsOf(company ?? NO_COMPANY),
  };
}

const FORM_KINDS = new Set(["FILLED_FORM", "SIGNED_FORM"]);

/** What a form's totals are called in a finding, such as "the total cost". From the strings file. */
export type TotalLabels = { total: string; requested: string };

/** A funder's form that a person filled in and attached, with what it must hold. */
export type UploadedForm = {
  evidenceId: string;
  /** The row the file is attached to. Findings about the whole form are shown there. */
  rowId: string;
  /** The funder's own form, a file of the call. */
  formFileId: string;
  file: NonNullable<EvidenceState["file"]>;
  confirmed: ConfirmedForm;
};

/**
 * The filled-in forms to check. A form is a file of kind "filled form" or
 * "signed form" attached to a row whose requirement names one of the
 * funder's forms. It must hold every confirmed answer of the rows that
 * belong to the same form, and the budget's totals when the form has a
 * budget part.
 */
export function uploadedForms(
  state: Pick<ApplicationState, "rows" | "budget" | "requested">,
  call: CallView,
  evidence: readonly EvidenceEntry[],
  labels: TotalLabels,
): UploadedForm[] {
  const formOf = new Map(
    call.requirements
      .filter((each) => !each.gone && each.formFileId !== null)
      .map((each) => [each.id, each] as const),
  );
  const forms: UploadedForm[] = [];
  const seen = new Set<string>();
  for (const row of state.rows) {
    const asked = formOf.get(row.askedById);
    const formFileId = asked?.formFileId;
    if (formFileId == null || row.state === "NOT_NEEDED") continue;
    for (const evidenceId of row.evidenceIds) {
      const found = evidence.find((each) => each.id === evidenceId);
      const file = found?.state.file;
      if (found === undefined || file == null) continue;
      if (!FORM_KINDS.has(found.state.kind ?? "")) continue;
      const key = `${evidenceId}:${formFileId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      forms.push({
        evidenceId,
        rowId: row.id,
        formFileId,
        file,
        confirmed: confirmedForm(state, call, formFileId, labels),
      });
    }
  }
  return forms;
}

function confirmedForm(
  state: Pick<ApplicationState, "rows" | "budget" | "requested">,
  call: CallView,
  formFileId: string,
  labels: TotalLabels,
): ConfirmedForm {
  const parts = call.requirements.filter(
    (each) => !each.gone && each.formFileId === formFileId,
  );
  const answers = parts
    .filter((each) => each.kind === "ANSWER")
    .flatMap((each) => state.rows.filter((row) => row.askedById === each.id))
    .filter(
      (row: Row) => row.state === "CONFIRMED" && rowText(row).trim() !== "",
    )
    .map((row) => ({ rowId: row.id, text: rowText(row) }));
  const totals: ConfirmedForm["totals"] = [];
  if (parts.some((each) => each.kind === "BUDGET") && state.budget.length > 0) {
    const sums = checkBudget({
      lines: budgetLines(state),
      requested: state.requested ?? null,
      call: {},
    });
    totals.push({ label: labels.total, amount: sums.total });
    if (state.requested != null) {
      totals.push({ label: labels.requested, amount: state.requested });
    }
  }
  return { answers, totals };
}

/** A form's findings, with the ones about the whole form placed on the row the form is attached to. */
export function placeFormFindings(
  findings: readonly CodeFinding[],
  form: Pick<UploadedForm, "rowId">,
): CodeFinding[] {
  return findings.map((each) => ({
    ...each,
    rowId: each.rowId ?? form.rowId,
  }));
}
