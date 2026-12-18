/**
 * Reads applications, their calls, evidence pages and vault notes from a
 * Switchboard, for proof 4 with the owner's data. It only reads, with the
 * bearer of a person who may read the drive, through the same adapters the
 * jobs use for pages and the vault.
 */
import { pagesPort } from "../pieces/grants/lib/adapters/pages.js";
import { vaultPort } from "../pieces/grants/lib/adapters/vault-graphql.js";
import type { Doc } from "../pieces/grants/lib/ports.js";
import { client } from "../scripts/lib/seed-workflows.mjs";
import type { Reader } from "./statements.js";

const DOCUMENT = `query ProofDocument($id: String!) {
  document(idOrSlug: $id) { document { id name documentType state } }
}`;

type DocumentAnswer = {
  document: {
    document: {
      id: string;
      name: string;
      documentType: string;
      state: { global?: unknown };
    } | null;
  } | null;
};

const notForTheProof = () =>
  Promise.reject(new Error("The proof reads documents by id only."));

export function switchboardReader(url: string, token: string): Reader {
  const ask = client(url, token);
  return {
    documents: {
      async get(id) {
        let data: DocumentAnswer;
        try {
          data = (await ask(DOCUMENT, { id })) as DocumentAnswer;
        } catch (error) {
          if (/not found/i.test(String(error))) return null;
          throw error;
        }
        const found = data.document?.document;
        if (found == null) return null;
        const doc: Doc = {
          id: found.id,
          type: found.documentType,
          name: found.name,
          state: found.state.global,
        };
        return doc;
      },
      find: notForTheProof,
      drives: notForTheProof,
      driveOf: notForTheProof,
    },
    pages: pagesPort({
      query: async ({ query, variables }) => {
        try {
          return { data: (await ask(query, variables)) as unknown };
        } catch (error) {
          return { data: null, errors: [{ message: String(error) }] };
        }
      },
    } as Parameters<typeof pagesPort>[0]),
    vault: vaultPort({ url, key: token }, (address, init) =>
      fetch(address, init),
    ),
  };
}
