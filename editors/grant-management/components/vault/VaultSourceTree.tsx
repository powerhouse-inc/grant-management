/**
 * A source we gave the vault, and the notes the vault made from it. The
 * notes hang from one rule under the source, as the vault links them
 * (DERIVED_FROM). Each opens in the vault app in this window.
 */
import { RefreshCw } from "lucide-react";
import { useId } from "react";
import { fill } from "../../lib/application/text.js";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import {
  useVaultSourceNotes,
  type SourceNotes,
} from "./useVaultSourceNotes.js";
import { VaultLink } from "./VaultLink.js";

const t = strings.vault;

/** What the line under the source says. */
export function notesLine(notes: SourceNotes): string | null {
  switch (notes.kind) {
    case "NO_VAULT":
      return null;
    case "READING":
      return t.reading;
    case "UNREADABLE":
      return t.unreadable;
    case "READ":
      if (notes.total === 0) return t.noNotesYet;
      if (notes.total > notes.notes.length)
        return fill(t.notesSome, {
          count: notes.total,
          shown: notes.notes.length,
        });
      return notes.total === 1
        ? t.notesOne
        : fill(t.notesMany, { count: notes.total });
  }
}

export function VaultSourceTree({
  sourceId,
  title,
}: {
  sourceId: string;
  /** The source's title, as it was sent. */
  title: string;
}) {
  const headingId = useId();
  const { notes, checking, checkAgain } = useVaultSourceNotes(sourceId);
  const line = notesLine(notes);
  const shown = notes.kind === "READ" ? notes.notes : [];
  return (
    <section className="gm-vault-tree" aria-labelledby={headingId}>
      <div className="gm-between gm-wrap-row">
        <h3 id={headingId}>{t.heading}</h3>
        {notes.kind !== "NO_VAULT" && (
          <Button
            kind="quiet"
            onClick={checkAgain}
            disabled={checking}
            aria-busy={checking}
          >
            <RefreshCw size={15} aria-hidden />
            {t.checkAgain}
          </Button>
        )}
      </div>
      {notes.kind !== "NO_VAULT" && <p className="gm-note">{t.opensHere}</p>}
      <p className="gm-vault-source">
        <span className="gm-vault-kind">{t.sourceKind}</span>
        <VaultLink documentId={sourceId}>{title}</VaultLink>
      </p>
      {line !== null && (
        <div className="gm-vault-branch">
          <p className="gm-note" role="status">
            {line}
          </p>
          {shown.length > 0 && (
            <ul className="gm-vault-notes">
              {shown.map((note) => (
                <li key={note.documentId}>
                  <VaultLink documentId={note.documentId}>
                    {note.title}
                  </VaultLink>
                  {note.description !== null && (
                    <p className="gm-note gm-vault-desc">{note.description}</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
