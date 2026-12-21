import {
  ArrowRight,
  CalendarCheck,
  CircleCheck,
  CircleX,
  RefreshCw,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { dateLabel } from "../../lib/call/changes.js";
import { decideByForm } from "../../lib/call/cut-off.js";
import type { GoResult } from "../../lib/call/go.js";
import type { Tally } from "../../lib/call/judgements.js";
import type { Allowed } from "../../lib/call/stage-actions.js";
import { fill, ourMoment, storedDay } from "../../lib/call/text.js";
import type { ApplicationState, CutOff } from "../../lib/call/types.js";
import { dayPart, isDayString, toMidnightUtc } from "../../lib/dates.js";
import {
  Button,
  Callout,
  Dialog,
  Panel,
  StageBadge,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { ChangeList } from "./ChangeList.js";
import { Locked, Refused } from "./shared.js";
import type { Run } from "./shared.js";

const text = strings.call;

export type CallChanged = Extract<GoResult, { outcome: "CALL_CHANGED" }>;

export type DecisionMay = {
  setDecideBy: Allowed;
  sync: Allowed;
  go: Allowed;
  noGo: Allowed;
  explainMissed: Allowed;
  reopen: Allowed;
  refresh: Allowed;
};

const cutOffLabel = (cutOff: CutOff): string => dateLabel(cutOff);

/** The decide-by date: shown, and chosen by a person. */
function DecideBy({
  application,
  cutOffs,
  aimedDateId,
  suggested,
  may,
  run,
  onSetDecideBy,
}: {
  application: ApplicationState;
  cutOffs: readonly CutOff[];
  /** The deadline aimed for until a person picks one: the chosen one, or else the next. */
  aimedDateId: string | null;
  /** The default day, by the rule, as midnight UTC. Null when the call gives no deadline. */
  suggested: string | null;
  may: Allowed;
  run: Run;
  onSetDecideBy: (input: { cutOff?: CutOff; decideBy: string }) => void;
}) {
  const held = application.decideBy ?? suggested;
  const [day, setDay] = useState(held ? dayPart(held) : "");
  const [dateId, setDateId] = useState(
    application.cutOff?.dateId ?? aimedDateId ?? cutOffs.at(0)?.dateId ?? "",
  );

  const chosenCutOff = cutOffs.find((cutOff) => cutOff.dateId === dateId);
  const sameCutOff = (application.cutOff?.dateId ?? "") === dateId;
  const { chooseCutOff, unchanged } = decideByForm(application, cutOffs, {
    day,
    dateId,
  });

  return (
    <div className="gm-stack-sm">
      <h3 className="gm-row">
        <CalendarCheck size={16} aria-hidden />
        {text.decideByHeading}
      </h3>
      <p>
        {application.decideBy ? (
          <>
            <strong>{storedDay(application.decideBy)}</strong>{" "}
            <span className="gm-note">
              {application.decideByChosen
                ? text.decideByChosen
                : text.decideByDefault}
            </span>
          </>
        ) : application.cutOff == null ? (
          <span>{text.decideByAsk}</span>
        ) : (
          <span>{text.decideByNone}</span>
        )}
      </p>
      {may.ok ? (
        <div className="gm-call-inline">
          {chooseCutOff && (
            <label>
              {text.aimForDeadline}
              <select
                value={dateId}
                onChange={(e) => setDateId(e.target.value)}
              >
                {cutOffs.map((cutOff) => (
                  <option key={cutOff.dateId} value={cutOff.dateId}>
                    {cutOffLabel(cutOff)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {text.decideByLabel}
            <input
              type="date"
              value={day}
              onChange={(e) => setDay(e.target.value)}
            />
          </label>
          <Button
            disabled={run.busy || !isDayString(day) || unchanged}
            onClick={() =>
              onSetDecideBy({
                decideBy: toMidnightUtc(day),
                ...(chosenCutOff && !sameCutOff
                  ? { cutOff: chosenCutOff }
                  : {}),
              })
            }
          >
            {text.saveDecideBy}
          </Button>
        </div>
      ) : (
        <Locked allowed={may} />
      )}
    </div>
  );
}

/** A missed deadline: say why, and reopen with a later deadline when the call has one. */
function Missed({
  application,
  later,
  now,
  may,
  run,
  onExplain,
  onReopen,
  defaultDecideByFor,
}: {
  application: ApplicationState;
  later: readonly CutOff[];
  now: string;
  may: DecisionMay;
  run: Run;
  onExplain: (why: string) => void;
  onReopen: (input: { cutOff: CutOff; decideBy: string }) => void;
  defaultDecideByFor: (cutOff: CutOff) => string | null;
}) {
  const [why, setWhy] = useState(application.missedWhy ?? "");
  const [pickedId, setPickedId] = useState("");
  // The day a person typed. Until then the usual day for the chosen deadline shows.
  const [typedDay, setTypedDay] = useState<string | null>(null);
  const chosen =
    later.find((cutOff) => cutOff.dateId === pickedId) ?? later.at(0);
  const dateId = chosen?.dateId ?? "";
  const suggested = chosen ? defaultDecideByFor(chosen) : null;
  const day = typedDay ?? dayPart(suggested ?? now);
  const setDay = setTypedDay;
  const setDateId = (id: string) => {
    setPickedId(id);
    setTypedDay(null);
  };

  return (
    <div className="gm-stack">
      <Callout
        tone="red"
        role="status"
        icon={<TriangleAlert size={18} aria-hidden />}
        title={text.missedTitle}
      >
        {application.cutOff
          ? fill(text.missedBody, { when: cutOffLabel(application.cutOff) })
          : text.missedBodyNoDate}
      </Callout>

      <div className="gm-stack-sm">
        <h3>{text.missedWhyHeading}</h3>
        {application.missedWhy && (
          <p className="gm-call-reason">{application.missedWhy}</p>
        )}
        {may.explainMissed.ok ? (
          <>
            <label>
              {text.missedWhyLabel}
              <textarea
                rows={2}
                value={why}
                onChange={(e) => setWhy(e.target.value)}
              />
            </label>
            <div className="gm-actions">
              <Button
                disabled={
                  run.busy ||
                  why.trim() === "" ||
                  why.trim() === (application.missedWhy ?? "")
                }
                onClick={() => onExplain(why.trim())}
              >
                {text.saveMissedWhy}
              </Button>
            </div>
          </>
        ) : (
          <Locked allowed={may.explainMissed} />
        )}
      </div>

      <div className="gm-stack-sm">
        <h3>{text.reopenHeading}</h3>
        {later.length === 0 ? (
          <p className="gm-note">{text.reopenNoLater}</p>
        ) : may.reopen.ok ? (
          <>
            <div className="gm-call-inline">
              <label>
                {text.reopenDeadline}
                <select
                  value={dateId}
                  onChange={(e) => setDateId(e.target.value)}
                >
                  {later.map((cutOff) => (
                    <option key={cutOff.dateId} value={cutOff.dateId}>
                      {cutOffLabel(cutOff)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {text.decideByLabel}
                <input
                  type="date"
                  value={day}
                  onChange={(e) => setDay(e.target.value)}
                />
              </label>
              <Button
                kind="primary"
                disabled={run.busy || !chosen || !isDayString(day)}
                onClick={() =>
                  chosen &&
                  onReopen({ cutOff: chosen, decideBy: toMidnightUtc(day) })
                }
              >
                {text.reopen}
              </Button>
            </div>
            <p className="gm-note">{text.reopenNote}</p>
          </>
        ) : (
          <Locked allowed={may.reopen} />
        )}
      </div>
    </div>
  );
}

/**
 * Go or no-go, with a reason. A go is sent after the application is
 * matched to the call. When the call changed since the reading was
 * checked, the reducer refuses, and what changed is shown here.
 */
export function DecisionPanel({
  application,
  callVersion,
  cutOffs,
  later,
  aimedDateId,
  suggestedDecideBy,
  defaultDecideByFor,
  now,
  count,
  excluded,
  may,
  run,
  changed,
  personName,
  onSetDecideBy,
  onSync,
  onGo,
  onNoGo,
  onExplainMissed,
  onReopen,
  onRefresh,
  onOpenApplication,
}: {
  application: ApplicationState;
  /** The version of the call on the screen. */
  callVersion: number;
  cutOffs: readonly CutOff[];
  later: readonly CutOff[];
  /** The deadline aimed for: the chosen one, or else the next. */
  aimedDateId: string | null;
  suggestedDecideBy: string | null;
  defaultDecideByFor: (cutOff: CutOff) => string | null;
  now: string;
  count: Tally;
  excluded: boolean;
  may: DecisionMay;
  run: Run;
  /** Set when the last go was refused because the call changed. */
  changed: CallChanged | null;
  personName: (address: string) => string;
  onSetDecideBy: (input: { cutOff?: CutOff; decideBy: string }) => void;
  onSync: () => void;
  onGo: (reason: string) => void;
  onNoGo: (reason: string) => void;
  onExplainMissed: (why: string) => void;
  onReopen: (input: { cutOff: CutOff; decideBy: string }) => void;
  onRefresh: () => void;
  onOpenApplication: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const { stage, decision, readingCheck } = application;
  const behind = application.callVersion !== callVersion;
  const canDecide = stage === "CONSIDERING" || stage === "NO_GO";
  const isPrepared = !["CONSIDERING", "NO_GO", "MISSED"].includes(stage);
  const noReason = reason.trim() === "";
  // The callout below says the refusal with what changed, so it is not said twice.
  const refusal =
    changed && run.error === text.goRefusedTitle ? undefined : run.error;

  return (
    <Panel className="gm-stack">
      <div className="gm-between">
        <h2>{text.decisionHeading}</h2>
        <StageBadge value={stage} />
      </div>

      {/* An application reopened to be considered again has no decision now. */}
      {decision && stage !== "CONSIDERING" && (
        <Callout
          tone={decision.go ? "green" : "slate"}
          icon={
            decision.go ? (
              <CircleCheck size={18} aria-hidden />
            ) : (
              <CircleX size={18} aria-hidden />
            )
          }
          title={decision.go ? text.decidedGo : text.decidedNoGo}
        >
          <p className="gm-call-reason">{decision.reason}</p>
          <p className="gm-note">
            {fill(text.decidedBy, {
              name: personName(decision.by),
              when: ourMoment(decision.at),
            })}
          </p>
        </Callout>
      )}

      {stage === "MISSED" ? (
        <Missed
          application={application}
          later={later}
          now={now}
          may={may}
          run={run}
          onExplain={onExplainMissed}
          onReopen={onReopen}
          defaultDecideByFor={defaultDecideByFor}
        />
      ) : (
        (stage === "CONSIDERING" || stage === "PREPARING") && (
          <DecideBy
            key={`${application.decideBy ?? suggestedDecideBy ?? ""}:${application.cutOff?.dateId ?? ""}`}
            application={application}
            cutOffs={cutOffs}
            aimedDateId={aimedDateId}
            suggested={suggestedDecideBy}
            may={may.setDecideBy}
            run={run}
            onSetDecideBy={onSetDecideBy}
          />
        )
      )}

      {behind && may.sync.ok && (
        <Callout
          tone="amber"
          role="status"
          icon={<RefreshCw size={18} aria-hidden />}
          title={text.behindTitle}
          action={
            <Button disabled={run.busy} onClick={onSync}>
              {text.syncNow}
            </Button>
          }
        >
          {fill(text.behindBody, {
            ours: application.callVersion,
            theirs: callVersion,
          })}
        </Callout>
      )}
      {changed && (
        <Callout
          tone="red"
          role="alert"
          icon={<ShieldAlert size={18} aria-hidden />}
          title={text.goRefusedTitle}
        >
          <p>{changed.message}</p>
          <p>
            {fill(text.goRefusedVersions, {
              checked: changed.checkedVersion,
              current: changed.callVersion,
            })}
          </p>
          <ChangeList changes={changed.found} />
          {changed.recorded.length > 0 && (
            <>
              <p className="gm-note">{text.goRefusedRecorded}</p>
              <ChangeList changes={changed.recorded} />
            </>
          )}
          {changed.found.length === 0 && changed.recorded.length === 0 && (
            <p>{text.goRefusedNothingNamed}</p>
          )}
          <p>{text.goRefusedNext}</p>
        </Callout>
      )}

      {canDecide && (
        <div className="gm-stack-sm">
          {excluded && (
            <Callout tone="red" icon={<TriangleAlert size={18} aria-hidden />}>
              {text.goWarnExcluded}
            </Callout>
          )}
          {count.notMet > 0 && (
            <Callout
              tone="amber"
              icon={<TriangleAlert size={18} aria-hidden />}
            >
              {count.notMet === 1
                ? text.goWarnNotMetOne
                : fill(text.goWarnNotMet, { count: count.notMet })}
            </Callout>
          )}
          {count.notKnown + count.notJudged > 0 && (
            <p className="gm-note">
              {count.notKnown + count.notJudged === 1
                ? text.goNoteOpenOne
                : fill(text.goNoteOpen, {
                    count: count.notKnown + count.notJudged,
                  })}
            </p>
          )}
          {readingCheck == null && (
            <p className="gm-note">{text.goNeedsCheck}</p>
          )}
        </div>
      )}

      {(canDecide || stage === "PREPARING") && (
        <div className="gm-stack-sm">
          <label>
            {text.decisionReasonLabel}
            <textarea
              rows={3}
              value={reason}
              placeholder={text.decisionReasonHint}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <Refused message={refusal} />
          {noReason && <p className="gm-note">{text.needReason}</p>}
          {confirming && stage === "PREPARING" && (
            <Dialog title={text.confirmNoGo} close={() => setConfirming(false)}>
              <p>{text.closePreparation}</p>
              <div className="gm-actions">
                <Button onClick={() => setConfirming(false)}>
                  {strings.common.cancel}
                </Button>
                <Button
                  kind="danger"
                  disabled={run.busy || noReason || !may.noGo.ok}
                  onClick={() => {
                    setConfirming(false);
                    onNoGo(reason.trim());
                  }}
                >
                  {text.decideNoGo}
                </Button>
              </div>
            </Dialog>
          )}
          {!may.go.ok && canDecide ? (
            <Locked allowed={may.go} />
          ) : (
            stage !== "NO_GO" && !may.noGo.ok && <Locked allowed={may.noGo} />
          )}
          <div className="gm-between">
            <span className="gm-note">{strings.common.noUndoNotice}</span>
            <div className="gm-row gm-wrap-row">
              {stage !== "NO_GO" && (
                <Button
                  kind="danger"
                  disabled={run.busy || noReason || !may.noGo.ok}
                  aria-haspopup={stage === "PREPARING" ? "dialog" : undefined}
                  onClick={() =>
                    stage === "PREPARING"
                      ? setConfirming(true)
                      : onNoGo(reason.trim())
                  }
                >
                  <CircleX size={15} aria-hidden />
                  {text.decideNoGo}
                </Button>
              )}
              {canDecide && (
                <Button
                  kind="primary"
                  disabled={
                    run.busy || noReason || !may.go.ok || readingCheck == null
                  }
                  onClick={() => onGo(reason.trim())}
                >
                  <CircleCheck size={15} aria-hidden />
                  {run.busy ? text.deciding : text.decideGo}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
      {!canDecide && stage !== "PREPARING" && <Refused message={refusal} />}

      {(isPrepared || may.refresh.ok) && (
        <div className="gm-between">
          <span className="gm-note">
            {may.refresh.ok ? text.refreshNote : ""}
          </span>
          <div className="gm-row gm-wrap-row">
            {may.refresh.ok && (
              <Button disabled={run.busy} onClick={onRefresh}>
                <RefreshCw size={15} aria-hidden />
                {text.requestRefresh}
              </Button>
            )}
            {isPrepared && (
              <Button kind="primary" onClick={onOpenApplication}>
                {text.openApplication}
                <ArrowRight size={15} aria-hidden />
              </Button>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}
