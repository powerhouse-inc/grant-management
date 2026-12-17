/**
 * The vault port: reads notes of the knowledge vault over GraphQL. It holds
 * two fixed queries and no mutation, so it has no way to change the vault.
 * Without a vault address in the connection, it finds nothing.
 */
import { z } from "zod";
import type { VaultNote, VaultPort } from "../ports.js";
import type { Fetch } from "./http.js";

/** Notes asked about in one request at most. */
const BATCH = 25;
const FIELDS = "documentId title content topics";

const Node = z.object({
  documentId: z.string(),
  title: z.string().nullish(),
  content: z.string().nullish(),
  topics: z.array(z.string()).nullish(),
});
const Answer = z.object({
  data: z.record(z.string(), z.unknown()).nullish(),
  errors: z.array(z.object({ message: z.string() })).nullish(),
});

const toNote = (node: z.infer<typeof Node>): VaultNote => ({
  id: node.documentId,
  title: node.title ?? "",
  topics: node.topics ?? [],
  text: node.content ?? "",
});

export type VaultAccess = { url?: string | null; key?: string | null };

export function vaultPort(access: VaultAccess, fetch: Fetch): VaultPort {
  const url = access.url?.trim() ?? "";
  const key = access.key?.trim() ?? "";

  async function ask(
    query: string,
    variables: Record<string, string | number>,
  ): Promise<Record<string, unknown>> {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key === "" ? {} : { Authorization: `Bearer ${key}` }),
      },
      body: JSON.stringify({ query, variables }),
    });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`The knowledge vault answered ${response.status}.`);
    }
    const answer = Answer.parse(JSON.parse(await response.text()));
    const refused = answer.errors?.at(0);
    if (refused !== undefined || answer.data == null) {
      throw new Error(
        `The knowledge vault refused the query: ${refused?.message ?? "no data"}`,
      );
    }
    return answer.data;
  }

  return {
    async search(driveId, words, limit) {
      if (url === "" || words.trim() === "") return [];
      const data = await ask(
        `query GrantsVaultSearch($driveId: ID!, $query: String!, $limit: Int) {
  knowledgeGraphFullSearch(driveId: $driveId, query: $query, limit: $limit) { ${FIELDS} }
}`,
        { driveId, query: words, limit },
      );
      return z.array(Node).parse(data.knowledgeGraphFullSearch).map(toNote);
    },
    async notes(driveId, ids) {
      if (url === "") return [];
      const notes: VaultNote[] = [];
      for (let start = 0; start < ids.length; start += BATCH) {
        const batch = ids.slice(start, start + BATCH);
        // One alias per note, so a batch is one request.
        const data = await ask(
          `query GrantsVaultNotes($driveId: ID!, ${batch.map((_, i) => `$n${i}: String!`).join(", ")}) {
${batch.map((_, i) => `  n${i}: knowledgeGraphNodeByDocumentId(driveId: $driveId, documentId: $n${i}) { ${FIELDS} }`).join("\n")}
}`,
          {
            driveId,
            ...Object.fromEntries(batch.map((id, i) => [`n${i}`, id])),
          },
        );
        for (const node of Object.values(data)) {
          if (node != null) notes.push(toNote(Node.parse(node)));
        }
      }
      return notes;
    },
  };
}
