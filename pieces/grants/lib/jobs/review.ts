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
 * A first ask judges each award criterion on its own, and code checks that
 * every one got an answer and that a strong one quotes us (ADR 0055). A
 * second ask lists the other faults.
 *
 * Only the findings and how each criterion stands are stored. The
 * reviewer's overall yes or no is not, because the app never shows a chance
 * of winning.
 */
import { z } from "zod";
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { rowText } from "../../../../editors/grant-management/kit/rules/check-application.js";
import { wishLines, wishesOf, type Wish } from "../answer-plan.js";
import {
  askModel,
  type Material,
  type OnPage,
  type StopReason,
} from "../ask-model.js";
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
import { callPages } from "../research.js";
import { askedOf, itemLine } from "../rows.js";
import { WriteRejected, write } from "../write.js";

export const MOST_FINDINGS = 30;
/** Criteria one ask judges, so each gets its due. */
const CRITERIA_AT_ONCE = 8;
/** The most characters of the call's pages, and of one file of ours. */
const CALL_MOST = 100_000;
const FILE_CHARS = 40_000;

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

const words = z.string().trim().min(1);
const maybe = words.nullish().catch(null);
/** One fault. A malformed one is dropped. */
const fault = {
  /** The key of the block of ours it is about. */
  row: maybe,
  words: maybe,
  text: words,
  fix: maybe,
  serious: z.boolean().nullish().catch(null),
};
const Fault = z.object(fault).nullable().catch(null);

/**
 * The lists must be there: an answer without them, such as an error the
 * service passed on, is no review (BAD_ANSWER), and the earlier one stays.
 */
const Judged = z.object({
  criteria: z.array(
    z
      .object({
        id: z.string(),
        standing: z.enum(["STRONG", "WEAK", "MISSING"]),
        because: words,
        row: maybe,
        words: maybe,
        faults: z.array(Fault).catch([]),
      })
      .nullable()
      .catch(null),
  ),
});
type JudgedCriterion = NonNullable<z.infer<typeof Judged>["criteria"][number]>;
const Reviewed = z.object({
  findings: z.array(
    z
      .object({
        /** What the finding is about, in a few words. */
        about: words,
        ...fault,
      })
      .nullable()
      .catch(null),
  ),
  /** Asked for, so the proof of the reviewer can use it. Never stored. */
  fund: z.boolean().nullish().catch(null),
});

const ROLE = `You review a grant application for the funder. Judge our package, the blocks "row:…", "budget" and "evidence:…", against the call only. Assume nothing you weren't shown.`;
const FAULT = [
  `row, words: the key of our block and its exact words the fault is in, or null.`,
  `text: what is wrong, in one plain English sentence. fix: what to write or attach instead. serious: true only when it could sink the application.`,
];
const BY_CRITERION = [
  ROLE,
  `Judge each line of "criteria" on its own. Answer {"criteria": [{"id", "standing", "because", "row", "words", "faults": [{"row", "words", "text", "fix", "serious"}]}]}, every line once.`,
  `standing: STRONG when our words prove it, WEAK when we only claim it or leave a gap, MISSING when we say nothing about it.`,
  `because: one plain English sentence. row, words: the key of our block and its exact words that show it, or null when MISSING.`,
  `faults: what costs points here, worst first, at most 3.`,
  ...FAULT,
].join("\n");
const THE_REST = [
  ROLE,
  `List what a reviewer would fault, worst first: a claim without proof, numbers or facts that disagree, something the call asks for that is missing, words a stranger can't follow. Leave out every fault "found" already names, in whatever words. An empty list is a good answer.`,
  `Answer {"findings": [{"about", "row", "words", "text", "fix", "serious"}], "fund": true or false}.`,
  `about: the item or subject in a few words. fund: whether you would fund it as it stands.`,
  ...FAULT,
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

  const { material: pages } = await callPages(ports, call, CALL_MOST);
  material.push(...pages);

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
      const text = await ports.pages.read(id, null, evidence.state.pages ?? 0);
      const long = text.join("").length > FILE_CHARS;
      files.push(
        `The file in the block evidence:${id}${long ? ", a long one: you see its first pages" : ""}.`,
      );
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
  for (const id of shown) {
    material.push({ kind: "EVIDENCE", documentId: id, maxChars: FILE_CHARS });
  }
  return { material, notReviewed: [...notReviewed].toSorted() };
}

type ReviewFinding = {
  check: string;
  rowId?: string;
  quote?: string;
  text: string;
  fix?: string;
  serious?: boolean;
  criterionId?: string;
};
type CriterionStands = {
  criterionId?: string;
  name: string;
  standing: JudgedCriterion["standing"];
  because: string;
  rowId?: string;
  quote?: string;
};

export type ReviewerAnswer =
  | {
      ok: true;
      findings: ReviewFinding[];
      /** Null when the call says nothing to judge by. */
      criteria: CriterionStands[] | null;
      notReviewed: string[];
      /** The reviewer's overall yes or no. For the proof of the reviewer only: no job stores it. */
      fund: boolean | null;
    }
  | { ok: false; stopped: StopReason | "NO_CALL" };

