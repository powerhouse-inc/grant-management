/**
 * What a decided application gives back to the knowledge vault (ADR 0043):
 * the confirmed brief, the confirmed rows' statements, the funder's decision
 * and our lessons, each as one part a person can leave out. The Application
 * screen shows these parts and the job builds them again before it sends,
 * so both read the same function.
 *
 * Never the budget, a file, or a personal or confidential file's name, and
 * never text kept from models. Every statement a model wrote says so. The
 * text is English, as the vault's notes are: it is data that leaves the
 * app, not words of the screen, so it doesn't live in the strings file.
 *
 * Pure: plain shapes in, plain shapes out. It imports no document model, so
 * the screen and the grants piece can both use it.
 */
import { quotesKeptText } from "../../kit/sensitivity/check-sensitivity.js";
import { formatDay } from "../dates.js";

export type WriteBackKind = "BRIEF" | "ROW" | "DECISION" | "LESSON";

/** One part, in the shape the application keeps and the approval sends. */
export type WriteBackPart = {
  kind: WriteBackKind;
  /** The row or the lesson it came from; null for the brief and the decision. */
  fromId: string | null;
  heading: string;
  text: string;
  /** A model wrote some of it. */
  byAi: boolean;
};

/** Why a part was left out before a person could choose it. */
export type Withheld = {
  kind: WriteBackKind;
  fromId: string | null;
  why: "BUDGET" | "KEPT_TEXT" | "PRIVATE_SOURCE" | "UNKNOWN_ITEM";
};

export type WriteBackDraft = {
  title: string;
  header: string;
  parts: WriteBackPart[];
  withheld: Withheld[];
  /**
   * Why nothing at all may go: the application itself is kept from models,
   * or its title or header quotes kept text. Null when the parts may go.
   */
  blocked: "KEPT_DOCUMENT" | "KEPT_TEXT" | null;
};

type Maker = "CODE" | "MODEL" | "PERSON";

/** The part of an application the write-back reads. */
export type WriteBackApplication = {
  brief?: {
    name: string;
    problem: string;
    work: string;
    result: string;
    months?: number | null;
    confirmedBy?: string | null;
  } | null;
  rows: readonly {
    id: string;
    askedById: string;
    state: string;
    statements: readonly {
      text: string;
      madeBy: Maker;
      edited: boolean;
      sources?: readonly { kind: string; documentId?: string | null }[];
    }[];
    evidenceIds: readonly string[];
  }[];
  extraItems: readonly {
    id: string;
    from: "LEAD" | "FUNDER";
    text: string;
    kind: string;
  }[];
  result?: {
    funded: boolean;
    reason?: string | null;
    decidedOn: string;
    total?: number | null;
    points: readonly {
      criterionId: string;
      points?: number | null;
      comment?: string | null;
    }[];
  } | null;
  lessons: readonly {
    id: string;
    text: string;
    requirementId?: string | null;
    criterionId?: string | null;
  }[];
};

/** The part of the call the write-back reads. */
export type WriteBackCall = {
  title?: string | null;
  funder?: string | null;
  requirements: readonly {
    id: string;
    number?: string | null;
    text: string;
    kind: string;
  }[];
  criteria: readonly {
    id: string;
    number?: string | null;
    name?: string | null;
    maxPoints?: number | null;
  }[];
};

/** An evidence file, as far as whether its name may be given. */
export type WriteBackEvidence = {
  id: string;
  title?: string | null;
  kind?: string | null;
  confidential: boolean;
  personal: boolean;
};

export type WriteBackInput = {
  applicationId: string;
  application: WriteBackApplication;
  call: WriteBackCall | null;
  companyName: string | null;
  evidence: readonly WriteBackEvidence[];
  keptFromModels: readonly {
    id: string;
    documentId?: string | null;
    text?: string | null;
  }[];
};

