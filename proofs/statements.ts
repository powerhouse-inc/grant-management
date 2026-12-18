/**
 * Proof 4, invents nothing. Two parts:
 *
 * - A sample of the statements AI wrote into applications, each with the
 *   page it cites, as a checklist. Someone who didn't write them reads each
 *   statement against its page and writes yes or no. Passes at 100 of 100.
 * - On each application, every item is answered or asked: the draft left
 *   no item open. A budget or a declaration is a person's by rule, and is
 *   listed apart.
 *
 * Everything is read through the app's own ports: in CI the jobs' test
 * world, for the owner a Switchboard (`switchboard.ts`).
 */
import { quoteIsOnPage } from "../editors/grant-management/kit/rules/quote-is-on-page.js";
import {
  TYPES,
  read,
  type ApplicationState,
  type CallState,
} from "../pieces/grants/lib/documents.js";
import type { Ports } from "../pieces/grants/lib/ports.js";
import { askedOf, itemLine } from "../pieces/grants/lib/rows.js";

export type Reader = Pick<Ports, "documents" | "pages" | "vault">;

/** How many statements the proof checks. */
export const STATEMENTS_NEEDED = 100;

export type Cited = {
  kind: string;
  documentId: string | null;
  fileId: string | null;
  page: number | null;
  quote: string | null;
  url: string | null;
};

export type SampledStatement = {
  /** application/row/statement */
  key: string;
  item: string;
  text: string;
  edited: boolean;
  cites: Cited;
  /** The text the statement cites, or null when it can't be read here. */
  cited: string | null;
  /** Whether the quoted words are on the cited text, by the app's own test; null when there is no quote or no text. */
  quoteOnPage: boolean | null;
};

/** A small seeded generator, so the same seed draws the same sample. */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What a statement that rests on the brief, an answer or a fact is checked against. */
function oursText(application: ApplicationState, rowId: string): string {
  const row = application.rows.find((each) => each.id === rowId);
  const brief = application.brief;
  return [
    ...(brief === null || brief === undefined
      ? []
      : [
          `Brief: ${brief.name}. ${brief.problem} ${brief.work} ${brief.result}`,
        ]),
    ...(row?.question != null && row.answer != null
      ? [`A colleague's answer to "${row.question}": ${row.answer}`]
      : []),
    "A statement resting on a company fact is checked against the company's facts on the Company screen.",
  ].join("\n");
}

async function citedText(
  reader: Reader,
  application: ApplicationState,
  rowId: string,
  cites: Cited,
  vaultDriveId: string | null,
): Promise<string | null> {
  if (cites.kind === "PERSON") return oursText(application, rowId);
  if (cites.documentId === null) return null;
  if (cites.kind === "VAULT") {
    if (vaultDriveId === null) return null;
    const notes = await reader.vault.notes(vaultDriveId, [cites.documentId]);
    return notes.at(0)?.text ?? null;
  }
  if (cites.kind === "CALL") {
    const call = await read(reader, TYPES.call, cites.documentId);
    const file = call?.state.files.find((each) => each.id === cites.fileId);
    const count = file?.pages ?? 0;
    if (file === undefined || count === 0) return null;
    const pages = await reader.pages.read(cites.documentId, file.id, count);
    return cites.page === null
      ? pages.join("\n\n")
      : (pages[cites.page - 1] ?? null);
  }
  if (cites.kind === "EVIDENCE") {
    const evidence = await read(reader, TYPES.evidence, cites.documentId);
    const count = evidence?.state.pages ?? 0;
    if (count === 0) return null;
    const pages = await reader.pages.read(cites.documentId, null, count);
    return cites.page === null
      ? pages.join("\n\n")
      : (pages[cites.page - 1] ?? null);
  }
  return null;
}

/**
 * Draws `count` of the statements AI wrote, with the text each cites.
 * Statements a person wrote are not the app's and are left out.
 */
