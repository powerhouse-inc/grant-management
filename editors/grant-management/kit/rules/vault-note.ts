/**
 * Which records of a knowledge vault's graph are notes AI may be offered.
 *
 * The graph indexes more than notes: maps of content, scopes of work, work
 * breakdowns, research claims, tensions and observations. A knowledge note is
 * part of the vault only once a person approved it (`CANONICAL`); drafts,
 * notes in review and archived notes are not. Settings and the jobs both ask
 * this one rule, so a count and a job can never disagree about what a note is.
 */

/** The document type of a knowledge vault note. */
export const VAULT_NOTE_TYPE = "bai/knowledge-note";

/** The lifecycle status of a note that is part of the vault. */
export const VAULT_NOTE_STATUS = "CANONICAL";

export type VaultGraphNode = {
  documentType?: string | null;
  status?: string | null;
};

/** Whether a graph record is a canonical knowledge-vault note. */
export function isVaultNote(node: VaultGraphNode): boolean {
  return (
    (node.documentType ?? "").trim() === VAULT_NOTE_TYPE &&
    (node.status ?? "").trim().toUpperCase() === VAULT_NOTE_STATUS
  );
}
