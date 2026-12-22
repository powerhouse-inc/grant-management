/**
 * Draft: fills the open rows of an application when a person asks, with
 * `REQUEST_DRAFT`. A first ask plans what each answer says and which
 * criterion it serves (ADR 0055). Then each row is one question to the
 * model, with the confirmed brief, the company's facts and profile, the
 * answers already there, and the evidence and vault notes that `mayRead`
 * allows, and nothing else of ours.
 *
 * A statement is kept only when the words it rests on are on the page it
 * names, and it is stored with that source, as a model's. One that rests on
 * another answer of ours takes over that answer's source. Where the material
 * doesn't answer an item, the row gets one question for a person instead.
 * Code counts the length, and an answer over the item's limit is asked for
 * once more. A run that ends early says why on the application.
 *
 * Nothing is drafted unless a decider allowed AI on the application, and
 * nothing when the funder bans it: `askModel` reads the call's own rule.
 */
import { z } from "zod";
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import {
  rowText,
  textSize,
} from "../../../../editors/grant-management/kit/rules/check-application.js";
import { quoteIsOnPage } from "../../../../editors/grant-management/kit/rules/quote-is-on-page.js";
import { quotesKeptText } from "../../../../editors/grant-management/kit/sensitivity/index.js";
import {
  matchBlock,
  planAnswers,
  servedBy,
  type RowPlan,
} from "../answer-plan.js";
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
  sendable,
  sourceOfFact,
  type Sendable,
} from "../readable.js";
import { bestNotes, noteBlock, overview } from "../research.js";
import {
  askedOf,
  changeableRows,
  itemLine,
  limitWords,
  type AskedItem,
  type Row,
} from "../rows.js";
import { WriteRejected, write } from "../write.js";

const MOST_FILES = 8;
const FILE_CHARS = 30_000;
const MOST_NOTES = 8;
/** Notes on what the company is and makes, which every answer gets. */
const OVERVIEW_NOTES = 5;
/** A step is cut off after ten minutes. Rows not reached by then wait for the next request. */
export const DRAFT_TIME_MS = 8 * 60_000;

/** What the job asks when the material answers nothing and the model asks nothing. */
export const NOTHING_FOUND =
  "Nothing in the brief, the facts or the files answers this item. What should it say?";

type DraftPorts = Omit<Ports, "refresh" | "mail" | "erasure" | "undos" | "web">;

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

/** A draft as the funder would read it, for its length. */
const textOf = (answer: Drafted): string =>
  answer.statements.map((each) => each?.text.trim() ?? "").join(" ");

/** The blocks a statement may rest on. The item's own text is the question, not a source. */
const isSource = (key: string) =>
  key === "brief" ||
  key === "answer" ||
  key.startsWith("fact:") ||
  key.startsWith("profile:") ||
  key.startsWith("evidence:") ||
  key.startsWith("note:");

/** Text of ours that rests on sources of its own. */
const isOurs = (key: string) => key === "answers" || key === "before";

/** A row a job may draft: open, needed, and with nothing a person wrote or edited. */
function draftable(row: Row): boolean {
  return (
    row.state === "OPEN" &&
    !row.statements.some((each) => each.madeBy === "PERSON" || each.edited)
  );
}

/** Without labels: a quote that runs over two lines would miss the label between them. */
function briefText(brief: NonNullable<ApplicationState["brief"]>): string {
  return [
    brief.name,
    brief.problem,
    brief.work,
    brief.result,
    ...(brief.months == null ? [] : [`Months: ${brief.months}`]),
    ...(brief.cost == null ? [] : [`Cost: ${brief.cost}`]),
  ].join("\n");
}

/** A language code is put into the instructions only when it looks like one. */
const languageOf = (call: CallState): string | null =>
  call.languages.find((each) => /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(each)) ??
  null;

