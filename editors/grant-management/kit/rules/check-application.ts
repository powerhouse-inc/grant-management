/**
 * The coded checks of an application: anything missing, expired, unsigned,
 * over a limit or wrongly added up, and AI text where the call bans AI. A
 * fault that would get the application rejected blocks the final package.
 * No model takes part, so these run where AI is banned too.
 */
import { checkBudget } from "./check-budget.js";
import type { BudgetLine, CodeFinding } from "./check-budget.js";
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
  fileName: string | null;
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

function size(
  row: RuleRow,
  unit: Asked["limitUnit"],
  files: RuleEvidence[],
): number {
  if (unit === "PAGES")
    return files.reduce((sum, file) => sum + (file.pages ?? 0), 0);
  const text = rowText(row);
  return unit === "WORDS"
    ? text.split(/\s+/).filter(Boolean).length
    : text.length;
}

export function checkApplication(input: CheckInput): CodeFinding[] {
  const { application, call, company } = input;
  const findings: CodeFinding[] = [];
  const add = (
    check: string,
    blocks: boolean,
    rowId: string | null,
    text: string,
  ) => findings.push({ check, blocks, rowId, text });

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
    const label =
      requirement === undefined ? "This item" : `Item ${requirement.number}`;

    if (
      banned &&
      row.statements.some((statement) => statement.madeBy === "MODEL")
    ) {
      add(
        "ai.banned-text",
        true,
        row.id,
        `${label} holds text written by AI, and this funder bans AI.`,
      );
    }
    if (row.mandatory && row.state !== "CONFIRMED") {
      add(
        "row.missing",
        true,
        row.id,
        `${label} is required and isn't confirmed.`,
      );
    }

    const files: RuleEvidence[] = [];
    for (const evidenceId of row.evidenceIds) {
      if (!Object.hasOwn(input.evidence, evidenceId)) {
        add(
          "evidence.missing",
          true,
          row.id,
          `${label} points at a file that is gone.`,
        );
        continue;
      }
      const file = input.evidence[evidenceId];
      files.push(file);
      const title = file.fileName ?? "A file";
      if (
        file.validUntil != null &&
        file.validUntil.slice(0, 10) < deadlineDay
      ) {
        add(
          "evidence.expired",
          true,
          row.id,
          `${title} expires on ${file.validUntil.slice(0, 10)}, before the deadline on ${deadlineDay}.`,
        );
      }
      if (asked.maxAgeDays != null) {
        if (file.issuedOn == null) {
          add(
            "evidence.no-issue-date",
            false,
            row.id,
            `${title} has no issue date, so its age can't be checked against the ${asked.maxAgeDays} days allowed.`,
          );
        } else if (addDays(file.issuedOn, asked.maxAgeDays) < deadlineDay) {
          add(
            "evidence.too-old",
            true,
            row.id,
            `${title} was issued on ${file.issuedOn.slice(0, 10)}, more than ${asked.maxAgeDays} days before the deadline.`,
          );
        }
      }
      if (asked.kind === "DECLARATION" || file.kind === "SIGNED_FORM") {
        if (!file.signedBy?.trim()) {
          add("evidence.unsigned", true, row.id, `${title} isn't signed.`);
        } else if (!signers.includes(name(file.signedBy))) {
          add(
            "evidence.wrong-signer",
            true,
            row.id,
            `${title} is signed by ${file.signedBy}, who isn't listed as a signer of the company.`,
          );
        }
      }
      const formats = (asked.formats ?? []).map((format) =>
        name(format).replace(/^\./, ""),
      );
      const extension = name(file.fileName ?? "")
        .split(".")
        .at(-1) as string;
      if (formats.length > 0 && !formats.includes(extension)) {
        add(
          "evidence.wrong-format",
          true,
          row.id,
          `${title} must be one of: ${formats.join(", ")}.`,
        );
      }
    }

    if (asked.limit != null && asked.limitUnit != null) {
      const used = size(row, asked.limitUnit, files);
      if (used > asked.limit) {
        add(
          "row.over-limit",
          true,
          row.id,
          `${label} is ${used} ${asked.limitUnit.toLowerCase()} long. The limit is ${asked.limit}.`,
        );
      }
    }
    if (asked.copies != null) {
      if (files.length < asked.copies) {
        add(
          "row.too-few-copies",
          true,
          row.id,
          `${label} needs ${asked.copies} files and has ${files.length}.`,
        );
      } else if (
        new Set(files.map((file) => name(file.issuer ?? ""))).size <
        asked.copies
      ) {
        add(
          "row.same-supplier",
          true,
          row.id,
          `${label} needs ${asked.copies} files from ${asked.copies} different issuers.`,
        );
      }
    }
  }

  if (
    banned &&
    application.judgements.some((judgement) => judgement.madeBy === "MODEL")
  ) {
    add(
      "ai.banned-judgement",
      true,
      null,
      "A condition was judged by AI, and this funder bans AI.",
    );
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