/** How a statement a model wrote is marked, edited by a person or not. */
export const AI_MARK = "[Written by AI]";
export const AI_EDITED_MARK = "[Written by AI, edited by a person]";

const REASONS: Record<string, string> = {
  INCOMPLETE: "the application was incomplete",
  NOT_ELIGIBLE: "not eligible",
  BELOW_THRESHOLD: "below the threshold",
  OUT_OF_MONEY: "the funder ran out of money",
  OTHER: "another reason",
};

/** Files no name of which may leave: a CV and an employment form are always private. */
const ALWAYS_PRIVATE = new Set(["CV", "EMPLOYMENT_FORM"]);

/** A heading longer than this is cut, since an item's text can be a paragraph. */
const MOST_HEADING = 140;

/**
 * A day as people read it, "20 Nov 2026", in the text that goes to the vault
 * too. The person approves the very text that goes, so it can't be a code
 * the screen translates; and the vault keeps its own date in the source's
 * `publishedAt`, so its readers, people and models, get words, not ISO.
 */
const day = (value: string) => formatDay(value) || value.slice(0, 10);

const number = (value: number) => String(Math.round(value * 100) / 100);

function cut(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= MOST_HEADING
    ? flat
    : `${flat.slice(0, MOST_HEADING - 1).trimEnd()}…`;
}

/**
 * The longest call name and company name in a source's title. Only these are
 * shortened, at a word, so the outcome and the day after them always stay:
 * a later draft quotes the title to say how the application fared.
 */
const MOST_CALL_IN_TITLE = 100;
const MOST_COMPANY_IN_TITLE = 60;

function cutAtWord(text: string, most: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= most) return flat;
  const part = flat.slice(0, most - 1);
  const space = part.lastIndexOf(" ");
  return `${(space > most / 2 ? part.slice(0, space) : part).trimEnd()}…`;
}

/** The headings of the parts that are one of a kind, and of a lesson. */
const BRIEF_HEADING = "Project brief";
const DECISION_HEADING = "The funder's decision";
const LESSON_HEADING = "Lesson";
const LESSON_ABOUT = "Lesson about ";
/** The most of a general lesson's words that name it in the list. */
const MOST_SUBJECT = 90;

/**
 * What a part is about, for the person choosing what goes: the item it
 * answers, the item or criterion a lesson is about, or a general lesson's
 * first words. Null for the brief and the decision, which are one of a kind,
 * so the screen names them by their kind alone and never says "Lesson:
 * Lesson". It reads the headings this file writes, so a part kept from an
 * earlier approval reads the same.
 */
export function partSubject(
  part: Pick<WriteBackPart, "kind" | "heading" | "text">,
): string | null {
  switch (part.kind) {
    case "BRIEF":
    case "DECISION":
      return null;
    case "ROW":
      return part.heading;
    case "LESSON":
      if (part.heading.startsWith(LESSON_ABOUT)) {
        return part.heading.slice(LESSON_ABOUT.length);
      }
      return part.heading === LESSON_HEADING
        ? cutAtWord(part.text, MOST_SUBJECT)
        : part.heading;
  }
}

const named = (numberText: string | null | undefined, text: string) =>
  cut([numberText?.trim(), text.trim()].filter(Boolean).join(" "));

/** A part as the application keeps it, where an old record may lack `fromId`. */
export type KeptPart = Omit<WriteBackPart, "fromId"> & {
  fromId?: string | null;
};

/** The key a part is chosen and left out by. */
export function partKey(part: Pick<KeptPart, "kind" | "fromId">): string {
  return `${part.kind}:${part.fromId ?? ""}`;
}

function totalPoints(
  result: NonNullable<WriteBackApplication["result"]>,
): number | null {
  if (result.total != null) return result.total;
  const given = result.points.flatMap((each) =>
    each.points == null ? [] : [each.points],
  );
  return given.length === 0 ? null : given.reduce((a, b) => a + b, 0);
}

