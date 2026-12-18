import {
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import type { PageRef } from "../../lib/call/judgements.js";
import { isOnPage, markQuote } from "../../lib/call/page.js";
import { fill } from "../../lib/call/text.js";
import { GRANTS_PAGE_QUERY } from "../../lib/grants-types.js";
import type { GrantsPageData } from "../../lib/grants-types.js";
import { useGrantsQuery } from "../../lib/use-grants.js";
import { Button, Callout, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

const text = strings.call;

/**
 * One page of a file, as the server split it, with the quoted words marked.
 * It says whether the words are on the page, so a person can check a
 * reading against the funder's own text.
 */
export function PageDialog({
  page,
  words,
  onClose,
}: {
  page: PageRef;
  /** The quoted words to look for. Empty when a page is opened without a quote. */
  words: string;
  onClose: () => void;
}) {
  const [number, setNumber] = useState(page.page);
  const query = useGrantsQuery<GrantsPageData>(GRANTS_PAGE_QUERY, {
    documentId: page.documentId,
    ...(page.fileId === null ? {} : { fileId: page.fileId }),
    page: number,
  });
  const found = query.data?.grantsPage ?? null;
  const pages = found?.pages ?? null;
  const onQuotedPage = number === page.page && words.trim() !== "";
  const marked = found && onQuotedPage ? markQuote(found.text, words) : null;

  return (
    <Dialog
      title={fill(text.pageTitle, { page: number })}
      close={onClose}
      closeOnOutsideClick
    >
      <div className="gm-stack">
        {query.problem && (
          <Callout tone="red" role="alert">
            {query.problem.message}
          </Callout>
        )}
        {!query.problem && query.loading && !found && (
          <p className="gm-note" role="status">
            {text.pageLoading}
          </p>
        )}
        {!query.problem && !query.loading && !found && (
          <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
            {text.pageMissing}
          </Callout>
        )}
        {found && onQuotedPage && (
          <Callout
            tone={isOnPage(found.text, words) ? "green" : "amber"}
            icon={
              isOnPage(found.text, words) ? (
                <CircleCheck size={18} aria-hidden />
              ) : (
                <TriangleAlert size={18} aria-hidden />
              )
            }
          >
            {isOnPage(found.text, words)
              ? text.pageQuoteFound
              : text.pageQuoteNotFound}
          </Callout>
        )}
        {found && (
          <pre className="gm-call-page" tabIndex={0}>
            {marked ? (
              <>
                {marked.before}
                <mark>{marked.marked}</mark>
                {marked.after}
              </>
            ) : (
              found.text
            )}
          </pre>
        )}
        <div className="gm-actions">
          <Button
            disabled={number <= 1}
            onClick={() => setNumber((n) => Math.max(1, n - 1))}
          >
            <ChevronLeft size={16} aria-hidden />
            {text.pagePrevious}
          </Button>
          <span className="gm-note">
            {pages === null
              ? fill(text.pageOf, { page: number })
              : fill(text.pageOfPages, { page: number, pages })}
          </span>
          <Button
            disabled={pages === null || number >= pages}
            onClick={() => setNumber((n) => n + 1)}
          >
            {text.pageNext}
            <ChevronRight size={16} aria-hidden />
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
