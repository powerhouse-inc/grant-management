/**
 * The one question this app asks the knowledge vault from the browser, and
 * what its answer or its refusal means. The vault is read and never changed,
 * and this query asks for no note's text: ids, titles, statuses, types and
 * topics.
 */
import type { ServerProblem } from "../server.js";
import type { VaultNode } from "./topics.js";
import { notesOf } from "./topics.js";

/** Variables: `{ driveId }`. */
export const VAULT_TOPICS_QUERY = `query GrantsVaultTopics($driveId: ID!) {
  knowledgeGraphNodes(driveId: $driveId) { documentId title status documentType noteType topics }
}`;

export type VaultTopicsData = {
  knowledgeGraphNodes?: VaultNode[] | null;
};

export type VaultTrouble =
  /** The settings name no vault drive. */
  | "NO_DRIVE_ID"
  | "NOT_SIGNED_IN"
  /** The person is known, and may not read the vault. */
  | "MAY_NOT_READ"
  /** This server has no knowledge vault: the queries don't exist. */
  | "NO_VAULT_HERE"
  /** The server has a vault, but no drive with this id. */
  | "DRIVE_NOT_FOUND"
  | "OFFLINE"
  | "OTHER";

const NO_SUCH_QUERY =
  /cannot query field|unknown (field|argument|type)|knowledgeGraph(Topics|Nodes)|no knowledge vault|no vault at its graph/i;
const NO_SUCH_DRIVE = /not found|no (such )?(drive|document)|does not exist/i;

/** Why the vault gave no answer, as one of the cases the screen has words for. */
export function vaultTrouble(problem: ServerProblem): VaultTrouble {
  switch (problem.kind) {
    case "NOT_SIGNED_IN":
      return "NOT_SIGNED_IN";
    case "FORBIDDEN":
      return "MAY_NOT_READ";
    case "OFFLINE":
      return "OFFLINE";
    default:
      if (NO_SUCH_QUERY.test(problem.message)) return "NO_VAULT_HERE";
      if (NO_SUCH_DRIVE.test(problem.message)) return "DRIVE_NOT_FOUND";
      return "OTHER";
  }
}

/**
 * The nodes of an answer. Null when the answer holds no list of nodes, which
 * is not the same as a vault with no notes.
 */
export function vaultNodes(
  data: VaultTopicsData | undefined,
): VaultNode[] | null {
  const nodes = data?.knowledgeGraphNodes;
  return Array.isArray(nodes) ? nodes : null;
}

/** Every topic name the vault's notes carry, once, for the list's suggestions. */
export function vaultTopicNames(data: VaultTopicsData | undefined): string[] {
  const names = new Map<string, string>();
  const add = (name: string | null | undefined) => {
    const trimmed = (name ?? "").trim();
    if (trimmed !== "" && !names.has(trimmed.toLowerCase())) {
      names.set(trimmed.toLowerCase(), trimmed);
    }
  };
  for (const node of notesOf(data?.knowledgeGraphNodes ?? [])) {
    for (const topic of node.topics ?? []) add(topic);
  }
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}