/** "funded, 82 points" or "not funded (below the threshold)". */
function outcome(result: NonNullable<WriteBackApplication["result"]>): string {
  const total = totalPoints(result);
  const said = result.funded
    ? "funded"
    : `not funded (${REASONS[result.reason ?? ""] ?? REASONS.OTHER})`;
  return total === null ? said : `${said}, ${number(total)} points`;
}

function statementText(statement: {
  text: string;
  madeBy: Maker;
  edited: boolean;
}): string {
  const text = statement.text.trim();
  if (statement.madeBy !== "MODEL") return text;
  return `${statement.edited ? AI_EDITED_MARK : AI_MARK} ${text}`;
}

/** The documents kept from models, by id. */
const keptIds = (input: WriteBackInput) =>
  new Set(
    input.keptFromModels.flatMap((each) =>
      each.documentId == null ? [] : [each.documentId],
    ),
  );

/** Whether a file may be named outside: labelled, not private, not kept. */
function fileMayLeave(
  id: string,
  input: WriteBackInput,
  kept: ReadonlySet<string>,
): boolean {
  const file = input.evidence.find((each) => each.id === id);
  return (
    file !== undefined &&
    file.kind != null &&
    !ALWAYS_PRIVATE.has(file.kind) &&
    !file.confidential &&
    !file.personal &&
    !kept.has(id)
  );
}

/**
 * Whether a statement of the row rests on a file that may not leave or on
 * anything kept from models: its words may carry what the file holds, so
 * the row stays home, as the chat withholds such a statement.
 */
function restsOnPrivate(
  row: WriteBackApplication["rows"][number],
  input: WriteBackInput,
): boolean {
  const kept = keptIds(input);
  return row.statements.some((statement) =>
    (statement.sources ?? []).some((source) => {
      const id = source.documentId ?? null;
      if (id !== null && kept.has(id)) return true;
      return (
        source.kind === "EVIDENCE" &&
        (id === null || !fileMayLeave(id, input, kept))
      );
    }),
  );
}

/** The names of a row's files that may leave: labelled, not private, not kept. */
function fileNames(
  evidenceIds: readonly string[],
  input: WriteBackInput,
): string[] {
  const kept = keptIds(input);
  return evidenceIds.flatMap((id) => {
    const file = input.evidence.find((each) => each.id === id);
    const title = file?.title?.trim() ?? "";
    return fileMayLeave(id, input, kept) && title !== "" ? [title] : [];
  });
}

type Asked = { heading: string; kind: string };

function askedFor(askedById: string, input: WriteBackInput): Asked | null {
  const extra = input.application.extraItems.find(
    (each) => each.id === askedById,
  );
  if (extra !== undefined) {
    const by = extra.from === "LEAD" ? "the lead" : "the funder";
    return { heading: cut(`Asked by ${by}: ${extra.text}`), kind: extra.kind };
  }
  const required = input.call?.requirements.find(
    (each) => each.id === askedById,
  );
  if (required === undefined) return null;
  return {
    heading: named(required.number, required.text),
    kind: required.kind,
  };
}

function criterionName(
  criterionId: string,
  call: WriteBackCall | null,
): { name: string; maxPoints: number | null } {
  const criterion = call?.criteria.find((each) => each.id === criterionId);
  if (criterion === undefined) return { name: "A criterion", maxPoints: null };
  return {
    name: named(criterion.number, criterion.name?.trim() || "A criterion"),
    maxPoints: criterion.maxPoints ?? null,
  };
}

function briefPart(input: WriteBackInput): WriteBackPart | null {
  const brief = input.application.brief ?? null;
  if (brief === null || brief.confirmedBy == null) return null;
  // The cost is left out: no money of ours goes back.
  const lines = [
    `Name: ${brief.name.trim()}`,
    `The problem: ${brief.problem.trim()}`,
    `The work: ${brief.work.trim()}`,
    `The result: ${brief.result.trim()}`,
    ...(brief.months == null ? [] : [`Months: ${brief.months}`]),
  ];
  return {
    kind: "BRIEF",
    fromId: null,
    heading: BRIEF_HEADING,
    text: lines.join("\n"),
    byAi: false,
  };
}

