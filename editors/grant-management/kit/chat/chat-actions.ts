/**
 * What the chat may write, and which of its writes always wait for the
 * person's click. Pure: the tools ask it before anything is sent.
 *
 * The chat is a model, so text it writes is the model's. Three kinds of
 * operation never come from the chat:
 *
 * - a job's or the server's own (a draft, a reading, a review, a fit, a
 *   spending record): signed by the person, it would pass as theirs or
 *   fake what a job found;
 * - a person's words (a row, an answer, the brief, a judgement, an
 *   evidence file's details, a lesson, a fact made by a person): the
 *   model's text would be stored as the person's and lose its AI mark;
 * - anything else: the drive's own operations, a document's lifecycle,
 *   UNDO, REDO and PRUNE, which take operations back without a reducer.
 *
 * Drafting is the drafting job's: the chat asks for it (REQUEST_DRAFT),
 * and the job applies the AI rules of the application and the call.
 *
 * A person's decisions and permissions (people-only.ts, every settings
 * write, privacy labels, corrections of what the funder said, deletes)
 * always wait for the approval card, even with auto-approve on or after
 * "approve all": the model reads funder pages and vault notes, which may
 * carry instructions, and only a person makes a person's decision.
 */
import { PEOPLE_ONLY_ACTIONS } from "./people-only.js";

/** Operations a job or the server writes; never the chat. */
const JOBS_ONLY = [
  // Grant Application
  "FINISH_REFRESH",
  "CLAIM_MATCH",
  "SET_MATCH",
  "MATCH_FAILED",
  "PROPOSE_JUDGEMENTS",
  "MARK_MISSED",
  "SYNC_CALL",
  "DRAFT_ROW",
  "FINISH_DRAFT",
  "RECORD_CHECKS",
  "RECORD_REVIEW",
  "FINISH_REVIEW",
  "LOG_AI_USE",
  "PROPOSE_RESULT",
  "RECORD_WRITE_BACK_SENT",
  "RECORD_WRITE_BACK_FAILED",
  // Grant Call
  "SET_CALL_DETAILS",
  "SET_CALL_AI_RULE",
  "SET_CALL_DATE",
  "SET_FILE_COPY",
  "START_READING",
  "RECORD_READING",
  "FAIL_READING",
  "SET_FIT",
  "SET_CALL_ENGLISH",
  "SET_COMPANY_ENGLISH",
  "SET_PAST_AWARDS",
  "RECORD_CHANGE",
  // Grant Company
  "FINISH_FACTS",
  "PROPOSE_PROFILE",
  "FINISH_PROFILE",
  // Grant Evidence
  "SET_FILE_TEXT",
  "PROPOSE_DETAILS",
  // Grant Settings
  "RECORD_SPENDING",
  "RECORD_ERASURE_NEEDED",
  "FINISH_ERASURE_ASK",
  "RECORD_REMINDER",
  "REPORT_MODEL_PROBLEM",
  "CLEAR_MODEL_PROBLEM",
  // Grant Source
  "RECORD_CHECK",
] as const;

/**
 * Operations the screen writes as one step of its own work: a package is
 * built in the browser and uploaded before it is recorded.
 */
const SCREEN_ONLY = ["ADD_PACKAGE"] as const;

/** Operations that store a person's own words; the chat's would pass as theirs. */
const PERSONS_WORDS = [
  "WRITE_ROW",
  "ANSWER_QUESTION",
  "SET_BRIEF",
  "JUDGE_CONDITION",
  "EXPLAIN_MISSED",
  "SET_LESSON",
  "SET_DETAILS",
  // A budget line's category and description go to the funder in the package.
  "SET_BUDGET_LINE",
  // A person says they read a call's file themselves; a model can't say it for them.
  "MARK_FILE_READ",
  "UNMARK_FILE_READ",
] as const;

