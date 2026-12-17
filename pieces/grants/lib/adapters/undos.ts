/**
 * The undos port: the undos the `grants-index` processor recorded on a
 * company drive's applications, evidence and settings. It reads them
 * through the `grantsNow` query of the grants subgraph, which is the list
 * the Now screen shows, so the reminder and the screen see the same undos.
 */
import type { ReactorReadClient } from "@powerhousedao/pieces-framework";
import { z } from "zod";
import type { Undo, UndosPort } from "../ports.js";

const QUERY = `query GrantsUndosForJob($driveId: String!) {
  grantsNow(driveId: $driveId) {
    items { key kind what documentId documentType at by }
  }
}`;

const Answer = z.object({
  grantsNow: z.object({
    items: z.array(
      z.object({
        key: z.string(),
        kind: z.string(),
        what: z.string().nullish(),
        documentId: z.string().nullish(),
        documentType: z.string().nullish(),
        at: z.string().nullish(),
        by: z.string().nullish(),
      }),
    ),
  }),
});

/** The kind the query gives an operation that was taken back. This file only reads them. */
const TAKEN_BACK = "UNDO";

export function undosPort(
  reactor: Pick<ReactorReadClient, "query">,
): UndosPort {
  return {
    async on(driveId) {
      const result = await reactor.query({
        subgraph: "grants",
        query: QUERY,
        variables: { driveId },
      });
      const refused = result.errors?.at(0);
      if (refused !== undefined) {
        throw new Error(
          `What was taken back in drive ${driveId} can't be read: ${refused.message}`,
        );
      }
      const found: Undo[] = [];
      for (const item of Answer.parse(result.data).grantsNow.items) {
        if (item.kind !== TAKEN_BACK) continue;
        if (item.documentId == null || item.documentType == null) continue;
        if (item.at == null || item.what == null) continue;
        // The key ends with the operation's place: "<kind>:<document>:<index>".
        const index = Number(item.key.slice(item.key.lastIndexOf(":") + 1));
        found.push({
          documentId: item.documentId,
          documentType: item.documentType,
          actionType: item.what,
          index: Number.isInteger(index) ? index : 0,
          at: item.at,
          by: item.by ?? null,
        });
      }
      return found;
    },
  };
}
