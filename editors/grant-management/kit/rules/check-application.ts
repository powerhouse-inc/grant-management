/**
 * The coded checks of an application: anything missing, expired, unsigned,
 * over a limit or wrongly added up, and AI text where the call bans AI. A
 * fault that would get the application rejected blocks the final package.
 * No model takes part, so these run where AI is banned too.
 */
import { checkBudget, codeFinding } from "./check-budget.js";
import type { BudgetLine, CodeFinding } from "./check-budget.js";
import type { FindingCheck, FindingParams } from "./finding-text.js";
import type { RuleAward, RuleCutOff } from "./types.js";
import { addDays, inZone } from "./zones.js";

export type RuleMaker = "CODE" | "MODEL" | "PERSON";

export type RuleRow = {
  id: string;
  askedById: string;
  mandatory: boolean;
  state: "OPEN" | "ASKED" | "DRAFTED" | "CONFIRMED" | "NOT_NEEDED";
  statements: { id: string; text: string; madeBy: RuleMaker }[];
  evidenceIds: string[];
};

type Asked = {
  id: string;
  kind: "ANSWER" | "DOCUMENT" | "DECLARATION" | "BUDGET";
  mandatory: boolean;
  limit?: number | null;
  limitUnit?: "CHARACTERS" | "WORDS" | "PAGES" | null;
};

export type RuleRequirement = Asked & {
  number: string;
  copies?: number | null;
  maxAgeDays?: number | null;
  formats: string[];
  gone: boolean;
};

export type RuleEvidence = {
  kind: string | null;
  /** The file's own name. Its extension is checked; a personal file's name is never put in a finding. */
  fileName: string | null;
  /** A personal file is named in a finding only as "a personal file". */
  personal?: boolean | null;
  issuer: string | null;
  issuedOn: string | null;
  validUntil: string | null;
  signedBy: string | null;
  pages: number | null;
};

export type CheckInput = {
  application: {
    rows: RuleRow[];
    extraItems: Asked[];
    budget: BudgetLine[];
    requested: number | null;
    judgements: { conditionId: string; madeBy: RuleMaker }[];
    cutOff: RuleCutOff | null;
    brief: { name: string } | null;
  };
  call: {
    aiRule: { rule: "NOT_STATED" | "ALLOWED" | "DISCLOSE" | "BANNED" } | null;
    requirements: RuleRequirement[];
    amountMin?: number | null;
    amountMax?: number | null;
    fundingRate?: number | null;
  };
  /** The evidence the rows point at, by document id. One that is missing counts as gone. */
  evidence: Record<string, RuleEvidence>;
  company: { signers: { name: string }[]; awards: RuleAward[] };
  now: string;
};

const name = (value: string) => value.trim().toLowerCase();

/** A row's answer as it is sent and counted: its statements in order, one space between them. */
export function rowText(row: Pick<RuleRow, "statements">): string {
  return row.statements
    .map((statement) => statement.text.trim())
    .filter(Boolean)
    .join(" ");
}

/** How long an answer is, as a funder's limit counts it. */
export const textSize = (text: string, unit: Asked["limitUnit"]): number =>
  unit === "WORDS" ? text.split(/\s+/).filter(Boolean).length : text.length;

function size(
  row: RuleRow,
  unit: Asked["limitUnit"],
  files: RuleEvidence[],
): number {
  if (unit === "PAGES")
    return files.reduce((sum, file) => sum + (file.pages ?? 0), 0);
  return textSize(rowText(row), unit);
}