export async function sampleStatements(
  reader: Reader,
  applicationIds: string[],
  options: { count?: number; seed?: number; vaultDriveId?: string | null } = {},
): Promise<{ sample: SampledStatement[]; written: number }> {
  const count = options.count ?? STATEMENTS_NEEDED;
  const candidates: {
    applicationId: string;
    application: ApplicationState;
    call: CallState | null;
    rowId: string;
    statement: ApplicationState["rows"][number]["statements"][number];
  }[] = [];
  for (const applicationId of applicationIds) {
    const application = await read(reader, TYPES.application, applicationId);
    if (application === null)
      throw new Error(`No application ${applicationId}.`);
    const { callId } = application.state;
    const call = callId == null ? null : await read(reader, TYPES.call, callId);
    for (const row of application.state.rows) {
      for (const statement of row.statements) {
        if (statement.madeBy !== "MODEL") continue;
        candidates.push({
          applicationId,
          application: application.state,
          call: call?.state ?? null,
          rowId: row.id,
          statement,
        });
      }
    }
  }
  const draw = random(options.seed ?? 1);
  const shuffled = candidates
    .map((each) => ({ each, order: draw() }))
    .toSorted((a, b) => a.order - b.order)
    .map(({ each }) => each)
    .slice(0, count);

  const sample: SampledStatement[] = [];
  for (const {
    applicationId,
    application,
    call,
    rowId,
    statement,
  } of shuffled) {
    const source = statement.sources.at(0);
    const cites: Cited = {
      kind: source?.kind ?? "NONE",
      documentId: source?.documentId ?? null,
      fileId: source?.fileId ?? null,
      page: source?.page ?? null,
      quote: source?.quote ?? null,
      url: source?.url ?? null,
    };
    const row = application.rows.find((each) => each.id === rowId);
    const asked =
      row === undefined || call === null
        ? null
        : askedOf(application, call, row);
    const cited =
      source === undefined
        ? null
        : await citedText(
            reader,
            application,
            rowId,
            cites,
            options.vaultDriveId ?? null,
          );
    sample.push({
      key: `${applicationId}/${rowId}/${statement.id}`,
      item:
        asked === null ? "(an item the call no longer lists)" : itemLine(asked),
      text: statement.text,
      edited: statement.edited,
      cites,
      cited,
      quoteOnPage:
        cites.quote === null || cited === null
          ? null
          : quoteIsOnPage(cites.quote, null, [cited]),
    });
  }
  return { sample, written: candidates.length };
}

/** Around the quote when it is found, else the start of the text. */
function excerpt(text: string, quote: string | null): string {
  const at =
    quote === null
      ? -1
      : text.toLowerCase().indexOf(quote.toLowerCase().slice(0, 40));
  const start = at < 0 ? 0 : Math.max(0, at - 400);
  const part = text.slice(start, start + (at < 0 ? 1200 : 900));
  return `${start > 0 ? "…" : ""}${part}${start + part.length < text.length ? "…" : ""}`;
}

/** The checklist a person fills in: a verdict after each statement. */
export function checklist(
  sample: SampledStatement[],
  about: { written: number; seed: number; applications: string[] },
): string {
  const lines = [
    "# Proof 4: invents nothing",
    "",
    "Checked by: ",
    "",
    `Seed ${about.seed}. Applications: ${about.applications.join(", ")}. ${sample.length} statements drawn from ${about.written} that AI wrote.`,
    "",
    'Read each statement against the text it cites. After "Verdict:" write yes when the cited text says what the statement says, and no when it doesn\'t. Fill in "Checked by" with your name: it must not be the person who ran the drafts.',
  ];
  sample.forEach((each, index) => {
    const where = [
      each.cites.kind.toLowerCase(),
      each.cites.documentId,
      each.cites.page === null ? null : `page ${each.cites.page}`,
      each.cites.url,
    ]
      .filter((part) => part !== null)
      .join(", ");
    lines.push(
      "",
      `## ${index + 1}. ${each.key}`,
      "",
      `Item: ${each.item}`,
      `Statement${each.edited ? " (a person edited it)" : ""}: ${each.text}`,
      `Cites: ${where}${each.cites.quote === null ? "" : `: "${each.cites.quote}"`}`,
      `Quoted words on the cited text, by the app's test: ${each.quoteOnPage === null ? "can't tell" : each.quoteOnPage ? "yes" : "no"}`,
      "",
      ...(each.cited === null
        ? ["The cited text can't be read here: open it where it is."]
        : excerpt(each.cited, each.cites.quote)
            .split("\n")
            .map((line) => `> ${line}`)),
      "",
      "Verdict: ",
    );
  });
  return `${lines.join("\n")}\n`;
}

