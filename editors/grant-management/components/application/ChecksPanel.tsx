import { useState } from "react";
import { GrantApplication } from "document-models/grant-application";
import { Cpu, EyeOff, Sparkles } from "lucide-react";
import {
  blockers,
  groupFindings,
  openCount,
} from "../../lib/application/findings.js";
import { deciderNames } from "../../lib/application/stages.js";
import { fill } from "../../lib/application/text.js";
import { formatDayTime, requestState } from "../../lib/dates.js";
import { Button, Callout, MakerBadge, Panel } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { aiRules } from "../../ui/vocabulary.js";
import type { ScreenContext } from "./context.js";
import { FindingLine } from "./FindingLine.js";
import { evidenceTitle } from "./labels.js";
import { Problem, WhyOff, offText } from "./parts.js";
import type { Packages } from "./use-packages.js";

const t = strings.application;

/** The coded checks, the findings that belong to no row, and the review by a second model. */
export function ChecksPanel({
  ctx,
  packages,
}: {
  ctx: ScreenContext;
  packages: Packages;
}) {
  const { state, run } = ctx;
  const [problem, setProblem] = useState<string | null>(null);

  const groups = groupFindings(state.findings, state.rows);
  const open = openCount(state.findings);
  const blocking = blockers(state.findings).filter(
    (each) => each.state === "OPEN",
  ).length;
  const live = ctx.liveFindings;
  const stale = state.checkedAt == null;
  const outcome =
    packages.outcome?.about === "CHECKS" ? packages.outcome : null;
  const reviewing = requestState(state.reviewAskedAt, Date.parse(ctx.now));
  const reviewable = [...state.packages]
    .reverse()
    .find((each) => !each.outdated);
  const reviewed = state.findings.some((each) => each.from === "MODEL");

  async function askForReview() {
    if (reviewable === undefined) return;
    setProblem(null);
    const result = await run(
      GrantApplication.actions.requestReview({
        packageId: reviewable.id,
        at: new Date().toISOString(),
      }),
    );
    if (!result.ok) setProblem(result.message);
  }

  return (
    <Panel className="gm-stack gm-app-section">
      <div className="gm-between">
        <h2 id="gm-app-checks" tabIndex={-1}>
          {t.findingsHeading}
        </h2>
        <Button
          disabled={
            ctx.call === null ||
            packages.working !== null ||
            ctx.busy ||
            ctx.allowed.person !== null
          }
          onClick={() => void packages.runChecks()}
        >
          <Cpu size={15} aria-hidden />
          {packages.working === "CHECKS" ? t.checksRunning : t.runCheck}
        </Button>
      </div>
      <WhyOff text={offText(ctx.allowed.person, "row", state.people)} />

      <p className="gm-note">
        {stale
          ? state.findings.some((each) => each.from === "CODE")
            ? t.checksStale
            : t.checksNever
          : fill(t.checksRanAt, { at: formatDayTime(state.checkedAt) })}{" "}
        {fill(t.checksCounts, { open, blocking })}
      </p>
      {ctx.call === null && <p className="gm-note">{t.checksNoCall}</p>}
      {stale && live !== null && (
        <Callout tone="amber" icon={<Cpu size={18} aria-hidden />}>
          {fill(t.checksLive, {
            count: live.length,
            blocking: live.filter((each) => each.blocks).length,
          })}
        </Callout>
      )}
      {outcome !== null && packages.working === null && (
        <Callout
          tone={outcome.ok ? "green" : "red"}
          role={outcome.ok ? "status" : "alert"}
        >
          {outcome.message}
        </Callout>
      )}

      {groups.budget.length > 0 && (
        <div className="gm-stack-sm">
          <h3>{t.findingsBudget}</h3>
          {groups.budget.map((finding) => (
            <FindingLine key={finding.id} ctx={ctx} finding={finding} />
          ))}
        </div>
      )}
      {groups.general.length > 0 && (
        <div className="gm-stack-sm">
          <h3>{t.findingsGeneral}</h3>
          {groups.general.map((finding) => (
            <FindingLine key={finding.id} ctx={ctx} finding={finding} />
          ))}
        </div>
      )}
      {groups.byRow.size > 0 && (
        <p className="gm-note">{t.findingsByRowNote}</p>
      )}

      <div className="gm-stack-sm gm-app-review">
        <div className="gm-between">
          <h3>{t.reviewHeading}</h3>
          <MakerBadge value="MODEL" />
        </div>
        <p className="gm-note">{t.reviewNote}</p>
        {state.reviewStopped && (
          <Callout tone="amber" icon={<Sparkles size={18} aria-hidden />}>
            <strong>
              {strings.now.kinds.REVIEW_STOPPED} ·{" "}
              {formatDayTime(state.reviewStopped.at)}
            </strong>{" "}
            {state.reviewStopped.why}
          </Callout>
        )}
        {!ctx.aiOffered ? (
          <p className="gm-note">
            {fill(t.reviewNotOffered, { rule: aiRules[ctx.aiRule][0] })}{" "}
            {ctx.aiRule === "NOT_STATED"
              ? fill(t.aiWhoMayAllow, {
                  names: deciderNames(state.people).join(", ") || t.why.nobody,
                })
              : ""}
          </p>
        ) : reviewing === "WAITING" ? (
          <Callout
            tone="purple"
            role="status"
            icon={<Sparkles size={18} aria-hidden />}
          >
            {t.reviewWorking}
          </Callout>
        ) : (
          <>
            {reviewing === "LATE" && (
              <Callout tone="amber" icon={<Sparkles size={18} aria-hidden />}>
                {t.reviewDidNotFinish}
              </Callout>
            )}
            <div className="gm-actions">
              <Button
                disabled={
                  reviewable === undefined ||
                  ctx.busy ||
                  ctx.allowed.requestReview !== null
                }
                onClick={() => void askForReview()}
              >
                <Sparkles size={15} aria-hidden />
                {reviewing === "LATE"
                  ? strings.common.tryAgain
                  : reviewed
                    ? t.reviewAskAgain
                    : t.reviewAsk}
              </Button>
            </div>
            {reviewable === undefined && (
              <p className="gm-note gm-app-why">{t.reviewNeedsPackage}</p>
            )}
          </>
        )}
        <Problem message={problem} />
        {state.notReviewed.length > 0 && (
          <Callout
            tone="slate"
            icon={<EyeOff size={18} aria-hidden />}
            title={t.reviewNotShown}
          >
            <ul className="gm-app-list">
              {state.notReviewed.map((documentId) => (
                <li key={documentId}>
                  {evidenceTitle(
                    ctx.evidence.find((each) => each.id === documentId),
                  )}
                </li>
              ))}
            </ul>
          </Callout>
        )}
      </div>
    </Panel>
  );
}
