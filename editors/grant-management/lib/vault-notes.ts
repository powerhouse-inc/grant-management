/**
 * Names for the vault notes a statement, judgement or fact cites, so a
 * citation says which note it came from and the source the note was taken
 * from, not only "Knowledge vault". Read with the person's own access; a note
 * they can't read keeps the plain label.
 */

/** What a citation shows of one vault note. */
export type VaultNoteName = {
  title: string;
  /** The title of the vault source the note was derived from, when there is one. */
  from: string | null;
  /** That source's id, so it can be opened. */
  fromId: string | null;
};

/** One query for the notes `ids`, each with its title and its DERIVED_FROM link. */
export function vaultNotesQuery(ids: readonly string[]): string {
  const parts = ids.map(
    (_, index) =>
      `n${index}: knowledgeGraphNodeByDocumentId(driveId: $driveId, documentId: $id${index}) { title }
  l${index}: knowledgeGraphForwardLinks(driveId: $driveId, documentId: $id${index}) { linkType targetDocumentId targetTitle }`,
  );
  const variables = ids.map((_, index) => `$id${index}: String!`).join(", ");
  return `query GrantsVaultNotes($driveId: ID!, ${variables}) {\n  ${parts.join("\n  ")}\n}`;
}

/** The variables of `vaultNotesQuery`. */
export function vaultNotesVariables(
  driveId: string,
  ids: readonly string[],
): Record<string, string> {
  return Object.fromEntries<string>([
    ["driveId", driveId],
    ...ids.map((id, index): [string, string] => [`id${index}`, id]),
  ]);
}

const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

/** The names the answer gives, by note id. A note the vault doesn't know is left out. */
export function vaultNoteNames(
  ids: readonly string[],
  answer: unknown,
): Map<string, VaultNoteName> {
  const names = new Map<string, VaultNoteName>();
  if (typeof answer !== "object" || answer === null) return names;
  const data = answer as Record<string, unknown>;
  ids.forEach((id, index) => {
    const node = data[`n${index}`] as { title?: unknown } | null | undefined;
    const title = text(node?.title);
    if (title === null) return;
    const links = Array.isArray(data[`l${index}`])
      ? (data[`l${index}`] as {
          linkType?: unknown;
          targetDocumentId?: unknown;
          targetTitle?: unknown;
        }[])
      : [];
    // A vault indexes notes, not sources, so the link to a source usually
    // has no title: `withSourceTitles` names it from the source list.
    const source =
      links.find(
        (link) =>
          link.linkType === "DERIVED_FROM" && text(link.targetTitle) !== null,
      ) ?? links.find((link) => link.linkType === "DERIVED_FROM");
    names.set(id, {
      title,
      from: text(source?.targetTitle),
      fromId: text(source?.targetDocumentId),
    });
  });
  return names;
}

/** One query for every source's title in the vault, by id. */
export const SOURCE_TITLES_QUERY = `query GrantsVaultSources($driveId: ID!) {
  knowledgeGraphSources(driveId: $driveId) { documentId title }
}`;

/** The source titles the answer gives, by source id. */
export function sourceTitles(answer: unknown): Map<string, string> {
  const titles = new Map<string, string>();
  const rows =
    typeof answer === "object" && answer !== null
      ? (answer as { knowledgeGraphSources?: unknown }).knowledgeGraphSources
      : undefined;
  if (!Array.isArray(rows)) return titles;
  for (const row of rows as unknown[]) {
    if (typeof row !== "object" || row === null) continue;
    const found = row as { documentId?: unknown; title?: unknown };
    const id = text(found.documentId);
    const title = text(found.title);
    if (id !== null && title !== null) titles.set(id, title);
  }
  return titles;
}

/** The ids of the sources the names point at but don't name. */
export function unnamedSources(
  names: ReadonlyMap<string, VaultNoteName>,
): string[] {
  return [
    ...new Set(
      [...names.values()].flatMap((name) =>
        name.from === null && name.fromId !== null ? [name.fromId] : [],
      ),
    ),
  ];
}

/** The names, with each unnamed source named from `titles` where it can be. */
export function withSourceTitles(
  names: ReadonlyMap<string, VaultNoteName>,
  titles: ReadonlyMap<string, string>,
): Map<string, VaultNoteName> {
  return new Map(
    [...names].map(([id, name]) => [
      id,
      name.from === null && name.fromId !== null
        ? { ...name, from: titles.get(name.fromId) ?? null }
        : name,
    ]),
  );
}

/** A vault citation in one line: the note, and where it came from. */
export function vaultNoteLabel(name: VaultNoteName, fromWord: string): string {
  return name.from === null
    ? name.title
    : `${name.title} (${fromWord} ${name.from})`;
}