/** Decisions and permissions beyond the people-only list: always asked. */
const ALSO_ALWAYS_ASKED = [
  // Grant Application
  "WITHDRAW",
  "RECORD_REQUEST",
  "CORRECT_REQUEST",
  "REMOVE_REQUEST",
  "MARK_REQUEST_ANSWERED",
  "REJECT_PROPOSED_RESULT",
  "SET_KEEP_FILES_UNTIL",
  // Grant Call: a person's corrections of what the funder said
  "CORRECT_DETAILS",
  "ADD_DATE",
  "CORRECT_DATE",
  "CORRECT_ITEM",
  "ADD_ITEM",
  // Grant Company
  "CONFIRM_FACT",
  "DISMISS_PROFILE",
  "LEAVE_OUT_NOTE",
  "REMOVE_FACT",
  // Grant Evidence: the file and its privacy labels
  "SET_FILE",
  "SET_PRIVACY",
  // Grant Settings
  "SET_PERSON",
  "REMOVE_PERSON",
  "SET_VAULT_DRIVE",
  "APPROVE_TOPIC",
  "WITHDRAW_TOPIC",
  "CONFIRM_ERASURE",
  "KEEP_FROM_MODELS",
  "ALLOW_TO_MODELS",
  "SET_SUGGESTING",
  "SET_MONTHLY_LIMIT",
] as const;

/** Ordinary writes: asked on the card unless the person turned auto-approve on. */
const ORDINARY = [
  // Grant Application
  "SET_CALL",
  "REQUEST_MATCH",
  "REQUEST_REFRESH",
  "SET_EXTRA_ITEM",
  "REMOVE_EXTRA_ITEM",
  "REQUEST_DRAFT",
  "REOPEN_ROW",
  "SKIP_ROW",
  "ASSIGN_ROW",
  "REMOVE_BUDGET_LINE",
  "SET_REQUESTED",
  "REQUEST_REVIEW",
  "REMOVE_LESSON",
  // Grant Call
  "ADD_CALL_FILE",
  "REQUEST_FETCH",
  "REQUEST_READING",
  // Grant Company: a fact only as the model's (checked below)
  "SET_FACT",
  "REQUEST_FACTS",
  "REQUEST_PROFILE",
  "SET_AWARD",
  "REMOVE_AWARD",
  "SET_SIGNER",
  "REMOVE_SIGNER",
  // Grant Evidence
  "REQUEST_FILE_READING",
  // Grant Source
  "SET_SOURCE",
  "SET_ACTIVE",
] as const;

const ALWAYS_ASKED = new Set<string>([
  ...PEOPLE_ONLY_ACTIONS,
  ...ALSO_ALWAYS_ASKED,
]);

/** Every operation type the chat may send; `addActions` refuses the rest. */
export const CHAT_ACTION_TYPES: readonly string[] = [
  ...new Set<string>([...ORDINARY, ...ALWAYS_ASKED]),
];

const ALLOWED = new Set(CHAT_ACTION_TYPES);
const JOBS = new Set<string>(JOBS_ONLY);
const WORDS = new Set<string>(PERSONS_WORDS);
const SCREEN = new Set<string>(SCREEN_ONLY);

/** The kinds of record the chat may create. Settings is one per drive, made by the app. */
export const CREATABLE_TYPES: readonly string[] = [
  "grant-management/company",
  "grant-management/evidence",
  "grant-management/source",
  "grant-management/call",
  "grant-management/application",
];

/** The refusals, as the model reads them. */
export const ACTION_REFUSALS = {
  jobs: (type: string) =>
    `Refused: ${type} is written by a Grant Management job, never from the chat. Ask for the job instead (REQUEST_MATCH, REQUEST_REFRESH, REQUEST_DRAFT, REQUEST_REVIEW, REQUEST_READING, REQUEST_FETCH, REQUEST_FACTS, REQUEST_PROFILE or REQUEST_FILE_READING), or tell the user what to do on the screen.`,
  words: (type: string) =>
    `Refused: ${type} stores a person's own words, and what you write is the model's. Never write rows, answers, the brief, budget lines, judgements, an evidence file's details or lessons for the user; to have rows drafted, send REQUEST_DRAFT, which the drafting job answers under the AI rules. Offer your text in the conversation for the user to write in themselves.`,
  screen: (type: string) =>
    `Refused: ${type} is written by the Application screen when it builds a package. Tell the user to build it under Package on the Application screen.`,
  personFact:
    "Refused: a fact from the chat is the model's. Send SET_FACT with madeBy MODEL and a source other than PERSON; the user confirms it on the company screen.",
  aiRule:
    "Refused: the chat may only tighten a call's AI rule to BANNED. Setting it to anything else is the user's, on the call screen.",
  other: (type: string) =>
    `Refused: ${type} is not an operation the chat may send. UNDO, REDO, PRUNE, the drive's own operations and a document's lifecycle never come from the chat; create and delete records with createDocument and deleteDocument.`,
  noActions: "Refused: name at least one action to send.",
} as const;

const isObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export type ChatActionKind =
  "jobs" | "screen" | "words" | "asked" | "ordinary" | "other";

/** How the chat treats an operation type. */
export function chatActionKind(type: string): ChatActionKind {
  if (JOBS.has(type)) return "jobs";
  if (SCREEN.has(type)) return "screen";
  if (WORDS.has(type)) return "words";
  if (ALWAYS_ASKED.has(type)) return "asked";
  return ALLOWED.has(type) ? "ordinary" : "other";
}

/** Why one action may not come from the chat, or null when it may. */
function refusalFor(action: unknown): string | null {
  const type =
    isObject(action) && typeof action.type === "string" ? action.type : "";
  const kind = chatActionKind(type);
  if (kind === "jobs") return ACTION_REFUSALS.jobs(type);
  if (kind === "screen") return ACTION_REFUSALS.screen(type);
  if (kind === "words") return ACTION_REFUSALS.words(type);
  if (kind === "other")
    return ACTION_REFUSALS.other(type || "An action without a type");
  const input = isObject(action) && isObject(action.input) ? action.input : {};
  if (type === "SET_FACT") {
    const source = isObject(input.source) ? input.source : {};
    const maker =
      input.madeBy ?? (source.kind === "PERSON" ? "PERSON" : "MODEL");
    if (maker !== "MODEL") return ACTION_REFUSALS.personFact;
  }
  if (type === "CORRECT_DETAILS" && input.aiRule != null) {
    const rule = isObject(input.aiRule) ? input.aiRule.rule : undefined;
    if (rule !== "BANNED") return ACTION_REFUSALS.aiRule;
  }
  return null;
}

/** Why a batch of actions may not come from the chat, or null when every one may. */
export function actionsRefusal(actions: unknown): string | null {
  if (!Array.isArray(actions) || actions.length === 0)
    return ACTION_REFUSALS.noActions;
  for (const action of actions) {
    const why = refusalFor(action);
    if (why) return why;
  }
  return null;
}

/** Why the agent may not write as the signer now. */
export const SIGNER_REFUSALS = {
  signedOut:
    "Refused: nobody is signed in, so the change can't be signed. Tell the user to sign in; nothing was changed.",
  changed:
    "Refused: a different person is signed in than when this answer began, so nothing more is changed in this answer. Tell the user to ask again.",
} as const;

/**
 * Why the agent may not write now, or null: a change is signed by the
 * person the answer began with, and by nobody else (ADR 0005).
 * @param turnPerson the signed-in address when the answer began, or null
 * @param signer the address that would sign now, or null when none can
 */
export function signerRefusal(
  turnPerson: string | null,
  signer: string | null,
): string | null {
  if (!signer) return SIGNER_REFUSALS.signedOut;
  if (!turnPerson || turnPerson.toLowerCase() !== signer.toLowerCase())
    return SIGNER_REFUSALS.changed;
  return null;
}

/**
 * Whether a tool call waits for the person's click whatever auto-approve
 * says: a delete, or a batch holding a decision or a permission.
 */
export function alwaysAsks(toolName: string, args: unknown): boolean {
  if (toolName === "deleteDocument") return true;
  if (toolName !== "addActions") return false;
  const actions = isObject(args) ? args.actions : undefined;
  // A batch that can't be read is asked, never run on a guess.
  if (!Array.isArray(actions)) return true;
  return actions.some(
    (action) =>
      !isObject(action) ||
      typeof action.type !== "string" ||
      ALWAYS_ASKED.has(action.type),
  );
}
