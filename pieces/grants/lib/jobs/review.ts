/**
 * Review: a second model reads the package the way a funder would, when a
 * person asks with `REQUEST_REVIEW`. It gets the text of the call and of
 * the package, and nothing else: no facts, no brief, no vault notes.
 *
 * A job can't open the package file. So the same text is built here from
 * the rows, the budget and the stored pages of the evidence. A file a model
 * may not read is left out and listed, so people see what the review didn't
 * cover.
 *
 * Only the findings are stored. The reviewer's overall yes or no is not,
 * because the app never shows a chance of winning.
 */
import { z } from "zod";
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { rowText } from "../../../../editors/grant-management/kit/rules/check-application.js";
import { askModel, type Material, type StopReason } from "../ask-model.js";
import {
  TYPES,
  read,
  settingsFor,
  type ApplicationState,
  type CallState,
} from "../documents.js";
import { fingerprint, normalised } from "../fingerprint.js";
import type { Doc, Ports } from "../ports.js";
import { isReadable } from "../readable.js";
import { askedOf, itemLine } from "../rows.js";
import { WriteRejected, write } from "../write.js";

export const MOST_FINDINGS = 30;

type ReviewPorts = Omit<
  Ports,
  "refresh" | "mail" | "erasure" | "undos" | "web"
>;

export type ReviewResult = {
  skipped?: "NO_APPLICATION" | "NOT_ASKED";
  /** Why nothing was stored. */
  stopped?: StopReason | "NO_CALL" | "NO_PACKAGE";
  findings: number;
  /** The files the reviewer wasn't shown. */
  notReviewed: string[];
};

/**
 * The list must be there: an answer without it, such as an error the
 * service passed on, is no review (BAD_ANSWER), and the earlier one stays.
 * One malformed finding is dropped.
 */
const Reviewed = z.object({
  findings: z.array(
    z
      .object({
        /** What the finding is about, in a few words, such as a criterion's name. */
        about: z.string().min(1),
        /** The key of the block of ours it is about. */
        row: z.string().nullish(),
        words: z.string().nullish(),
        text: z.string().min(1),
      })
      .nullable()
      .catch(null),
  ),
  /** Asked for, so the proof of the reviewer can use it. Never stored. */
  fund: z.boolean().nullish().catch(null),
});

const INSTRUCTIONS = [
  `You review a grant application for the funder. The material holds the funder's call, and then our package: one block for each item we answer, with a key that starts with "row:", a block "budget", and the files we attach.`,
  `Judge the package against the call only. You were shown nothing else, so don't assume anything else.`,
  `List the faults a funder's reviewer would find, the most serious first, at most ${MOST_FINDINGS}: an item not answered, a claim without proof, a criterion scored low, a limit broken, numbers that disagree, something the call asks for that is missing.`,
  `Answer {"findings": [{"about", "row", "words", "text"}], "fund": true or false}.`,
  `"about" names the criterion or the item in a few words. "row" is the key of our block the fault is in, or null when it is in no single block. "words" are the exact words of ours the fault is about, copied as they are, or null. "text" says in one or two English sentences what is wrong and what would fix it.`,
  `"fund" says whether you would fund this application as it stands.`,
].join("\n");

const rowKey = (rowId: string) => `row:${rowId}`;

/**
 * The ids of a review's findings. The same fault, on the same row and in the
 * same words, gets the same id on every review, so a person's dismissal
 * stays (`recordReview` keeps it). Two that would share an id get a counter.
 */
function reviewFindingIds(
  findings: readonly { check: string; rowId?: string; text: string }[],
): string[] {
  const seen = new Map<string, number>();
  return findings.map((each) => {
    const base = `review-${each.rowId ?? "all"}-${fingerprint(
      `${normalised(each.check)}|${normalised(each.text)}`,
    )}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}-${count}`;
  });
}

export type Package = {
  material: Material[];
  /** The files the reviewer isn't shown: private ones, and ones without text. */
  notReviewed: string[];
};

