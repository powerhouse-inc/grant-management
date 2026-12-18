/**
 * What the vault made of a source Grant Management gave it: the notes its
 * pipeline extracted, found by their DERIVED_FROM link to the source. Read
 * with the person's own access; a note they can't read, and an archived
 * note, are left out. Two questions: which notes link to the source, then
 * what each of them says.
 */

/** One note the vault made from a source. */
export type VaultSourceNote = {
  documentId: string;
  title: string;
  description: string | null;
};

/** Most notes shown for one source; the vault holds the rest. */
export const MOST_NOTES = 30;

/** The links into a source. */
export const SOURCE_LINKS_QUERY = `query GrantsVaultSourceLinks($driveId: ID!, $sourceId: String!) {
  links: knowledgeGraphBacklinks(driveId: $driveId, documentId: $sourceId) { sourceDocumentId linkType }
}`;

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/** The notes that say they were derived from the source, each once: the first `MOST_NOTES`, and how many there are. */
export function derivedNoteIds(answer: unknown): {
  ids: string[];
  total: number;
} {
  const found = new Set<string>();
  const links =
    typeof answer === "object" && answer !== null
      ? (answer as { links?: unknown }).links
      : undefined;
  if (Array.isArray(links)) {
    for (const link of links as {
      sourceDocumentId?: unknown;
      linkType?: unknown;
    }[]) {
      const id = text(link?.sourceDocumentId);
      if (link?.linkType === "DERIVED_FROM" && id !== null) found.add(id);
    }
  }
  return { ids: [...found].slice(0, MOST_NOTES), total: found.size };
}

/** One query for what the notes `ids` say. */
export function noteNodesQuery(ids: readonly string[]): string {
  const parts = ids.map(
    (_, index) =>
      `n${index}: knowledgeGraphNodeByDocumentId(driveId: $driveId, documentId: $id${index}) { title description status }`,
  );
  const variables = ids.map((_, index) => `$id${index}: String!`).join(", ");
  return `query GrantsVaultSourceNotes($driveId: ID!, ${variables}) {\n  ${parts.join("\n  ")}\n}`;
}

/** The variables of `noteNodesQuery`. */
export function noteNodesVariables(
  driveId: string,
  ids: readonly string[],
): Record<string, string> {
  return Object.fromEntries<string>([
    ["driveId", driveId],
    ...ids.map((id, index): [string, string] => [`id${index}`, id]),
  ]);
}

/** The notes in the order the vault linked them, without archived notes and notes it didn't answer for. */
export function sourceNotes(
  ids: readonly string[],
  answer: unknown,
): VaultSourceNote[] {
  if (typeof answer !== "object" || answer === null) return [];
  const data = answer as Record<string, unknown>;
  return ids.flatMap((documentId, index) => {
    const node = data[`n${index}`] as
      | { title?: unknown; description?: unknown; status?: unknown }
      | null
      | undefined;
    const title = text(node?.title);
    if (title === null || node?.status === "ARCHIVED") return [];
    return [{ documentId, title, description: text(node?.description) }];
  });
}