function instructionsFor(
  asked: AskedItem,
  language: string | null,
  tooLong: string | null,
  again: boolean,
): string {
  const limit = asked.kind === "ANSWER" ? limitWords(asked) : null;
  return [
    asked.kind === "DOCUMENT"
      ? `The funder's "item" asks for a document. Put the keys of the files in the material that are it in "files". Write statements only when it also asks for words.`
      : `Write our answer to the funder's "item", as statements of one or two sentences in reading order. "files" stays empty.`,
    `Answer {"statements": [{"text", "from", "page", "words"}], "files": [], "question": null}.`,
    ...(again
      ? [
          `Improve "before" instead of starting over, and say everything a colleague told us in "answer".`,
        ]
      : []),
    `text: what we tell the funder, as "we": plain and specific, with names, numbers and results, and no praise of ourselves. Get "plan" across, say nothing twice, here or in "answers", contradict nothing, and tell a plan as a plan.`,
    `from, page, words: the block, its page and the exact words that support the statement. Leave out what nothing supports; "item", "plan" and "draft" support nothing.`,
    `Answer every part of the item with all in the material that helps our case: what we have and have done, what we will do with the money, and what the funder and its users get.`,
    `question: the one missing thing that matters most, as a short English question for a colleague, or null. "text" never mentions a gap.`,
    language === null
      ? `Write "text" in the language of the item.`
      : `Write "text" in the language with the code ${language}.`,
    ...(limit === null
      ? []
      : [
          `Length: ${limit} in all. Use most of it while the material has more to say.`,
        ]),
    ...(tooLong === null
      ? []
      : [
          `"draft" is ${tooLong}. Shorten it to fit: keep what "plan" needs most.`,
        ]),
  ].join("\n");
}

/** What stops every row, so there is no point in going on. */
const STOPS_ALL: StopReason[] = [
  "AI_RULE",
  "SPENDING_LIMIT",
  "SAME_MODEL",
  "MODEL_REFUSED",
  "MODEL_FAILED",
];

const items = (count: number) => (count === 1 ? "1 item" : `${count} items`);

/** Why a draft ended early, for the person who asked. */
function whyStopped(
  stopped: NonNullable<DraftResult["stopped"]>,
  left: number,
): string {
  const reasons: Record<typeof stopped, string> = {
    AI_RULE: "The AI rule does not allow drafting.",
    NO_CALL: "The call could not be found.",
    NO_BRIEF: "A person confirms the brief before anything is drafted.",
    NOT_READABLE: "The material or the settings could not be read.",
    KEPT_TEXT: "The material contains text kept from AI.",
    SPENDING_LIMIT: "The monthly AI spending limit has been reached.",
    SAME_MODEL: "Choose a different model for drafting.",
    BAD_ANSWER: `The model gave no usable answer for ${items(left)}. Ask for the draft again.`,
    OUT_OF_TIME: `The draft ran out of time with ${items(left)} left. Ask again for the rest.`,
    MODEL_REFUSED:
      "The model service refused the draft. An admin checks the Grants connection.",
    MODEL_FAILED:
      "The model service didn't answer. Ask for the draft again in a few minutes.",
  };
  return reasons[stopped];
}

/** The other answers of the application, so a new one fits beside them. */
function answersBlock(
  application: ApplicationState,
  call: CallState,
  written: Map<string, string>,
  except: string,
  kept: Parameters<typeof quotesKeptText>[1],
): Material[] {
  const lines = application.rows.flatMap((row) => {
    if (row.id === except || row.state === "NOT_NEEDED") return [];
    const text = written.get(row.id) ?? rowText(row);
    const asked = askedOf(application, call, row);
    return asked === null || text === "" || quotesKeptText(text, kept)
      ? []
      : [`${itemLine(asked)}\n${text}`];
  });
  return lines.length === 0
    ? []
    : [
        {
          kind: "OURS",
          key: "answers",
          label: "Our answers to other items",
          text: lines.join("\n\n"),
        },
      ];
}

