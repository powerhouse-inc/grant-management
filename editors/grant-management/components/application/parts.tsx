import { useState } from "react";
import type { ReactNode } from "react";
import { Laptop, Quote, ShieldAlert, ShieldOff } from "lucide-react";
import { fileName } from "../../lib/application/call.js";
import type { Off } from "../../lib/application/stages.js";
import { deciderNames } from "../../lib/application/stages.js";
import { fill } from "../../lib/application/text.js";
import type {
  AllowedPerson,
  CallQuote,
  CallView,
} from "../../lib/application/types.js";
import {
  GRANTS_PAGE_QUERY,
  type GrantsPageData,
} from "../../lib/grants-types.js";
import { grantsQuery } from "../../lib/server.js";
import { Button, Callout } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

const t = strings.application;

/** A rejection or a problem, said where the person is looking. */
export function Problem({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <Callout
      tone="red"
      role="alert"
      icon={<ShieldAlert size={18} aria-hidden />}
    >
      {message}
    </Callout>
  );
}

export type OffKey = keyof typeof t.whyStage;

/** Why a control is off, in plain words. Empty when it is on. */
export function offText(
  off: Off,
  control: OffKey,
  people: readonly AllowedPerson[],
): string {
  switch (off) {
    case null:
      return "";
    case "STAGE":
      return t.whyStage[control];
    case "ROW_NOT_IN_REQUEST":
      return t.why.rowNotInRequest;
    case "NOT_PARTNER":
      return t.why.notPartner;
    case "NO_BRIEF":
      return t.why.noBrief;
    case "BRIEF_NOT_CONFIRMED":
      return t.why.briefNotConfirmed;
    case "AI_RULE":
      return t.why.aiRule;
    case "NO_SUBMIT_PACKAGE":
      return t.why.noSubmitPackage;
    case "REQUEST_RECORDED":
      return t.why.requestRecorded;
    case "NOT_FUNDED":
      return t.why.notFunded;
    case "DECIDER_ONLY":
      return fill(t.why.deciderOnly, {
        names: deciderNames(people).join(", ") || t.why.nobody,
      });
    case "SIGN_IN":
      return t.why.signIn;
    case "NOT_LISTED":
      return t.why.notListed;
  }
}

/** A note under a control that is off, so the person sees why before trying. */
export function WhyOff({ text }: { text: string }) {
  if (text === "") return null;
  return <p className="gm-note gm-app-why">{text}</p>;
}

/**
 * Wraps what is meant for a laptop: writing, packaging and submitting. On a
 * phone the controls give way to one line that says so.
 */
export function LaptopOnly({
  children,
  note,
}: {
  children: ReactNode;
  note?: string;
}) {
  return (
    <>
      <div className="gm-app-laptop">{children}</div>
      <p className="gm-note gm-app-phone-note">
        <Laptop size={14} aria-hidden /> {note ?? t.useLaptop}
      </p>
    </>
  );
}

/** The reminder that typing in AI text by hand breaks a ban too. */
export function PasteReminder() {
  return (
    <p className="gm-callout gm-app-reminder" data-tone="red">
      <ShieldOff size={16} aria-hidden />
      {strings.aiBanner.bannedReminder}
    </p>
  );
}

/**
 * The funder's exact words with their file and page, and the page itself
 * on request. The page is the call's text: it is shown as text and nothing
 * in it is run.
 */
export function CallWords({
  call,
  quote,
}: {
  call: CallView | null;
  quote: CallQuote;
}) {
  const [page, setPage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function showPage() {
    if (call === null || quote.page === null) return;
    setLoading(true);
    setProblem(null);
    const result = await grantsQuery<GrantsPageData>(GRANTS_PAGE_QUERY, {
      documentId: call.id,
      fileId: quote.fileId,
      page: quote.page,
    });
    setLoading(false);
    if (!result.ok) {
      setProblem(result.problem.message);
      return;
    }
    if (result.value.grantsPage === null) {
      setProblem(t.pageNotThere);
      return;
    }
    setPage(result.value.grantsPage.text);
  }

  return (
    <figure className="gm-citation">
      <figcaption className="gm-between gm-citation-head">
        <span className="gm-row gm-wrap-row">
          <Quote size={14} aria-hidden />
          <strong>{fileName(call, quote.fileId) ?? t.callFile}</strong>
          {quote.page !== null && (
            <span className="gm-note">
              {strings.common.pageLabel} {quote.page}
            </span>
          )}
        </span>
        {call !== null && quote.page !== null && (
          <Button
            kind="quiet"
            disabled={loading}
            aria-expanded={page !== null}
            onClick={() => (page === null ? void showPage() : setPage(null))}
          >
            {page === null ? t.showPage : t.hidePage}
          </Button>
        )}
      </figcaption>
      <blockquote>“{quote.words}”</blockquote>
      {problem !== null && <p className="gm-note">{problem}</p>}
      {page !== null && <pre className="gm-app-page">{page}</pre>}
    </figure>
  );
}

/**
 * Brings a part of this screen into view and gives it the keyboard focus.
 * The address bar holds the route, so the screen doesn't use `#` links.
 */
export function jumpTo(id: string) {
  const target = document.getElementById(id);
  if (target === null) return;
  target.scrollIntoView({ block: "start" });
  target.focus({ preventScroll: true });
}