/** The text of the call and of the package, as the reviewer gets it. */
export async function packageFor(
  ports: Pick<Ports, "documents" | "pages">,
  application: Doc<ApplicationState>,
  call: Doc<CallState>,
): Promise<Package | null> {
  const drive = await settingsFor(ports, application.id);
  if (drive === null) return null;
  const settings = drive.settings.state;
  const { state } = application;
  const material: Material[] = [];

  for (const file of call.state.files) {
    if (file.copy == null || (file.pages ?? 0) === 0) continue;
    material.push({
      kind: "CALL_FILE",
      callId: call.id,
      fileId: file.id,
      name: file.name,
      pages: await ports.pages.read(call.id, file.id, file.pages ?? 0),
    });
  }
  const criteria = call.state.criteria.filter((each) => !each.gone);
  if (criteria.length > 0) {
    material.push({
      kind: "OURS",
      key: "criteria",
      label: "The call's award criteria",
      text: criteria
        .map(
          (each) =>
            `[${each.number}] ${each.name}${each.maxPoints == null ? "" : ` (${each.maxPoints} points)`}`,
        )
        .join("\n"),
    });
  }

  const shown = new Set<string>();
  const notReviewed = new Set<string>();
  // A package lists its personal files and never holds them.
  const built = state.packages
    .filter((each) => !each.outdated)
    .toSorted((a, b) => b.builtAt.localeCompare(a.builtAt))
    .at(0);
  for (const id of built?.personalFileIds ?? []) notReviewed.add(id);

  for (const row of state.rows) {
    if (row.state === "NOT_NEEDED") continue;
    const asked = askedOf(state, call.state, row);
    if (asked === null) continue;
    const files: string[] = [];
    for (const id of row.evidenceIds) {
      const evidence = await read(ports, TYPES.evidence, id);
      const readable =
        evidence !== null &&
        (evidence.state.pages ?? 0) > 0 &&
        isReadable(evidence, settings);
      if (!readable) {
        notReviewed.add(id);
        files.push("A file you are not shown.");
        continue;
      }
      shown.add(id);
      files.push(`The file in the block evidence:${id}.`);
    }
    const answer = rowText(row);
    material.push({
      kind: "OURS",
      key: rowKey(row.id),
      label: "Our answer to an item",
      text: [
        `The item: ${itemLine(asked)}`,
        `Our answer: ${answer === "" ? "(none)" : answer}`,
        ...(files.length === 0 ? [] : [`Attached: ${files.join(" ")}`]),
      ].join("\n"),
    });
  }

  if (state.budget.length > 0 || state.requested != null) {
    const total = state.budget.reduce((sum, line) => sum + line.amount, 0);
    material.push({
      kind: "OURS",
      key: "budget",
      label: "Our budget",
      text: [
        ...state.budget.map(
          (line) =>
            `${line.category}, ${line.description}: ${line.amount}${line.eligible ? "" : " (not eligible)"}`,
        ),
        `Total: ${total}`,
        ...(state.requested == null ? [] : [`Requested: ${state.requested}`]),
      ].join("\n"),
    });
  }
  for (const id of shown) material.push({ kind: "EVIDENCE", documentId: id });
  return { material, notReviewed: [...notReviewed].toSorted() };
}

export type ReviewerAnswer =
  | {
      ok: true;
      findings: {
        check: string;
        rowId?: string;
        quote?: string;
        text: string;
      }[];
      notReviewed: string[];
      /** The reviewer's overall yes or no. For the proof of the reviewer only: no job stores it. */
      fund: boolean | null;
    }
  | { ok: false; stopped: StopReason | "NO_CALL" };