const planBlock = (plan: RowPlan | undefined): Material[] => {
  const text = [
    ...(plan?.message == null ? [] : [plan.message]),
    ...(plan?.wishes ?? []).map((each) => `The funder looks for: ${each.text}`),
  ].join("\n");
  return text === ""
    ? []
    : [{ kind: "OURS", key: "plan", label: "What this answer must do", text }];
};

type Said = Pick<
  Parameters<typeof GrantApplication.actions.draftRow>[0]["statements"][number],
  "text" | "sources"
>;

const NOTHING: Sendable = { facts: [], awards: [], profile: [] };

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
  // The rows a draft was still due to when it ended.
  let unanswered = 0;
  const finish = async (
    stopped?: DraftResult["stopped"],
  ): Promise<DraftResult> => {
    await write(ports, {
      do: "RUN",
      on,
      actions: [
        GrantApplication.actions.finishDraft({
          askedAt,
          ...(stopped === undefined
            ? {}
            : {
                stopped: {
                  at: ports.clock.now(),
                  why: whyStopped(stopped, unanswered),
                },
              }),
        }),
      ],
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
  const { facts, profile }: Sendable =
    company === null
      ? NOTHING
      : await sendable(ports, company, driveId, settings);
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
    ...profile.map((each): Material => ({
      kind: "OURS",
      key: `profile:${each.id}`,
      label: "What the company does",
      text: `${each.kind}: ${each.text}`,
    })),
    ...factBlocks(facts),
  ];
  const language = languageOf(call.state);
  const startedAt = Date.parse(ports.clock.now());

  // A signer declares and a person sets the budget. No model does either.
  const due = rows.flatMap((row) => {
    const asked = askedOf(state, call.state, row);
    return asked === null ||
      asked.kind === "DECLARATION" ||
      asked.kind === "BUDGET"
      ? []
      : [{ row, asked }];
  });
  if (due.length === 0) return finish();
  unanswered = due.length;
  const about =
    company === null
      ? []
      : await bestNotes(
          ports,
          settings,
          overview(companyName(company)),
          OVERVIEW_NOTES,
        );
  const planned = await planAnswers(
    ports,
    application.id,
    settings,
    due,
    servedBy(call.state),
    // The match proves nothing, so only the plan sees it, never the writer.
    [...shared, ...matchBlock(state.match, settings), ...about.map(noteBlock)],
  );
  if (!planned.ok) return finish(planned.stopped);
  const { plan } = planned;
  const written = new Map<string, string>();
  const said: Said[] = state.rows.flatMap((row) => row.statements);
  /** An answer of ours proves nothing, but the source under it does. */
  const under = (words: string): Said["sources"] =>
    said.find(
      ({ text, sources }) =>
        sources.length > 0 &&
        (quoteIsOnPage(words, null, [text]) ||
          quoteIsOnPage(text, null, [words])),
    )?.sources ?? [];
  let failed = 0;

  for (const { row, asked } of due) {
    if (Date.parse(ports.clock.now()) - startedAt > DRAFT_TIME_MS) {
      return finish("OUT_OF_TIME");
    }
    unanswered--;
    const evidence = await readableEvidence(
      ports,
      driveId,
      settings,
      MOST_FILES,
      row.evidenceIds,
    );
    const rowPlan = plan.rows.get(row.id);
    const notes = await bestNotes(
      ports,
      settings,
      [...(rowPlan?.searches ?? []), `${asked.text} ${brief.name}`],
      MOST_NOTES,
    );
    const before = rowText(row);
    const material: Material[] = [
      { kind: "OURS", key: "item", label: "The item", text: itemLine(asked) },
      ...planBlock(rowPlan),
      ...shared,
      ...answersBlock(
        state,
        call.state,
        written,
        row.id,
        settings.keptFromModels,
      ),
      // So a new draft keeps what a colleague answered in an earlier round.
      ...(before === "" || quotesKeptText(before, settings.keptFromModels)
        ? []
        : [
            {
              kind: "OURS",
              key: "before",
              label: "Our answer so far",
              text: before,
            } as const,
          ]),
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
        maxChars: FILE_CHARS,
      })),
      // A note found twice is sent once.
      ...[
        ...new Map(
          [...notes, ...plan.plans, ...about].map((each) => [each.id, each]),
        ).values(),
      ].map(noteBlock),
    ];

    const ask = (extra: Material[], tooLong: string | null) => {
      let dropped = 0;
      return askModel(ports, {
        purpose: "DRAFT",
        about: application.id,
        rowId: row.id,
        instructions: instructionsFor(
          asked,
          language,
          tooLong,
          before !== "" || row.answer != null,
        ),
        material: [...material, ...extra],
        shape: Drafted,
        checkQuotes: (answer, onPage): Drafted => {
          const kept = answer.statements.filter(
            (each) =>
              each !== null &&
              (isSource(each.from) ||
                (isOurs(each.from) && under(each.words).length > 0)) &&
              onPage({ key: each.from, page: each.page, words: each.words }),
          );
          dropped = answer.statements.length - kept.length;
          return { ...answer, statements: kept };
        },
      }).then((reply) => ({ reply, dropped }));
    };
    let { reply, dropped } = await ask([], null);
    if (!reply.ok) {
      if (STOPS_ALL.includes(reply.stopped)) {
        unanswered++;
        return finish(reply.stopped);
      }
      failed++;
      continue;
    }
    // Code counts, and an answer over the limit is asked for once more. The
    // shorter one is kept; the checks still name one that is too long.
    const lengthOf = (answer: Drafted) =>
      textSize(textOf(answer), unit === "WORDS" ? unit : "CHARACTERS");
    const unit = asked.kind === "ANSWER" ? asked.limitUnit : null;
    if (
      asked.limit !== null &&
      (unit === "CHARACTERS" || unit === "WORDS") &&
      lengthOf(reply.answer) > asked.limit
    ) {
      const length = lengthOf(reply.answer);
      const shorter = await ask(
        [
          {
            kind: "OURS",
            key: "draft",
            label: "Our draft, too long",
            text: textOf(reply.answer),
          },
        ],
        `${length} ${unit.toLowerCase()} long`,
      );
      if (
        shorter.reply.ok &&
        shorter.reply.answer.statements.length > 0 &&
        lengthOf(shorter.reply.answer) < length
      ) {
        ({ reply, dropped } = shorter);
      }
    }
    if (!reply.ok) continue;
    result.dropped += dropped;

    const now = ports.clock.now();
    const statements = reply.answer.statements.flatMap((each) => {
      if (each === null) return [];
      if (isOurs(each.from)) {
        const sources = under(each.words).map((source) => ({ ...source }));
        return [{ id: ports.ids.next(), text: each.text, sources }];
      }
      const fact = facts.find((found) => factKey(found.id) === each.from);
      const line = profile.find(({ id }) => `profile:${id}` === each.from);
      const [kind, documentId] = each.from.startsWith("evidence:")
        ? (["EVIDENCE", each.from.slice("evidence:".length)] as const)
        : each.from.startsWith("note:")
          ? (["VAULT", each.from.slice("note:".length)] as const)
          : (["PERSON", undefined] as const);
      const source =
        fact !== undefined
          ? sourceOfFact(fact)
          : line?.sources[0] !== undefined
            ? // A person confirmed the line; its note is where to check it.
              { ...line.sources[0] }
            : {
                kind,
                documentId,
                page:
                  kind === "EVIDENCE" ? (each.page ?? undefined) : undefined,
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
    if (statements.length > 0) {
      written.set(row.id, statements.map((each) => each.text).join(" "));
      said.push(...statements);
    }
    result.left--;
    if (question === undefined) result.drafted++;
    else result.asked++;
  }
  if (failed === 0) return finish();
  unanswered = failed;
  return finish("BAD_ANSWER");
}
