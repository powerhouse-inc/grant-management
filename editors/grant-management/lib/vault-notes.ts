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
    const source = links.find(
      (link) =>
        link.linkType === "DERIVED_FROM" && text(link.targetTitle) !== null,
    );
    names.set(id, {
      title,
      from: text(source?.targetTitle),
      fromId: text(source?.targetDocumentId),
    });
  });
  return names;
}

/** A vault citation in one line: the note, and where it came from. */
export function vaultNoteLabel(name: VaultNoteName, fromWord: string): string {
  return name.from === null
    ? name.title
    : `${name.title} (${fromWord} ${name.from})`;
}
