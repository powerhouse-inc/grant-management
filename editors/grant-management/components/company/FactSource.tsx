import { FileSearch } from "lucide-react";
import type { FactSourceView } from "../../lib/companies.js";
import { formatDayHere } from "../../lib/dates.js";
import { Button } from "../../ui/components.js";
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
 * a way to see the page when it is one of the company's evidence files.
 */
export function FactSource({ view, onSeePage }: FactSourceProps) {
  const parts: string[] = [sourceKinds[view.kind]];
  if (view.documentTitle) parts.push(view.documentTitle);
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
    <div className="gm-stack-sm gm-fact-source">
      <p className="gm-note">
        {text.sourceLabel}: {parts.join(" · ")}
      </p>
      {view.quote && (
        <figure className="gm-citation">
          <blockquote>“{view.quote}”</blockquote>
        </figure>
      )}
      {onSeePage && (
        <div className="gm-row">
          <Button onClick={onSeePage}>
            <FileSearch size={15} aria-hidden />
            {text.seePage}
          </Button>
        </div>
      )}
    </div>
  );
}