/** Asks the reviewer. It writes nothing but the cost and the log of the use. */
export async function askReviewer(
  ports: ReviewPorts,
  application: Doc<ApplicationState>,
): Promise<ReviewerAnswer> {
  const { callId } = application.state;
  const call = callId == null ? null : await read(ports, TYPES.call, callId);
  if (call === null) return { ok: false, stopped: "NO_CALL" };
  const pack = await packageFor(ports, application, call);
  if (pack === null) return { ok: false, stopped: "NOT_READABLE" };
  const rowIds = new Set(application.state.rows.map((row) => row.id));

  const reply = await askModel(ports, {
    purpose: "REVIEW",
    about: application.id,
    instructions: INSTRUCTIONS,
    material: pack.material,
    shape: Reviewed,
    // A finding stays without its quote when the words aren't ours.
    checkQuotes: (answer, onPage) => ({
      ...answer,
      findings: answer.findings.map((each) =>
        each === null ||
        each.words == null ||
        (each.row != null && onPage({ key: each.row, words: each.words }))
          ? each
          : { ...each, words: null },
      ),
    }),
  });
  if (!reply.ok) return { ok: false, stopped: reply.stopped };

  const findings = reply.answer.findings.flatMap((each) => {
    if (each === null) return [];
    const rowId = each.row?.startsWith("row:") ? each.row.slice(4) : undefined;
    const known = rowId !== undefined && rowIds.has(rowId);
    return [
      {
        check: each.about.slice(0, 120),
        ...(known ? { rowId } : {}),
        ...(known && each.words != null ? { quote: each.words } : {}),
        text: each.text,
      },
    ];
  });
  return {
    ok: true,
    findings: findings.slice(0, MOST_FINDINGS),
    notReviewed: pack.notReviewed,
    fund: reply.answer.fund ?? null,
  };
}

export async function review(
  ports: ReviewPorts,
  applicationId: string,
): Promise<ReviewResult> {
  const nothing = { findings: 0, notReviewed: [] };
  const application = await read(ports, TYPES.application, applicationId);
  if (application === null) return { ...nothing, skipped: "NO_APPLICATION" };
  const { state } = application;
  if (state.reviewAskedAt == null) return { ...nothing, skipped: "NOT_ASKED" };
  const askedAt = state.reviewAskedAt;
  const stop = async (stopped: NonNullable<ReviewResult["stopped"]>) => {
    const reasons = {
      AI_RULE: "The AI rule does not allow review.",
      NO_CALL: "The call could not be found.",
      NO_PACKAGE: "Build a current package before asking for review.",
      NOT_READABLE: "The review material or settings could not be read.",
      KEPT_TEXT: "The material contains text kept from AI.",
      SPENDING_LIMIT: "The monthly AI spending limit has been reached.",
      SAME_MODEL: "Choose a different model for review.",
      BAD_ANSWER: "The reviewer did not return a usable answer.",
      MODEL_REFUSED:
        "The model service refused the review. An admin checks the Grants connection.",
      MODEL_FAILED:
        "The model service didn't answer. Ask for the review again in a few minutes.",
    };
    await write(ports, {
      do: "RUN",
      on: application,
      actions: [
        GrantApplication.actions.finishReview({
          askedAt,
          at: ports.clock.now(),
          why: reasons[stopped],
        }),
      ],
    });
    return { ...nothing, stopped };
  };
  // Before a decider allows AI, and under a ban, nothing is even gathered.
  if (state.aiRule !== "ALLOWED" && state.aiRule !== "DISCLOSE") {
    return stop("AI_RULE");
  }
  // The rows changed after the request, so the package asked about is gone.
  if (!state.packages.some((each) => !each.outdated)) {
    return stop("NO_PACKAGE");
  }

  const answer = await askReviewer(ports, application);
  if (!answer.ok) return stop(answer.stopped);
  const ids = reviewFindingIds(answer.findings);
  try {
    await write(ports, {
      do: "RUN",
      on: application,
      actions: [
        GrantApplication.actions.recordReview({
          findings: answer.findings.map((each, index) => ({
            id: ids[index],
            ...each,
          })),
          notReviewed: answer.notReviewed,
          // A request made while the reviewer read stays open for its own run.
          askedAt,
        }),
      ],
    });
  } catch (error) {
    // A ban arrived while the reviewer was reading.
    if (!(error instanceof WriteRejected)) throw error;
    return stop("AI_RULE");
  }
  return { findings: answer.findings.length, notReviewed: answer.notReviewed };
}
