/**
 * Which records of a knowledge vault's graph are notes AI may be offered.
 *
 * The graph indexes more than notes: maps of content, scopes of work, work
 * breakdowns, research claims, tensions and observations. A knowledge note is
 * part of the vault once it is approved (`CANONICAL`) or submitted for review
 * (`IN_REVIEW`), since a note can wait in review for a long time (ADR 0027).
 * Drafts and archived notes are not. Settings, the jobs and the chat all ask
 * this one rule, so a count and a job can never disagree about what a note is.
 * The topic rule (ADR 0006) still applies on top.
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

/** Whether a graph record is a knowledge-vault note that is approved or in review. */
export function isVaultNote(node: VaultGraphNode): boolean {
  return (
    (node.documentType ?? "").trim() === VAULT_NOTE_TYPE &&
    VAULT_NOTE_STATUSES.has((node.status ?? "").trim().toUpperCase())
  );
}
