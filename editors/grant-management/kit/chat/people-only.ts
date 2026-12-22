/**
 * The people-only and decider-only actions from the Grant Application and
 * Grant Settings models, in the team's words. In the chat the agent takes one
 * only when the person asks and names it first, and it always waits for the
 * person's click on the approval card, whatever auto-approve says
 * (chat-actions.ts). Operation permissions and the reducer's signature checks
 * still apply, since the agent signs with the person's key.
 */

/** The people-only and decider-only actions most often needed. */
export const PEOPLE_ONLY_ACTIONS = [
  "DECIDE",
  "CONFIRM_READING",
  "CONFIRM_BRIEF",
  "CONFIRM_ROW",
  "MARK_SUBMITTED",
  "UNDO_SUBMISSION",
  "RECORD_RESULT",
  "UNDO_RESULT",
  "APPROVE_WRITE_BACK",
  "CONFIRM_PROFILE",
  "SET_AI_RULE",
  "SET_PEOPLE",
  "SET_APPLICANT",
  "SET_DECIDE_BY",
  "SET_VAULT_DRIVE",
  "APPROVE_TOPIC",
  "WITHDRAW_TOPIC",
  "KEEP_FROM_MODELS",
  "ALLOW_TO_MODELS",
  "SET_MONTHLY_LIMIT",
  "SET_SUGGESTING",
  "SET_PERSON",
  "REMOVE_PERSON",
  "CONFIRM_ERASURE",
  "CLOSE_FINDING",
] as const;

export type PeopleOnlyAction = (typeof PEOPLE_ONLY_ACTIONS)[number];

/** Each action in the team's words. */
export const PEOPLE_ONLY_STEPS: Record<PeopleOnlyAction, string> = {
  DECIDE: "deciding go or no-go",
  CONFIRM_READING: "confirming our reading of the call",
  CONFIRM_BRIEF: "confirming the brief",
  CONFIRM_ROW: "confirming an item",
  MARK_SUBMITTED: "recording a submission",
  UNDO_SUBMISSION: "taking back a submission recorded by mistake",
  RECORD_RESULT: "recording the funder's result",
  UNDO_RESULT: "taking back a recorded result",
  APPROVE_WRITE_BACK: "approving what goes back to the knowledge vault",
  CONFIRM_PROFILE: "confirming what a company builds and plans",
  SET_AI_RULE: "setting the AI rule to allowed or must be disclosed",
  SET_PEOPLE: "changing who may act on an application",
  SET_APPLICANT: "choosing the company that applies",
  SET_DECIDE_BY: "choosing the decide-by date",
  SET_VAULT_DRIVE: "choosing the knowledge vault",
  APPROVE_TOPIC: "approving a knowledge-vault topic",
  WITHDRAW_TOPIC: "withdrawing a knowledge-vault topic",
  KEEP_FROM_MODELS: "keeping something from AI models",
  ALLOW_TO_MODELS: "allowing something to AI models again",
  SET_MONTHLY_LIMIT: "setting the monthly AI spending limit",
  SET_SUGGESTING: "turning call suggestions on or off",
  SET_PERSON: "adding or changing a person",
  REMOVE_PERSON: "removing a person",
  CONFIRM_ERASURE: "confirming a personal file was erased",
  CLOSE_FINDING: "dismissing or fixing a finding",
};
