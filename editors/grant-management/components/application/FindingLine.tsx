import { useState } from "react";
import { GrantApplication } from "document-models/grant-application";
import { saidFinding } from "../../lib/application/finding-words.js";
import type { Finding } from "../../lib/application/types.js";
import {
  Badge,
  Button,
  FindingStateBadge,
  MakerBadge,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { findingBlocking } from "../../ui/vocabulary.js";
import type { ScreenContext } from "./context.js";
import { Problem } from "./parts.js";

const t = strings.application;

/**
 * One stored finding. A person marks one that doesn't block as fixed, or
 * dismisses it with a reason. A blocking one says how it closes instead,
 * because only a new run of the checks closes it.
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
        <MakerBadge value={finding.from} />
      </div>
      <p>{saidFinding(finding, ctx.call?.currency)}</p>
      {finding.quote != null && finding.quote !== "" && (
        <blockquote className="gm-app-quote">“{finding.quote}”</blockquote>
      )}
      {finding.state === "DISMISSED" && finding.because != null && (
        <p className="gm-note">
          <strong>{t.findingDismissedBecause}</strong> {finding.because}
        </p>
      )}
      {finding.blocks && open && (
        <p className="gm-note">{t.findingBlockerNote}</p>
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