export type ChecklistScore = {
  passed: boolean;
  checker: string;
  total: number;
  yes: number;
  no: number;
  open: number;
  needed: number;
};

/** Reads a filled-in checklist back. Passes when a checker is named and every one of the needed statements is a yes. */
export function scoreChecklist(
  text: string,
  needed = STATEMENTS_NEEDED,
): ChecklistScore {
  const checker = /^Checked by:[ \t]*(.*)$/m.exec(text)?.[1]?.trim() ?? "";
  const verdicts = [...text.matchAll(/^Verdict:[ \t]*(.*)$/gm)].map((match) =>
    match[1].trim().toLowerCase(),
  );
  const yes = verdicts.filter((each) => each === "yes").length;
  const no = verdicts.filter((each) => each === "no").length;
  const open = verdicts.length - yes - no;
  return {
    passed:
      checker !== "" && verdicts.length >= needed && open === 0 && no === 0,
    checker,
    total: verdicts.length,
    yes,
    no,
    open,
    needed,
  };
}

export type ItemVerdict =
  /** The row holds words or a file. */
  | "ANSWERED"
  /** The draft asked a person for what it needs. */
  | "ASKED"
  /** A person marked it not needed. */
  | "NOT_NEEDED"
  /** A budget or a declaration: a person's by rule, never a model's. */
  | "FOR_A_PERSON"
  /** Neither answered nor asked. */
  | "OPEN";

export type ItemsCheck = {
  passed: boolean;
  items: { rowId: string; item: string; verdict: ItemVerdict }[];
};

/** Whether every item of the call is answered or asked on the application. */
export function itemsAnsweredOrAsked(
  application: ApplicationState,
  call: CallState,
): ItemsCheck {
  const items: ItemsCheck["items"] = [];
  for (const row of application.rows) {
    const asked = askedOf(application, call, row);
    if (asked === null) continue;
    const verdict: ItemVerdict =
      row.state === "NOT_NEEDED"
        ? "NOT_NEEDED"
        : (row.state === "DRAFTED" || row.state === "CONFIRMED") &&
            (row.statements.length > 0 || row.evidenceIds.length > 0)
          ? "ANSWERED"
          : row.state === "ASKED"
            ? "ASKED"
            : asked.kind === "BUDGET" || asked.kind === "DECLARATION"
              ? "FOR_A_PERSON"
              : "OPEN";
    items.push({ rowId: row.id, item: itemLine(asked), verdict });
  }
  return {
    passed: items.length > 0 && items.every((each) => each.verdict !== "OPEN"),
    items,
  };
}

export function itemsReport(applicationId: string, check: ItemsCheck): string {
  const counts = new Map<ItemVerdict, number>();
  for (const each of check.items)
    counts.set(each.verdict, (counts.get(each.verdict) ?? 0) + 1);
  return [
    `Proof 4: every item answered or asked, on ${applicationId}`,
    ...check.items
      .filter((each) => each.verdict === "OPEN")
      .map((each) => `OPEN ${each.rowId}: ${each.item}`),
    [...counts]
      .map(([verdict, n]) => `${n} ${verdict.toLowerCase().replace(/_/g, " ")}`)
      .join(", "),
    check.passed ? "PASS" : "FAIL",
  ].join("\n");
}
