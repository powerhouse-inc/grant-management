import { useState } from "react";
import { GrantApplication } from "document-models/grant-application";
import { FileText } from "lucide-react";
import { saidFinding } from "../../lib/application/finding-words.js";
import {
  callFocusOf,
  callSourceOf,
  type CallSource,
} from "../../lib/application/findings.js";
import { fill } from "../../lib/application/text.js";
import type { Finding } from "../../lib/application/types.js";
import {
  Badge,
  Button,
  FindingStateBadge,
  MakerBadge,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { findingBlocking, findingSerious } from "../../ui/vocabulary.js";
import type { ScreenContext } from "./context.js";
import { Problem } from "./parts.js";

const t = strings.application;

/** The item's number, for the words about a requirement of the call. */
const numberOf = (source: CallSource): Record<string, string> =>
  source.kind === "REQUIREMENT" ? { number: source.number } : {};

/**
 * One stored finding. A person marks one that doesn't block as fixed, or
 * dismisses it with a reason. A blocking one says how it closes instead,
 * because only a new run of the checks closes it. When it rests on the
 * call, such as a requirement's limit, it opens the call there, so a person
 * who finds the call wrong can correct it.
 */
export function FindingLine({
  ctx,
  finding,
}: {
  ctx: ScreenContext;
  finding: Finding;
}) {
  const [dismissing, setDismissing] = useState(false);
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const open = finding.state === "OPEN";
  const fromCall =
    ctx.openCall === null
      ? null
      : callSourceOf(finding, ctx.state.rows, ctx.call);

  async function close(dismissed: boolean) {
    setProblem(null);
    const result = await ctx.run(
      GrantApplication.actions.closeFinding({
        id: finding.id,
        dismissed,
        ...(dismissed ? { because: reason.trim() } : {}),
      }),
    );
    if (result.ok) {
      setDismissing(false);
      setReason("");
    } else {
      setProblem(result.message);
    }
  }

  return (
    <article
      className={
        "gm-finding" + (finding.blocks && open ? " gm-finding-blocking" : "")
      }
    >
      <div className="gm-row gm-wrap-row">
        <FindingStateBadge value={finding.state} />
        {finding.blocks && open && <Badge entry={findingBlocking} />}
        {finding.serious === true && open && <Badge entry={findingSerious} />}
        <MakerBadge value={finding.from} />
      </div>
      <p>{saidFinding(finding, ctx.call?.currency)}</p>
      {finding.quote != null && finding.quote !== "" && (
        <blockquote className="gm-app-quote">“{finding.quote}”</blockquote>
      )}
      {finding.fix != null && (
        <p>
          <strong>{t.findingFix}</strong> {finding.fix}
        </p>
      )}
      {finding.state === "DISMISSED" && finding.because != null && (
        <p className="gm-note">
          <strong>{t.findingDismissedBecause}</strong> {finding.because}
        </p>
      )}
      {finding.blocks && open && (
        <p className="gm-note">{t.findingBlockerNote}</p>
      )}
      {fromCall !== null && (
        <>
          <p className="gm-note">
            {fill(t.findingFromCall[fromCall.kind], numberOf(fromCall))}
          </p>
          <div className="gm-actions">
            <Button onClick={() => ctx.openCall?.(callFocusOf(fromCall))}>
              <FileText size={15} aria-hidden />
              {fill(t.findingOpenOnCall[fromCall.kind], numberOf(fromCall))}
            </Button>
          </div>
        </>
      )}
      <Problem message={problem} />
      {open &&
        !finding.blocks &&
        (dismissing ? (
          <div className="gm-stack-sm">
            <label>
              {t.dismissReasonLabel}
              <textarea
                rows={2}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
            <div className="gm-actions">
              <Button onClick={() => setDismissing(false)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="primary"
                disabled={reason.trim() === "" || ctx.busy}
                onClick={() => void close(true)}
              >
                {t.dismissFinding}
              </Button>
            </div>
          </div>
        ) : (
          <div className="gm-actions">
            <Button
              disabled={ctx.busy || ctx.allowed.person !== null}
              onClick={() => setDismissing(true)}
            >
              {t.dismissFinding}
            </Button>
            <Button
              disabled={ctx.busy || ctx.allowed.person !== null}
              onClick={() => void close(false)}
            >
              {t.markFixed}
            </Button>
          </div>
        ))}
    </article>
  );
}