/** Our words stay only when they are in the block named. A fault stands without them. */
const checked = <T extends { row?: string | null; words?: string | null }>(
  each: T,
  onPage: OnPage,
): T =>
  each.words == null ||
  (each.row != null && onPage({ key: each.row, words: each.words }))
    ? each
    : { ...each, words: null };

/**
 * How the package stands on each criterion. One the model left out, or
 * called strong without words of ours, is asked once more, and is left out
 * if it still has no answer.
 */
async function judgeCriteria(
  ports: ReviewPorts,
  about: string,
  material: Material[],
  wishes: Wish[],
): Promise<
  | { ok: true; judged: Map<Wish, JudgedCriterion> }
  | { ok: false; stopped: StopReason }
> {
  const judged = new Map<Wish, JudgedCriterion>();
  const ask = (some: Wish[]) =>
    askModel(ports, {
      purpose: "REVIEW",
      about,
      instructions: BY_CRITERION,
      material: [
        ...material,
        {
          kind: "OURS",
          key: "criteria",
          label: "What the funder decides by",
          text: wishLines(some),
        },
      ],
      shape: Judged,
      checkQuotes: (answer, onPage) => ({
        criteria: answer.criteria.map((each) =>
          each === null
            ? null
            : {
                ...checked(each, onPage),
                faults: each.faults.map((one) =>
                  one === null ? null : checked(one, onPage),
                ),
              },
        ),
      }),
    });
  const take = (some: Wish[], answers: (JudgedCriterion | null)[]) => {
    for (const wish of some) {
      const answer = answers.find((each) => each?.id === wish.key);
      if (answer == null) continue;
      if (answer.standing === "STRONG" && answer.words == null) continue;
      judged.set(wish, answer);
    }
  };
  for (let start = 0; start < wishes.length; start += CRITERIA_AT_ONCE) {
    const some = wishes.slice(start, start + CRITERIA_AT_ONCE);
    const reply = await ask(some);
    if (!reply.ok) return { ok: false, stopped: reply.stopped };
    take(some, reply.answer.criteria);
  }
  const open = wishes
    .filter((each) => !judged.has(each))
    .slice(0, CRITERIA_AT_ONCE);
  if (open.length > 0) {
    const reply = await ask(open);
    if (reply.ok) take(open, reply.answer.criteria);
  }
  return { ok: true, judged };
}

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
  /** Where it is in our package, for a person: a row we know, with our words. */
  const place = (each: { row?: string | null; words?: string | null }) => {
    const rowId = each.row?.startsWith("row:") ? each.row.slice(4) : undefined;
    return rowId === undefined || !rowIds.has(rowId)
      ? {}
      : { rowId, ...(each.words == null ? {} : { quote: each.words }) };
  };
  const found = (
    check: string,
    each: NonNullable<z.infer<typeof Fault>>,
    criterionId: string | null = null,
  ): ReviewFinding => ({
    check: check.slice(0, 120),
    ...place(each),
    text: each.text,
    ...(each.fix == null ? {} : { fix: each.fix }),
    ...(each.serious == null ? {} : { serious: each.serious }),
    ...(criterionId === null ? {} : { criterionId }),
  });

  const wishes = wishesOf(call.state);
  const byCriterion =
    wishes.length === 0
      ? null
      : await judgeCriteria(ports, application.id, pack.material, wishes);
  if (byCriterion !== null && !byCriterion.ok) return byCriterion;

  const judged = [...(byCriterion?.judged ?? [])];
  const known = judged.flatMap(([, answer]) =>
    answer.faults.flatMap((each) => (each === null ? [] : [each.text])),
  );
  const reply = await askModel(ports, {
    purpose: "REVIEW",
    about: application.id,
    instructions: THE_REST,
    material: [
      ...pack.material,
      ...(known.length === 0
        ? []
        : [
            {
              kind: "OURS",
              key: "found",
              label: "Faults already found",
              text: known.join("\n"),
            } as const,
          ]),
    ],
    shape: Reviewed,
    checkQuotes: (answer, onPage) => ({
      ...answer,
      findings: answer.findings.map((each) =>
        each === null ? null : checked(each, onPage),
      ),
    }),
  });
  if (!reply.ok) return { ok: false, stopped: reply.stopped };

  const findings = [
    ...judged.flatMap(([wish, answer]) =>
      answer.faults.flatMap((each) =>
        each === null ? [] : [found(wish.name, each, wish.criterionId)],
      ),
    ),
    ...reply.answer.findings.flatMap((each) =>
      each === null ? [] : [found(each.about, each)],
    ),
  ].toSorted((a, b) => Number(b.serious === true) - Number(a.serious === true));
  return {
    ok: true,
    findings: findings.slice(0, MOST_FINDINGS),
    criteria:
      byCriterion === null
        ? null
        : judged.map(([wish, answer]) => ({
            ...(wish.criterionId === null
              ? {}
              : { criterionId: wish.criterionId }),
            name: wish.name,
            standing: answer.standing,
            because: answer.because,
            ...place(answer),
          })),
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
          ...(answer.criteria === null ? {} : { criteria: answer.criteria }),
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
