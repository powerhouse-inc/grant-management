import {
  ArrowRight,
  Building2,
  CircleCheck,
  TriangleAlert,
} from "lucide-react";
import { useMemo, type ReactNode } from "react";
import { askedItems, readCall } from "../../lib/application/call.js";
import { nextThing } from "../../lib/application/rows.js";
import type { NextThing } from "../../lib/application/rows.js";
import type { FundingRateFor } from "../../kit/rules/funding-rate.js";
import { ownShareNote, sizeRateLines } from "../../lib/call/own-share.js";
import type { OwnShare } from "../../lib/call/own-share.js";
import { fill, money, plainAmount, storedDay } from "../../lib/call/text.js";
import type { ApplicationState, CallState } from "../../lib/call/types.js";
import type { ListDeadline } from "../../lib/calls/deadline-info.js";
import {
  Button,
  Callout,
  ConfirmationMarker,
  DeadlineDisplay,
  Panel,
  StageBadge,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

const text = strings.call;
const next = strings.application.next;
const nextText: Record<NextThing["kind"], string> = {
  DECIDE: text.nextDecision,
  WRITE_BRIEF: next.writeBrief,
  CONFIRM_BRIEF: next.confirmBrief,
  ANSWER_QUESTION: next.answerQuestion,
  WRITE_ROW: next.writeRow,
  CONFIRM_ROW: next.confirmRow,
  FIX_BLOCKER: next.fixBlocker,
  BUILD_PACKAGE: next.buildPackage,
  RECORD_SUBMISSION: next.recordSubmission,
  ANSWER_REQUEST: next.answerRequest,
  CONFIRM_PROPOSED_RESULT: next.proposedResult,
  WAIT_FOR_RESULT: next.waitForResult,
  SET_KEEP_FILES: next.keepFiles,
  EXPLAIN_MISSED: next.explainMissed,
  NOTHING: "",
};

export function CallSummary({
  call,
  application,
  company,
  confirmed,
  deadline,
  share,
  rate,
  aiOffered,
  excluded,
  reading = false,
  onOpen,
  onSetSize,
  match,
}: {
  call: CallState;
  application: ApplicationState | null;
  company: string | null;
  confirmed: boolean;
  deadline: ListDeadline | null;
  share: OwnShare | null;
  /** Which funding rate holds for the company: the call's one rate, or the rate for its size. */
  rate: FundingRateFor;
  aiOffered: boolean;
  excluded: boolean;
  /** A reading runs, so a missing deadline may still come. */
  reading?: boolean;
  onOpen: () => void;
  match?: ReactNode;
  /** Opens the company, where its size is set. Absent when no company is chosen. */
  onSetSize?: () => void;
}) {
  const { currency } = call;
  // Without a currency the card shows plain numbers and says so once.
  const noCurrency = (currency ?? "").trim() === "";
  const amount = (value: number) =>
    noCurrency ? plainAmount(value) : money(value, currency);
  const note = ownShareNote(share, rate, company);
  const rates = sizeRateLines(rate);
  // The call's rate depends on the company's size, and nobody has set it yet.
  const sizeMissing = rate.kind === "SIZE_UNKNOWN";
  const step = useMemo(() => {
    if (!application) return "";
    if (application.stage === "CONSIDERING" && !confirmed)
      return text.reviewReading;
    const items =
      application.stage === "PREPARING" || application.stage === "ANSWERING"
        ? askedItems(application, readCall(application.callId ?? "", call))
        : [];
    return nextText[nextThing(application, items, { aiOffered }).kind];
  }, [application, call, aiOffered, confirmed]);

  return (
    <aside className="gm-call-rail" aria-label={text.overview}>
      {/* Nothing to check here, so the card stays plain. The reading itself is
          the yellow one, and the deadline below says it isn't confirmed. */}
      <Panel className="gm-call-overview">
        <div className="gm-stack-sm">
          <div className="gm-between">
            <h2>
              {company ??
                (application ? text.unknownCompany : text.companyLabel)}
            </h2>
            {application ? (
              <StageBadge value={application.stage} role={application.role} />
            ) : (
              <span className="gm-note">{text.noApplication}</span>
            )}
          </div>
          {match}
          {excluded && (
            <Callout tone="red" icon={<TriangleAlert aria-hidden />}>
              {text.excludedTitle}
            </Callout>
          )}
          {step && <p>{step}</p>}
          {application?.stage === "CONSIDERING" && application.decideBy && (
            <p className="gm-note">
              {text.decideByHeading}{" "}
              <strong>{storedDay(application.decideBy)}</strong>
            </p>
          )}
          {application &&
            !["CONSIDERING", "NO_GO", "MISSED"].includes(application.stage) && (
              <Button onClick={onOpen}>
                {text.openApplication}
                <ArrowRight aria-hidden />
              </Button>
            )}
        </div>

        <div className="gm-stack-sm">
          <div className="gm-between">
            <h3>{text.dateCutOff}</h3>
            {confirmed ? (
              <span className="gm-badge" data-tone="green">
                <CircleCheck size={14} aria-hidden />
                {text.readingConfirmedBadge}
              </span>
            ) : (
              <ConfirmationMarker
                confirmed={false}
                unconfirmedLabel={text.readingUnconfirmedBadge}
              />
            )}
          </div>
          {deadline ? (
            <DeadlineDisplay deadline={deadline} />
          ) : reading ? (
            <p className="gm-note">{text.deadlineComesWithReading}</p>
          ) : (
            <Callout
              tone="amber"
              icon={<TriangleAlert size={18} aria-hidden />}
            >
              {text.noDeadlineRead}
            </Callout>
          )}
        </div>

        <div className="gm-stack-sm">
          <dl className="gm-stack-sm">
            <div className="gm-between">
              <dt>{text.ownShareLabel}</dt>
              <dd className="gm-money">
                {share === null
                  ? text.notKnownYet
                  : share.own === 0
                    ? text.ownShareNothing
                    : amount(Math.round(share.own))}
              </dd>
            </div>
            <div className="gm-between">
              <dt>{text.grantShareLabel}</dt>
              <dd className="gm-money">
                {share ? amount(Math.round(share.grant)) : text.notKnownYet}
              </dd>
            </div>
            <div className="gm-between">
              <dt>{text.totalCostLabel}</dt>
              <dd className="gm-money">
                {share ? amount(Math.round(share.cost)) : text.notKnownYet}
              </dd>
            </div>
          </dl>
          {sizeMissing ? (
            <Callout
              tone="amber"
              icon={<TriangleAlert size={18} aria-hidden />}
            >
              <p>{note}</p>
              {onSetSize && (
                <Button onClick={onSetSize}>
                  <Building2 size={15} aria-hidden />
                  {text.setCompanySize}
                </Button>
              )}
            </Callout>
          ) : null}
          <p className="gm-note">
            {sizeMissing ? "" : note}
            {share?.capped ? ` ${text.ownShareCapped}` : ""}
            {call.amountMin != null || call.amountMax != null
              ? call.amountMin == null && call.amountMax != null
                ? ` ${fill(text.grantUpTo, { max: amount(call.amountMax) })}`
                : ` ${fill(text.grantRange, {
                    min:
                      call.amountMin != null
                        ? amount(call.amountMin)
                        : text.noLowerLimit,
                    max:
                      call.amountMax != null
                        ? amount(call.amountMax)
                        : text.noUpperLimit,
                  })}`
              : ""}
            {noCurrency && share !== null ? ` ${text.noCurrencyNamed}` : ""}
          </p>
          {rates.length > 0 ? (
            <div className="gm-stack-sm">
              <h3>{text.ratesBySizeHeading}</h3>
              <dl className="gm-stack-sm gm-call-rates">
                {rates.map((line) => (
                  <div
                    key={line.size}
                    className="gm-between"
                    data-ours={line.ours || undefined}
                  >
                    <dt>
                      {line.name}
                      {line.ours ? (
                        <span className="gm-badge" data-tone="slate">
                          {text.rateOurSize}
                        </span>
                      ) : null}
                    </dt>
                    <dd className="gm-money">{line.rate}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ) : null}
        </div>
      </Panel>
    </aside>
  );
}
