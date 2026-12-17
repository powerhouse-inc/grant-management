import { ExternalLink, History } from "lucide-react";
import { fill, ourDay, plainNumber } from "../../lib/call/text.js";
import type {
  GrantsEarlierDecision,
  GrantsPastAward,
} from "../../lib/grants-types.js";
import { Button, Panel } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

const text = strings.call;

/** What we did with an earlier call of the programme, in one line. */
function outcomeOf(decision: GrantsEarlierDecision): string {
  if (decision.funded === true) return text.earlierFunded;
  if (decision.funded === false) return text.earlierRejected;
  if (decision.stage === "MISSED") return text.earlierMissed;
  if (decision.stage === "WITHDRAWN") return text.earlierWithdrawn;
  if (decision.submittedAt) return text.earlierSubmitted;
  if (decision.go === true) return text.earlierGo;
  if (decision.go === false) return text.earlierNoGo;
  return text.earlierUndecided;
}

function reasonOf(decision: GrantsEarlierDecision): string | null {
  return decision.resultReason ?? decision.missedWhy ?? decision.reason ?? null;
}

function dayOf(decision: GrantsEarlierDecision): string | null {
  const at = decision.resultOn ?? decision.submittedAt ?? decision.decidedAt;
  return at ? ourDay(at) : null;
}

/**
 * Who won this programme before, and what we decided the last times it
 * came round. Last time's reason comes first, so nobody argues it again.
 */
export function HistoryPanel({
  pastAwards,
  earlierDecisions,
  companyName,
  shownApplicationId,
  onShowApplication,
}: {
  pastAwards: readonly GrantsPastAward[];
  earlierDecisions: readonly GrantsEarlierDecision[];
  companyName: (companyId: string | null) => string | null;
  shownApplicationId: string | null;
  onShowApplication: (decision: GrantsEarlierDecision) => void;
}) {
  const earlier = earlierDecisions.filter(
    (decision) => decision.applicationId !== shownApplicationId,
  );
  return (
    <div className="gm-call-two">
      <Panel className="gm-stack-sm">
        <h2 id="gm-call-history" tabIndex={-1} className="gm-row">
          <History size={18} aria-hidden />
          {text.earlierHeading}
        </h2>
        {earlier.length === 0 ? (
          <p className="gm-note">{text.earlierEmpty}</p>
        ) : (
          <ul className="gm-call-list">
            {earlier.map((decision) => {
              const reason = reasonOf(decision);
              const company = companyName(decision.companyId);
              const day = dayOf(decision);
              return (
                <li key={decision.applicationId} className="gm-stack-sm">
                  <div className="gm-between">
                    <strong>{outcomeOf(decision)}</strong>
                    {day && <span className="gm-note">{day}</span>}
                  </div>
                  <div>
                    {decision.callTitle ?? text.untitledCall}
                    {company ? ` · ${company}` : ""}
                  </div>
                  {reason ? (
                    <p className="gm-call-reason">
                      {fill(text.earlierReason, { reason })}
                    </p>
                  ) : (
                    <p className="gm-note">{text.earlierNoReason}</p>
                  )}
                  <div className="gm-actions">
                    <Button
                      kind="quiet"
                      onClick={() => onShowApplication(decision)}
                    >
                      {text.openEarlier}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel className="gm-stack-sm">
        <h2>{text.pastAwardsHeading}</h2>
        {pastAwards.length === 0 ? (
          <p className="gm-note">{text.pastAwardsEmpty}</p>
        ) : (
          <ul className="gm-call-list">
            {pastAwards.map((award) => (
              <li key={award.id}>
                <div className="gm-between">
                  <strong>{award.company}</strong>
                  {award.amount != null && (
                    // The award's source gives no currency, and it need
                    // not be this call's, so the number stands alone.
                    <span className="gm-money">
                      {plainNumber(award.amount)}
                    </span>
                  )}
                </div>
                <div className="gm-note">
                  {[award.project, award.year].filter(Boolean).join(" · ")}
                </div>
                <a href={award.url} target="_blank" rel="noreferrer noopener">
                  <ExternalLink size={14} aria-hidden />{" "}
                  {award.page != null
                    ? fill(text.awardSourcePage, { page: award.page })
                    : text.awardSource}
                </a>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
