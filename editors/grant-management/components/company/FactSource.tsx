import { FileSearch } from "lucide-react";
import { vaultNoteLabel } from "../../lib/vault-notes.js";
import { useVaultNotes } from "../data/useVaultNotes.js";
import type { FactSourceView } from "../../lib/companies.js";
import { formatDayHere } from "../../lib/dates.js";
import { strings } from "../../ui/strings.js";
import { sourceKinds } from "../../ui/vocabulary.js";

const text = strings.company;

type FactSourceProps = {
  view: FactSourceView;
  /** Opens the page the source names. Given only when the page can be shown. */
  onSeePage?: () => void;
};

/**
 * Where a fact came from: the document, the page and the exact words, with
 * a way to see the page when it is one of the company's evidence files. One
 * line for the source, one short line for the words.
 */
export function FactSource({ view, onSeePage }: FactSourceProps) {
  const vaultNotes = useVaultNotes(
    view.kind === "VAULT" ? [view.documentId] : [],
  );
  const note =
    view.kind === "VAULT" && view.documentId
      ? vaultNotes.get(view.documentId)
      : undefined;
  const parts: string[] = [sourceKinds[view.kind]];
  if (view.documentTitle) parts.push(view.documentTitle);
  else if (note) parts.push(vaultNoteLabel(note, strings.common.vaultFrom));
  // A file deleted since is said to be gone. A vault note or a call is named by its kind and words.
  else if (view.documentId && view.kind === "EVIDENCE") {
    parts.push(text.sourceDocumentGone);
  }
  if (view.page !== null) {
    parts.push(`${strings.common.pageLabel} ${view.page}`);
  }
  if (view.url) parts.push(view.url);
  const seen = formatDayHere(view.seenAt);
  if (seen) parts.push(`${strings.common.seenOn} ${seen}`);

  return (
    <div className="gm-co-source">
      <p className="gm-note">
        {text.sourceLabel}: {parts.join(" · ")}
        {onSeePage ? (
          <>
            {" "}
            <button type="button" className="gm-co-link" onClick={onSeePage}>
              <FileSearch size={14} aria-hidden />
              {text.seePage}
            </button>
          </>
        ) : null}
      </p>
      {view.quote ? (
        <blockquote className="gm-co-quote">“{view.quote}”</blockquote>
      ) : null}
    </div>
  );
}
