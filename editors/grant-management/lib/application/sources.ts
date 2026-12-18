/**
 * Where a statement comes from, as the screen shows it: the kind of source,
 * the name of the file it is in, the page, the exact words, a link and the
 * day it was seen. The names come from the drive and the call; the words
 * for the kinds come from the strings file.
 */
import type { SourceRef } from "./types.js";

export type Citation = {
  kind: SourceRef["kind"];
  /** The evidence file's title or the call file's name. Null when the source has none, or it is gone. */
  name: string | null;
  page: number | null;
  quote: string | null;
  /** A web address, only when it is one: it comes from a page a job read. */
  url: string | null;
  seenAt: string;
};

export type CitationLookup = {
  evidenceName(documentId: string): string | null;
  callFileName(fileId: string): string | null;
  /** A cited vault note's title, with the source it came from, when it can be read. */
  vaultNoteName?(documentId: string): string | null;
};

const isWebLink = (url: string) => /^https?:\/\//i.test(url);

export function citationOf(
  source: Pick<SourceRef, "kind" | "seenAt"> & Partial<SourceRef>,
  lookup: CitationLookup,
): Citation {
  const name =
    source.kind === "EVIDENCE" && source.documentId
      ? lookup.evidenceName(source.documentId)
      : source.kind === "CALL" && source.fileId
        ? lookup.callFileName(source.fileId)
        : source.kind === "VAULT" && source.documentId
          ? (lookup.vaultNoteName?.(source.documentId) ?? null)
          : null;
  const url = source.url?.trim() ?? "";
  return {
    kind: source.kind,
    name,
    page: source.page ?? null,
    quote: source.quote?.trim() || null,
    url: isWebLink(url) ? url : null,
    seenAt: source.seenAt,
  };
}
