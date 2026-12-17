/**
 * The two rules on AI the Call screen shows: the funder's, kept on the
 * call, and ours, kept on the application. The screen says what the
 * Application screen and the jobs do (ADR 0015, ADR 0016, ADR 0018): our
 * rule governs the application, and only a funder's ban overrides it. A
 * funder that says nothing ("not stated") stops nothing a decider allowed.
 * Without an application, the funder's rule is all there is to show.
 */
import type { AiRuleKind, ApplicationState, CallState } from "./types.js";

/** From the least strict to the strictest, as CONTEXT.md orders them. */
const BY_STRICTNESS: readonly AiRuleKind[] = [
  "ALLOWED",
  "DISCLOSE",
  "NOT_STATED",
  "BANNED",
];

export function isStricter(rule: AiRuleKind, than: AiRuleKind): boolean {
  return BY_STRICTNESS.indexOf(rule) > BY_STRICTNESS.indexOf(than);
}

/** The funder's rule as the call holds it. A call that says nothing is "not stated". */
export function callRule(call: Pick<CallState, "aiRule">): AiRuleKind {
  return call.aiRule?.rule ?? "NOT_STATED";
}

/**
 * Who set the call's rule: a person, a reading of the call, or nobody yet.
 * A ban that a reading finds replaces a person's weaker rule and is then
 * the reading's.
 */
export function callRuleSetBy(
  call: Pick<CallState, "aiRule" | "setByPerson">,
): "PERSON" | "READING" | "NOBODY" {
  if (call.aiRule == null) return "NOBODY";
  return call.setByPerson.includes("aiRule") ? "PERSON" : "READING";
}

export type RulingAiRule = {
  /** The rule that holds: the funder's ban, else our rule, else the funder's. */
  rule: AiRuleKind;
  call: AiRuleKind;
  application: AiRuleKind | null;
  /** True when the funder bans AI. No rule on the application opens that. */
  funderBans: boolean;
  /** True when a reading of the call found the ban, and no person set it. */
  banFoundByReading: boolean;
  /**
   * True when our rule lets AI do more than the funder's stated rule, such
   * as "allowed" where the funder asks for AI to be disclosed. It still
   * holds, so the screen warns. A funder that says nothing never sets it.
   */
  oursLooser: boolean;
};

export function rulingAiRule(
  call: Pick<CallState, "aiRule" | "setByPerson">,
  application: Pick<ApplicationState, "aiRule"> | null,
): RulingAiRule {
  const ofCall = callRule(call);
  const ofApplication = application?.aiRule ?? null;
  const funderBans = ofCall === "BANNED";
  const rule = funderBans ? "BANNED" : (ofApplication ?? ofCall);
  return {
    rule,
    call: ofCall,
    application: ofApplication,
    funderBans,
    banFoundByReading: funderBans && callRuleSetBy(call) === "READING",
    oursLooser:
      !funderBans &&
      ofApplication !== null &&
      ofCall !== "NOT_STATED" &&
      isStricter(ofCall, ofApplication),
  };
}

/** Drafting and review need the rule that holds to allow AI or ask for it to be disclosed. */
export function aiMayWrite(ruling: RulingAiRule): boolean {
  return ruling.rule === "ALLOWED" || ruling.rule === "DISCLOSE";
}

/** The funder's rule as a person sets it, with the words it rests on. */
export type CallRuleInput = {
  rule: AiRuleKind;
  source?: { fileId: string; page?: number; words: string };
};

/**
 * The input of `correctDetails({ aiRule })` from the form. Null when the
 * form holds the rule the call has, because sending it anyway would mark
 * the rule a person's. Refused when the page is no page, or when words are
 * given but the call has no file to keep them with: they would be dropped.
 */
export function callRuleInput(
  call: Pick<CallState, "aiRule" | "files">,
  form: { rule: AiRuleKind; fileId: string; page: string; words: string },
):
  | { ok: true; value: CallRuleInput | null }
  | { ok: false; problem: "PAGE" | "NO_FILE" } {
  const words = form.words.trim();
  const pageText = form.page.trim();
  if (pageText !== "" && (!/^\d+$/.test(pageText) || Number(pageText) < 1)) {
    return { ok: false, problem: "PAGE" };
  }
  const hasFile = call.files.some((file) => file.id === form.fileId);
  if (words !== "" && !hasFile) return { ok: false, problem: "NO_FILE" };
  const source =
    words === ""
      ? null
      : {
          fileId: form.fileId,
          words,
          ...(pageText === "" ? {} : { page: Number(pageText) }),
        };
  const held = call.aiRule;
  const sameRule = (held?.rule ?? "NOT_STATED") === form.rule;
  const sameSource =
    (held?.source ?? null) === null
      ? source === null
      : source !== null &&
        held?.source?.fileId === source.fileId &&
        held.source.words === source.words &&
        (held.source.page ?? null) === (source.page ?? null);
  if (sameRule && sameSource) return { ok: true, value: null };
  return {
    ok: true,
    value: { rule: form.rule, ...(source ? { source } : {}) },
  };
}
