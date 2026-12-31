import { usePHToast } from "@powerhousedao/reactor-browser";
import {
  BookOpenText,
  LockKeyhole,
  NotebookPen,
  ShieldAlert,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { PageRef } from "../../lib/call/judgements.js";
import type { Allowed, WhyNot } from "../../lib/call/stage-actions.js";
import { fill } from "../../lib/call/text.js";
import { isPowerBdNote } from "../../lib/powerbd/convert.js";
import type { CallFile, CallQuote } from "../../lib/call/types.js";
import { Button, Callout } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { plainError } from "../../kit/plain-words/plain-error.js";
import type { Refusal } from "./writes.js";

const text = strings.call;

/** The time now, as an ISO date-time. It moves on every minute, so "an hour ago" stays true. */
export function useNow(): string {
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date().toISOString()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

export type Run = {
  busy: boolean;
  error: string | undefined;
  setError: (message: string | undefined) => void;
  /** Runs a write. Shows its refusal, or says it was saved. Answers whether it applied. */
  run: (work: () => Promise<Refusal>, saved?: string) => Promise<boolean>;
};

/** One write at a time for a part of the screen, with its refusal kept on show. */
export function useRun(): Run {
  const toast = usePHToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function run(work: () => Promise<Refusal>, saved?: string) {
    setBusy(true);
    setError(undefined);
    let refusal: Refusal;
    try {
      refusal = await work();
    } catch (problem) {
      refusal = plainError(problem, "save this change");
    }
    setBusy(false);
    if (refusal !== null) {
      setError(refusal);
      toast?.(refusal, { type: "error" });
      return false;
    }
    toast?.(saved ?? text.saved, { type: "success" });
    return true;
  }

  return { busy, error, setError, run };
}

/** A refusal, said where the person was working. */
export function Refused({ message }: { message: string | undefined }) {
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

const WHY_NOT: Record<WhyNot, string> = {
  STAGE: text.whyNotStage,
  SIGN_IN: strings.errors.signInRequired,
  NOT_LISTED: strings.errors.listedPersonOnly,
  DECIDER: strings.errors.deciderOnly,
};

/** Why an action is off, in plain words. Empty when it is allowed. */
export function whyNot(allowed: Allowed): string | undefined {
  return allowed.ok ? undefined : WHY_NOT[allowed.why];
}

/** Says why the controls below are off. Nothing when they are on. */
export function Locked({ allowed }: { allowed: Allowed }) {
  if (allowed.ok) return null;
  return (
    <p className="gm-note gm-row">
      <LockKeyhole size={14} aria-hidden />
      {WHY_NOT[allowed.why]}
    </p>
  );
}

/**
 * The funder's exact words, with the file and page they are on and a way to
 * see that page. A note brought over from Power BD is shown as our note.
 */
export function QuoteBlock({
  quote,
  files,
  callId,
  onOpenPage,
  children,
}: {
  quote: CallQuote | null | undefined;
  files: readonly CallFile[];
  callId: string;
  onOpenPage: (page: PageRef, words: string) => void;
  children?: ReactNode;
}) {
  if (!quote || quote.words.trim() === "") {
    return <p className="gm-note">{text.noQuote}</p>;
  }
  if (isPowerBdNote(quote)) {
    // Our own team's words: shown as a note, never as the funder's quote.
    return (
      <div className="gm-stack-sm">
        <span className="gm-badge" data-tone="slate">
          <NotebookPen size={14} aria-hidden />
          {text.powerBdNoteSource}
        </span>
        <p>{quote.words}</p>
        <p className="gm-note">{text.powerBdNoteHint}</p>
      </div>
    );
  }
  const file = files.find((each) => each.id === quote.fileId);
  const page = quote.page ?? null;
  return (
    <figure className="gm-citation">
      <figcaption className="gm-between gm-citation-head">
        <span className="gm-row gm-wrap-row">
          <strong>{file?.name ?? text.unknownFile}</strong>
          {page !== null && (
            <span className="gm-note">
              {strings.common.pageLabel} {page}
            </span>
          )}
        </span>
        <span className="gm-row gm-wrap-row gm-citation-meta">
          {children}
          {page !== null && page >= 1 && quote.fileId !== "" && (
            <Button
              kind="quiet"
              aria-label={fill(text.seePageOf, { page })}
              onClick={() =>
                onOpenPage(
                  { documentId: callId, fileId: quote.fileId, page },
                  quote.words,
                )
              }
            >
              <BookOpenText size={15} aria-hidden />
              {text.seePage}
            </Button>
          )}
        </span>
      </figcaption>
      <blockquote>“{quote.words}”</blockquote>
    </figure>
  );
}
