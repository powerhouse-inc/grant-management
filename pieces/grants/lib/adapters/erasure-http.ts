/**
 * The erasure port: asks a Switchboard's privacy plugin to erase a document
 * that was deleted, with the `requestErasure` mutation.
 *
 * A step's own reactor client can't do it. It runs queries only, and the
 * server lets only an admin erase. So the request goes over HTTP, with an
 * admin's key from the connection. Without an address and a key, or when
 * the server refuses, this throws and Clean up reports the document so that
 * an admin can ask.
 */
import { z } from "zod";
import type { ErasurePort } from "../ports.js";
import type { Fetch } from "./http.js";

export const ERASURE_TIMEOUT_MS = 30_000;

const MUTATION = `mutation EraseDeletedDocument($ids: [String!]!) {
  requestErasure(ids: $ids) { requestId status }
}`;

const Answer = z.object({
  data: z
    .object({
      requestErasure: z
        .object({
          requestId: z.string().nullish(),
          status: z.string().nullish(),
        })
        .nullish(),
    })
    .nullish(),
  errors: z.array(z.object({ message: z.string() })).nullish(),
});

export function erasurePort(
  server: { url?: string | null; key?: string | null },
  fetch: Fetch,
): ErasurePort {
  const url = server.url?.trim() ?? "";
  const key = server.key?.trim() ?? "";
  return {
    async request(documentId) {
      if (url === "" || key === "") {
        throw new Error(
          "The connection has no erasure address and key, so an admin must ask the server to erase the document.",
        );
      }
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          query: MUTATION,
          variables: { ids: [documentId] },
        }),
        signal: AbortSignal.timeout(ERASURE_TIMEOUT_MS),
      });
      if (response.status < 200 || response.status >= 300) {
        throw new Error(
          `The server answered ${response.status} when asked to erase a document.`,
        );
      }
      const answer = Answer.safeParse(JSON.parse(await response.text()));
      const refused = answer.success ? answer.data.errors?.at(0) : undefined;
      if (refused !== undefined) {
        throw new Error(
          `The server refused to erase a document: ${refused.message}`,
        );
      }
      if (!answer.success || answer.data.data?.requestErasure == null) {
        throw new Error(
          "The server's answer to the erasure request can't be read.",
        );
      }
    },
  };
}
