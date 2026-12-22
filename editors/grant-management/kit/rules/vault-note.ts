/**
 * Which records of a knowledge vault's graph are notes AI may be offered.
 *
 * The graph indexes more than notes: maps of content, scopes of work, work
 * breakdowns, research claims, tensions and observations. A knowledge note is
 * part of the vault once it is approved (`CANONICAL`) or submitted for review
 * (`IN_REVIEW`), since a note can wait in review for a long time (ADR 0027).
 * Drafts and archived notes are not. The jobs ask this rule, since they cite
 * notes; the chat reads whatever the vault shows the person asking. There is
 * no topic rule on top (ADR 0050): only what a person kept from models is left
 * out.
 */

/** The document type of a knowledge vault note. */
export const VAULT_NOTE_TYPE = "bai/knowledge-note";

/** The lifecycle statuses of a note that is part of the vault. */
export const VAULT_NOTE_STATUSES: ReadonlySet<string> = new Set([
  "CANONICAL",
  "IN_REVIEW",
]);

export type VaultGraphNode = {
  documentType?: string | null;
  status?: string | null;
};

/** The document type and the graph status of a scope of work. */
export const VAULT_PLAN_TYPE = "powerhouse/scopeofwork";
export const VAULT_PLAN_STATUS = "SCOPE";

/**
 * Whether a graph record is a scope of work: what a team plans and what it
 * has delivered. Only a job that asks for plans gets one, and it is told to
 * read it as a plan (ADR 0053).
 */
export function isVaultPlan(node: VaultGraphNode): boolean {
  return (
    (node.documentType ?? "").trim() === VAULT_PLAN_TYPE &&
    (node.status ?? "").trim().toUpperCase() === VAULT_PLAN_STATUS
  );
}

/** Whether a graph record is a knowledge-vault note that is approved or in review. */
export function isVaultNote(node: VaultGraphNode): boolean {
  return (
    (node.documentType ?? "").trim() === VAULT_NOTE_TYPE &&
    VAULT_NOTE_STATUSES.has((node.status ?? "").trim().toUpperCase())
  );
}
