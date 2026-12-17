import { ArrowRight, CircleCheck, TriangleAlert } from "lucide-react";
import { useMemo } from "react";
import { askedItems, readCall } from "../../lib/application/call.js";
import { nextThing } from "../../lib/application/rows.js";
import type { NextThing } from "../../lib/application/rows.js";
import type { OwnShare } from "../../lib/call/own-share.js";
import { fill, money, storedDay } from "../../lib/call/text.js";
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
  aiOffered,
  excluded,
  onOpen,
}: {
  call: CallState;
  application: ApplicationState | null;
  company: string | null;
  confirmed: boolean;
  deadline: ListDeadline | null;
  share: OwnShare | null;
  aiOffered: boolean;
  excluded: boolean;
  onOpen: () => void;
}) {
  const { currency } = call;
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
      <Panel className="gm-call-overview" unconfirmed={!confirmed}>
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
                {share ? money(share.own, currency) : text.notKnownYet}
              </dd>
            </div>
            <div className="gm-between">
              <dt>{text.grantShareLabel}</dt>
              <dd className="gm-money">
                {share ? money(share.grant, currency) : text.notKnownYet}
              </dd>
            </div>
            <div className="gm-between">
              <dt>{text.totalCostLabel}</dt>
              <dd className="gm-money">
                {share ? money(share.cost, currency) : text.notKnownYet}
              </dd>
            </div>
          </dl>
          <p className="gm-note">
            {share === null
              ? text.ownShareUnknown
              : fill(
                  share.basis === "BRIEF"
                    ? text.ownShareFromBrief
                    : text.ownShareFromLargest,
                  { rate: share.rate, own: 100 - share.rate },
                )}
            {share?.capped ? ` ${text.ownShareCapped}` : ""}
            {call.amountMin != null || call.amountMax != null
              ? ` ${fill(text.grantRange, {
                  min:
                    call.amountMin != null
                      ? money(call.amountMin, currency)
                      : text.noLowerLimit,
                  max:
                    call.amountMax != null
                      ? money(call.amountMax, currency)
                      : text.noUpperLimit,
                })}`
              : ""}
          </p>
        </div>
      </Panel>
    </aside>
  );
}