function decisionPart(input: WriteBackInput): WriteBackPart | null {
  const result = input.application.result ?? null;
  if (result === null) return null;
  const total = totalPoints(result);
  const lines = [
    result.funded
      ? "Funded."
      : `Not funded: ${REASONS[result.reason ?? ""] ?? REASONS.OTHER}.`,
    ...(total === null ? [] : [`Points: ${number(total)} in total.`]),
    ...result.points.map((each) => {
      const { name, maxPoints } = criterionName(each.criterionId, input.call);
      const points =
        each.points == null
          ? "no points given"
          : maxPoints === null
            ? number(each.points)
            : `${number(each.points)} of ${number(maxPoints)}`;
      const comment = each.comment?.trim() ?? "";
      return `- ${name}: ${points}${comment === "" ? "" : `. ${comment}`}`;
    }),
    `Decided on ${day(result.decidedOn)}.`,
  ];
  return {
    kind: "DECISION",
    fromId: null,
    heading: DECISION_HEADING,
    text: lines.join("\n"),
    byAi: false,
  };
}

function lessonHeading(
  lesson: WriteBackApplication["lessons"][number],
  input: WriteBackInput,
): string {
  if (lesson.requirementId != null) {
    const asked = input.call?.requirements.find(
      (each) => each.id === lesson.requirementId,
    );
    if (asked !== undefined) {
      return `${LESSON_ABOUT}${named(asked.number, asked.text)}`;
    }
  }
  if (lesson.criterionId != null) {
    const criterion = input.call?.criteria.find(
      (each) => each.id === lesson.criterionId,
    );
    if (criterion !== undefined) {
      return `${LESSON_ABOUT}${named(criterion.number, criterion.name ?? "")}`;
    }
  }
  return LESSON_HEADING;
}

/**
 * Everything that may go back, before a person chooses: null until the
 * funder's decision is recorded.
 */
export function prepareWriteBack(input: WriteBackInput): WriteBackDraft | null {
  const { application } = input;
  const result = application.result ?? null;
  if (result === null) return null;
  const callTitle = input.call?.title?.trim() || "an untitled call";
  const company = input.companyName?.trim() ?? "";
  const funder = input.call?.funder?.trim() ?? "";
  const title = `Grant application: ${cutAtWord(callTitle, MOST_CALL_IN_TITLE)}${company === "" ? "" : ` by ${cutAtWord(company, MOST_COMPANY_IN_TITLE)}`}, ${outcome(result)}, decided ${day(result.decidedOn)}`;
  const header = [
    `Call: ${callTitle}`,
    ...(funder === "" ? [] : [`Funder: ${funder}`]),
    ...(company === "" ? [] : [`Applicant: ${company}`]),
    `Outcome: ${outcome(result)}`,
    `Decided on: ${day(result.decidedOn)}`,
    `Given back by Grant Management after the funder's decision, as a person approved it. Text marked ${AI_MARK} was written by an AI model.`,
  ].join("\n");

  const withheld: Withheld[] = [];
  const candidates: WriteBackPart[] = [];
  const brief = briefPart(input);
  if (brief !== null) candidates.push(brief);
  for (const row of application.rows) {
    if (row.state !== "CONFIRMED" || row.statements.length === 0) continue;
    const asked = askedFor(row.askedById, input);
    if (asked === null || asked.kind === "BUDGET") {
      withheld.push({
        kind: "ROW",
        fromId: row.id,
        why: asked === null ? "UNKNOWN_ITEM" : "BUDGET",
      });
      continue;
    }
    if (restsOnPrivate(row, input)) {
      withheld.push({ kind: "ROW", fromId: row.id, why: "PRIVATE_SOURCE" });
      continue;
    }
    const files = fileNames(row.evidenceIds, input);
    candidates.push({
      kind: "ROW",
      fromId: row.id,
      heading: asked.heading,
      text: [
        ...row.statements.map(statementText),
        ...(files.length === 0 ? [] : [`Files: ${files.join(", ")}`]),
      ].join("\n\n"),
      byAi: row.statements.some((each) => each.madeBy === "MODEL"),
    });
  }
  const decision = decisionPart(input);
  if (decision !== null) candidates.push(decision);
  for (const lesson of application.lessons) {
    if (lesson.text.trim() === "") continue;
    candidates.push({
      kind: "LESSON",
      fromId: lesson.id,
      heading: lessonHeading(lesson, input),
      text: lesson.text.trim(),
      byAi: false,
    });
  }

  const kept = input.keptFromModels;
  const parts = candidates.filter((part) => {
    if (!quotesKeptText(`${part.heading}\n${part.text}`, kept)) return true;
    withheld.push({ kind: part.kind, fromId: part.fromId, why: "KEPT_TEXT" });
    return false;
  });
  const blocked = kept.some((each) => each.documentId === input.applicationId)
    ? "KEPT_DOCUMENT"
    : quotesKeptText(`${title}\n${header}`, kept)
      ? "KEPT_TEXT"
      : null;
  return {
    title,
    header,
    parts: blocked === null ? parts : [],
    withheld,
    blocked,
  };
}

