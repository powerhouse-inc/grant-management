/**
 * Draft: fills the open rows of an application when a person asks, with
 * `REQUEST_DRAFT`. Each row is one question to the model. The model gets the
 * confirmed brief, the company's facts, and the evidence and vault notes
 * that `mayRead` allows, and nothing else of ours.
 *
 * A statement is kept only when the words it rests on are on the page it
 * names, and it is stored with that source, as a model's. Where the material
 * doesn't answer an item, the row gets one question for a person instead.
 *
 * Nothing is drafted unless a decider allowed AI on the application, and
 * nothing when the funder bans it: `askModel` reads the call's own rule.
 */
import { z } from "zod";
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { askModel, type Material, type StopReason } from "../ask-model.js";
import {
  TYPES,
  read,
  settingsFor,
  type ApplicationState,
  type CallState,
  type CompanyState,
} from "../documents.js";
import { companyName } from "../facts.js";
import type { Ports } from "../ports.js";
import {
  factBlocks,
  factKey,
  readableEvidence,
  readableNotes,
  sendableFacts,
  sourceOfFact,
} from "../readable.js";
import {
  askedOf,
  changeableRows,
  itemLine,
  type AskedItem,
  type Row,
} from "../rows.js";
import { WriteRejected, write } from "../write.js";

const MOST_FILES = 8;
const MOST_NOTES = 6;
/** A step is cut off after ten minutes. Rows not reached by then wait for the next request. */
export const DRAFT_TIME_MS = 8 * 60_000;

/** What the job asks when the material answers nothing and the model asks nothing. */
export const NOTHING_FOUND =
  "Nothing in the brief, the facts or the files answers this item. What should it say?";

type DraftPorts = Omit<Ports, "refresh" | "mail" | "erasure" | "undos" | "web">;
type Fact = CompanyState["facts"][number];

export type DraftResult = {
  skipped?: "NO_APPLICATION" | "NOT_ASKED";
  /** Why no model wrote, or why it stopped before the last row. */
  stopped?: StopReason | "NO_CALL" | "NO_BRIEF" | "OUT_OF_TIME";
  /** Rows that got statements or files. */
  drafted: number;
  /** Rows that got a question. */
  asked: number;
  /** Rows left as they were. */
  left: number;
  /** Statements dropped because their words weren't on the page. */
  dropped: number;
};

/**
 * The lists must be there: an answer without them is no answer (BAD_ANSWER),
 * and leaves the row as it was. One malformed statement or file is dropped.
 */
const Drafted = z.object({
  statements: z.array(
    z
      .object({
        text: z.string().min(1),
        /** The key of the block the statement rests on. */
        from: z.string(),
        page: z.number().int().nullish(),
        words: z.string().min(1),
      })
      .nullable()
      .catch(null),
  ),
  /** The keys of the files that are what the item asks for. Left out for an answer in words. */
  files: z.array(z.string().nullable().catch(null)).nullish(),
  question: z.string().nullish().catch(null),
});
type Drafted = z.infer<typeof Drafted>;

/** The blocks a statement may rest on. The item's own text is the question, not a source. */
const isSource = (key: string) =>
  key === "brief" ||
  key === "answer" ||
  key.startsWith("fact:") ||
  key.startsWith("evidence:") ||
  key.startsWith("note:");

/** A row a job may draft: open, needed, and with nothing a person wrote or edited. */
function draftable(row: Row): boolean {
  return (
    row.state === "OPEN" &&
    !row.statements.some((each) => each.madeBy === "PERSON" || each.edited)
  );
}

function briefText(brief: NonNullable<ApplicationState["brief"]>): string {
  return [
    `Name: ${brief.name}`,
    `The problem: ${brief.problem}`,
    `The work: ${brief.work}`,
    `The result: ${brief.result}`,
    ...(brief.months == null ? [] : [`Months: ${brief.months}`]),
    ...(brief.cost == null ? [] : [`Cost: ${brief.cost}`]),
  ].join("\n");
}

/** A language code is put into the instructions only when it looks like one. */
const languageOf = (call: CallState): string | null =>
  call.languages.find((each) => /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(each)) ??
  null;