export function checkApplication(input: CheckInput): CodeFinding[] {
  const { application, call, company } = input;
  const findings: CodeFinding[] = [];
  const add = (
    check: FindingCheck,
    blocks: boolean,
    rowId: string | null,
    params: FindingParams = {},
  ) => findings.push(codeFinding(check, blocks, rowId, params));

  // The day proof must still hold on: the deadline's day where the funder is, or today when there is none.
  const cutOff = application.cutOff;
  const deadlineDay =
    cutOff == null
      ? input.now.slice(0, 10)
      : cutOff.timeKnown === false || cutOff.timeZone == null
        ? cutOff.at.slice(0, 10)
        : inZone(cutOff.at, cutOff.timeZone).day;
  const signers = company.signers.map((signer) => name(signer.name));
  const banned = call.aiRule?.rule === "BANNED";

  for (const row of application.rows) {
    const requirement = call.requirements.find(
      (each) => each.id === row.askedById,
    );
    const asked: (Asked & Partial<RuleRequirement>) | undefined =
      requirement ??
      application.extraItems.find((each) => each.id === row.askedById);
    if (
      row.state === "NOT_NEEDED" ||
      asked === undefined ||
      requirement?.gone === true
    )
      continue;
    const item = { number: requirement?.number ?? null };

    if (
      banned &&
      row.statements.some((statement) => statement.madeBy === "MODEL")
    ) {
      add("ai.banned-text", true, row.id, item);
    }
    if (row.mandatory && row.state !== "CONFIRMED") {
      add("row.missing", true, row.id, item);
    }

    const files: RuleEvidence[] = [];
    for (const evidenceId of row.evidenceIds) {
      if (!Object.hasOwn(input.evidence, evidenceId)) {
        add("evidence.missing", true, row.id, item);
        continue;
      }
      const file = input.evidence[evidenceId];
      files.push(file);
      // A personal file's name never goes into a finding, not even its values.
      const named =
        file.personal === true
          ? { file: null, personal: true }
          : { file: file.fileName, personal: false };
      if (
        file.validUntil != null &&
        file.validUntil.slice(0, 10) < deadlineDay
      ) {
        add("evidence.expired", true, row.id, {
          ...named,
          expires: file.validUntil.slice(0, 10),
          deadline: deadlineDay,
        });
      }
      if (asked.maxAgeDays != null) {
        if (file.issuedOn == null) {
          add("evidence.no-issue-date", false, row.id, {
            ...named,
            days: asked.maxAgeDays,
          });
        } else if (addDays(file.issuedOn, asked.maxAgeDays) < deadlineDay) {
          add("evidence.too-old", true, row.id, {
            ...named,
            issued: file.issuedOn.slice(0, 10),
            days: asked.maxAgeDays,
          });
        }
      }
      if (asked.kind === "DECLARATION" || file.kind === "SIGNED_FORM") {
        if (!file.signedBy?.trim()) {
          add("evidence.unsigned", true, row.id, named);
        } else if (!signers.includes(name(file.signedBy))) {
          add("evidence.wrong-signer", true, row.id, {
            ...named,
            signer: file.signedBy,
          });
        }
      }
      const formats = (asked.formats ?? []).map((format) =>
        name(format).replace(/^\./, ""),
      );
      const extension = name(file.fileName ?? "")
        .split(".")
        .at(-1) as string;
      if (formats.length > 0 && !formats.includes(extension)) {
        add("evidence.wrong-format", true, row.id, {
          ...named,
          formats: formats.join(", "),
        });
      }
    }

    if (asked.limit != null && asked.limitUnit != null) {
      const used = size(row, asked.limitUnit, files);
      if (used > asked.limit) {
        add("row.over-limit", true, row.id, {
          ...item,
          used,
          unit: asked.limitUnit,
          limit: asked.limit,
        });
      }
    }
    if (asked.copies != null) {
      if (files.length < asked.copies) {
        add("row.too-few-copies", true, row.id, {
          ...item,
          copies: asked.copies,
          count: files.length,
        });
      } else if (
        new Set(files.map((file) => name(file.issuer ?? ""))).size <
        asked.copies
      ) {
        add("row.same-supplier", true, row.id, {
          ...item,
          copies: asked.copies,
        });
      }
    }
  }

  if (
    banned &&
    application.judgements.some((judgement) => judgement.madeBy === "MODEL")
  ) {
    add("ai.banned-judgement", true, null);
  }

  findings.push(
    ...checkBudget({
      lines: application.budget,
      requested: application.requested,
      call,
      projectName: application.brief?.name ?? null,
      awards: company.awards,
    }).findings,
  );
  return findings;
}
