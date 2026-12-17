/**
 * The pages port: the text the `grants-files` processor keeps for each page
 * of a file, read through the `grantsPage` query of the grants subgraph.
 */
import type { ReactorReadClient } from "@powerhousedao/pieces-framework";
import { z } from "zod";
import type { PagesPort } from "../ports.js";

const QUERY = `query GrantsPageForJob($documentId: String!, $fileId: String, $page: Int!) {
  grantsPage(documentId: $documentId, fileId: $fileId, page: $page, forModel: true) { text }
}`;

const Answer = z.object({
  grantsPage: z.object({ text: z.string() }).nullable(),
});

export function pagesPort(
  reactor: Pick<ReactorReadClient, "query">,
): PagesPort {
  return {
    async read(documentId, fileId, count) {
      const pages: string[] = [];
      for (let page = 1; page <= count; page++) {
        // `forModel` has the subgraph check the file's labels once more, on its side.
        const result = await reactor.query({
          subgraph: "grants",
          query: QUERY,
          variables: { documentId, fileId, page },
        });
        const refused = result.errors?.at(0);
        if (refused !== undefined) {
          throw new Error(
            `Page ${page} of ${documentId} can't be read: ${refused.message}`,
          );
        }
        // A page without text is kept as an empty page, so page numbers stay right.
        pages.push(Answer.parse(result.data).grantsPage?.text ?? "");
      }
      return pages;
    },
  };
}