function instructionsFor(asked: AskedItem, language: string | null): string {
  const what =
    asked.kind === "DOCUMENT"
      ? `The item asks for a document. Say which of the files in the material is that document: give the keys of their blocks in "files". Write no statement unless the item also asks for words.`
      : `The item asks for an answer in words. Write it as statements, each one or two sentences, in the order they should be read. "files" stays empty.`;
  return [
    `The block with the key "item" holds one item a funder asks for. Prepare our answer to it from the rest of the material, and from nothing else.`,
    what,
    `Answer {"statements": [{"text", "from", "page", "words"}], "files": [], "question": null}.`,
    `Every statement must rest on the material: "from" is the key of the block that supports it, "page" its page, and "words" the exact words that support it, copied as they are. The block "item" supports nothing. Leave out what the material doesn't support.`,
    `When the material doesn't hold what the item needs, put one short question for a colleague in "question", in English, that names exactly what is missing. Ask one thing only. Otherwise "question" is null.`,
    language === null
      ? `Write "text" in the language of the item.`
      : `Write "text" in the language with the code ${language}.`,
    `Keep to the limit the item names, if it names one.`,
  ].join("\n");
}

export async function draft(
  ports: DraftPorts,
  applicationId: string,
): Promise<DraftResult> {
  const result: DraftResult = { drafted: 0, asked: 0, left: 0, dropped: 0 };
  const application = await read(ports, TYPES.application, applicationId);
  if (application === null) return { ...result, skipped: "NO_APPLICATION" };
  if (application.state.draftAskedAt == null) {
    return { ...result, skipped: "NOT_ASKED" };
  }
  // The request this run answers. A click made while it runs stays open.
  const askedAt = application.state.draftAskedAt;
  const on = { id: application.id, type: TYPES.application };
  const finish = async (
    stopped?: DraftResult["stopped"],
  ): Promise<DraftResult> => {
    await write(ports, {
      do: "RUN",
      on,
      actions: [GrantApplication.actions.finishDraft({ askedAt })],
    });
    return stopped === undefined ? result : { ...result, stopped };
  };

  const { state } = application;
  const rows = changeableRows(state).filter(draftable);
  result.left = rows.length;
  // Before a decider allows AI, and under a ban, nothing is even gathered.
  if (state.aiRule !== "ALLOWED" && state.aiRule !== "DISCLOSE") {
    return finish("AI_RULE");
  }
  const call =
    state.callId == null ? null : await read(ports, TYPES.call, state.callId);
  if (call === null) return finish("NO_CALL");
  const { brief } = state;
  if (brief == null || brief.confirmedBy == null) return finish("NO_BRIEF");

  const drive = await settingsFor(ports, application.id);
  const driveId = await ports.documents.driveOf(application.id);
  if (drive === null || driveId === null) return finish("NOT_READABLE");
  const settings = drive.settings.state;
  const company =
    state.companyId == null
      ? null
      : await read(ports, TYPES.company, state.companyId);
  const facts: Fact[] =
    company === null
      ? []
      : await sendableFacts(ports, company, driveId, settings);
  const shared: Material[] = [
    {
      kind: "OURS",
      key: "brief",
      label: "Our project",
      text: briefText(brief),
    },
    ...(company === null
      ? []
      : [
          {
            kind: "OURS",
            key: "company",
            label: "The company that applies",
            text: companyName(company),
          } as const,
        ]),
    ...factBlocks(facts),
  ];
  const language = languageOf(call.state);
  const startedAt = Date.parse(ports.clock.now());

  for (const row of rows) {
    if (Date.parse(ports.clock.now()) - startedAt > DRAFT_TIME_MS) {
      return finish("OUT_OF_TIME");
    }
    const asked = askedOf(state, call.state, row);
    if (
      asked === null ||
      asked.kind === "DECLARATION" ||
      asked.kind === "BUDGET"
    ) {
      // A signer declares and a person sets the budget. No model does either.
      continue;
    }
    const evidence = await readableEvidence(
      ports,
      driveId,
      settings,
      MOST_FILES,
      row.evidenceIds,
    );
    const notes = await readableNotes(
      ports,
      settings,
      `${asked.text} ${brief.name}`,
      MOST_NOTES,
    );
    const material: Material[] = [
      { kind: "OURS", key: "item", label: "The item", text: itemLine(asked) },
      ...shared,
      ...(row.question != null && row.answer != null
        ? [
            {
              kind: "OURS",
              key: "answer",
              label: `A colleague's answer to: ${row.question}`,
              text: row.answer,
            } as const,
          ]
        : []),
      ...evidence.map((each): Material => ({
        kind: "EVIDENCE",
        documentId: each.id,
      })),
      ...notes.map((noteId): Material => ({ kind: "NOTE", noteId })),
    ];

    let dropped = 0;
    const reply = await askModel(ports, {
      purpose: "DRAFT",
      about: application.id,
      rowId: row.id,
      instructions: instructionsFor(asked, language),
      material,
      shape: Drafted,
      checkQuotes: (answer, onPage): Drafted => {
        const kept = answer.statements.filter(
          (each) =>
            each !== null &&
            isSource(each.from) &&
            onPage({ key: each.from, page: each.page, words: each.words }),
        );
        dropped = answer.statements.length - kept.length;
        return { ...answer, statements: kept };
      },
    });
    if (!reply.ok) {
      // These hold for every row, so there is no point in going on.
      if (
        reply.stopped === "AI_RULE" ||
        reply.stopped === "SPENDING_LIMIT" ||
        reply.stopped === "SAME_MODEL" ||
        reply.stopped === "MODEL_REFUSED" ||
        reply.stopped === "MODEL_FAILED"
      ) {
        return finish(reply.stopped);
      }
      continue;
    }
    result.dropped += dropped;

    const now = ports.clock.now();
    const statements = reply.answer.statements.flatMap((each) => {
      if (each === null) return [];
      const fact = facts.find((found) => factKey(found.id) === each.from);
      const [kind, documentId] = each.from.startsWith("evidence:")
        ? (["EVIDENCE", each.from.slice("evidence:".length)] as const)
        : each.from.startsWith("note:")
          ? (["VAULT", each.from.slice("note:".length)] as const)
          : (["PERSON", undefined] as const);
      const source =
        fact !== undefined
          ? sourceOfFact(fact)
          : {
              kind,
              documentId,
              page: kind === "EVIDENCE" ? (each.page ?? undefined) : undefined,
              quote: each.words,
              seenAt: now,
            };
      return [{ id: ports.ids.next(), text: each.text, sources: [source] }];
    });
    const sent = new Set(evidence.map((each) => `evidence:${each.id}`));
    const files =
      asked.kind === "DOCUMENT"
        ? [...new Set(reply.answer.files ?? [])]
            .filter((key): key is string => key !== null && sent.has(key))
            .map((key) => key.slice("evidence:".length))
        : [];
    const theirs = reply.answer.question?.trim() ?? "";
    // A draft that brings no text and no file never replaces what the row
    // holds: the model's earlier text, a file, or a person's answer. Only a
    // question of the model's own still goes to a row that holds an answer,
    // and the person's answer stays beside it until they answer again.
    const empty = statements.length === 0 && files.length === 0;
    if (
      empty &&
      (row.statements.length > 0 ||
        row.evidenceIds.length > 0 ||
        (row.answer != null && theirs === ""))
    ) {
      continue;
    }
    const question = theirs !== "" ? theirs : empty ? NOTHING_FOUND : undefined;
    try {
      await write(ports, {
        do: "RUN",
        on,
        actions: [
          GrantApplication.actions.draftRow({
            rowId: row.id,
            statements,
            evidenceIds: files,
            question,
          }),
        ],
      });
    } catch (error) {
      // A person confirmed or wrote the row meanwhile, or a ban arrived. The row stays theirs.
      if (!(error instanceof WriteRejected)) throw error;
      continue;
    }
    result.left--;
    if (question === undefined) result.drafted++;
    else result.asked++;
  }
  return finish();
}