/** The parts a person kept: all of them, less those left out. */
export function chosenParts(
  parts: readonly WriteBackPart[],
  leftOut: ReadonlySet<string>,
): WriteBackPart[] {
  return parts.filter((part) => !leftOut.has(partKey(part)));
}

/** One part as it is sent: its heading, then its text. */
export function partContent(part: Pick<WriteBackPart, "heading" | "text">) {
  return `## ${part.heading}\n\n${part.text}`;
}

/** The source's content, exactly as the vault receives it. */
export function writeBackContent(writeBack: {
  header: string;
  parts: readonly Pick<WriteBackPart, "heading" | "text">[];
}): string {
  return [writeBack.header, ...writeBack.parts.map(partContent)].join("\n\n");
}

/** Why an approved write-back may not go as it is. */
export type RecheckProblem =
  "NO_RESULT" | "BLOCKED" | "KEPT_TEXT" | "CHANGED" | "NOTHING_INCLUDED";

/**
 * Checks an approved write-back against what may go now: the same parts,
 * built again from the application as it is, with the same words and the
 * same AI marks, and no kept text anywhere. A part that is no longer what
 * may be sent, such as a file's name after it was made confidential, stops
 * the whole send until a person approves again.
 */
export function recheckWriteBack(
  approved: {
    title: string;
    header: string;
    parts: readonly KeptPart[];
  },
  fresh: WriteBackDraft | null,
  keptFromModels: WriteBackInput["keptFromModels"],
): RecheckProblem | null {
  if (fresh === null) return "NO_RESULT";
  if (fresh.blocked === "KEPT_DOCUMENT") return "BLOCKED";
  if (approved.parts.length === 0) return "NOTHING_INCLUDED";
  if (quotesKeptText(writeBackContentWithTitle(approved), keptFromModels)) {
    return "KEPT_TEXT";
  }
  for (const part of approved.parts) {
    const now = fresh.parts.find((each) => partKey(each) === partKey(part));
    if (
      now === undefined ||
      now.heading !== part.heading ||
      now.text !== part.text ||
      now.byAi !== part.byAi
    ) {
      return "CHANGED";
    }
  }
  return null;
}

function writeBackContentWithTitle(writeBack: {
  title: string;
  header: string;
  parts: readonly KeptPart[];
}): string {
  return `${writeBack.title}\n${writeBackContent(writeBack)}`;
}
