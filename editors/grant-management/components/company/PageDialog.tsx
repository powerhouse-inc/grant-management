import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import { quoteIsOnPage } from "../../kit/rules/quote-is-on-page.js";
import { fill } from "../../lib/call/text.js";
import { GRANTS_PAGE_QUERY } from "../../lib/grants-types.js";
import type { GrantsPageData } from "../../lib/grants-types.js";
import { useGrantsQuery } from "../../lib/use-grants.js";
import { Button, Callout, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

const text = strings.company;

type PageDialogProps = {
  /** The evidence document whose file the page belongs to. */
  documentId: string;
  title: string;
  /** The page a source names, counted from 1. */
  page: number;
  /** The exact words the source quotes, when it quotes any. */
  quote: string | null;
  onClose: () => void;
};

/**
 * One page of an evidence file, as the server split it, beside the words a
 * fact quotes from it. A person checks the two before confirming the fact.
 */
export function PageDialog({
  documentId,
  title,
  page,
  quote,
  onClose,
}: PageDialogProps) {
  const [shown, setShown] = useState(page);
  const answer = useGrantsQuery<GrantsPageData>(GRANTS_PAGE_QUERY, {
    documentId,
    page: shown,
  });
  const found = answer.data?.grantsPage ?? null;
  const onQuotedPage = shown === page && quote !== null;
  const quoteFound =
    found && onQuotedPage ? quoteIsOnPage(quote, 1, [found.text]) : null;

  return (
    <Dialog
      title={fill(text.pageDialogTitle, { title, page: shown })}
      close={onClose}
      closeOnOutsideClick
    >
      <div className="gm-stack">
        {quote !== null && (
          <figure className="gm-citation">
            <figcaption className="gm-citation-head">
              <strong>{text.quotedWords}</strong>
            </figcaption>
            <blockquote>“{quote}”</blockquote>
          </figure>
        )}

        {answer.problem && (
          <Callout
            tone="red"
            role="alert"
            icon={<ShieldAlert size={18} aria-hidden />}
            action={
              <Button onClick={answer.reload}>{strings.common.tryAgain}</Button>
            }
          >
            {answer.problem.message}
          </Callout>
        )}

        {!answer.problem && answer.loading && !found && (
          <p className="gm-note" role="status">
            {text.pageLoading}
          </p>
        )}

        {!answer.problem && !answer.loading && !found && (
          <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
            {text.pageMissing}
          </Callout>
        )}

        {found && quoteFound !== null && (
          <Callout
            tone={quoteFound ? "green" : "amber"}
            role="status"
            icon={
              quoteFound ? (
                <CircleCheck size={18} aria-hidden />
              ) : (
                <TriangleAlert size={18} aria-hidden />
              )
            }
          >
            {quoteFound ? text.quoteOnPage : text.quoteNotOnPage}
          </Callout>
        )}

        {found && (
          <>
            <div className="gm-between">
              <span className="gm-note">
                {fill(text.pageCount, { page: found.page, pages: found.pages })}
              </span>
              <div className="gm-row">
                <Button
                  iconOnly
                  aria-label={text.previousPage}
                  disabled={shown <= 1}
                  onClick={() => setShown(shown - 1)}
                >
                  <ChevronLeft size={16} aria-hidden />
                </Button>
                <Button
                  iconOnly
                  aria-label={text.nextPage}
                  disabled={shown >= found.pages}
                  onClick={() => setShown(shown + 1)}
                >
                  <ChevronRight size={16} aria-hidden />
                </Button>
              </div>
            </div>
            <div
              className="gm-page-text"
              role="region"
              aria-label={text.pageTextLabel}
              tabIndex={0}
            >
              {found.text}
            </div>
          </>
        )}

        <div className="gm-actions">
          <Button onClick={onClose}>{strings.common.close}</Button>
        </div>
      </div>
    </Dialog>
  );
}
