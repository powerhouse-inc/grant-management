import {
  extractDriveSlugFromPath,
  extractNodeSlugFromPath,
  isPlainClick,
  openTarget,
} from "@powerhousedao/reactor-browser";
import {
  Bot,
  CircleCheck,
  ExternalLink,
  FileWarning,
  Pencil,
  TriangleAlert,
} from "lucide-react";
import type { Change } from "../../lib/call/changes.js";
import type { OwnShare } from "../../lib/call/own-share.js";
import type { Allowed } from "../../lib/call/stage-actions.js";
import { fill, money } from "../../lib/call/text.js";
import type { CallState } from "../../lib/call/types.js";
import type { ListDeadline } from "../../lib/calls/deadline-info.js";
import {
  Button,
  Callout,
  ConfirmationMarker,
  DeadlineDisplay,
  Panel,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { ChangeList } from "./ChangeList.js";
import { Locked, Refused } from "./shared.js";
import type { Run } from "./shared.js";

const text = strings.call;

export type ReadingCheckShown = {
  /** True when the check is for the version of the call on the screen. */
  current: boolean;
  by: string;
  day: string;
};

/**
 * What the call is and whether a person has confirmed our reading of it.
 * An unconfirmed reading sits on the dashed warm surface, a confirmed one
 * on a plain one.
 */
export function ReadingPanel({
  call,
  powerBdUrl,
  deadline,
  share,
  fitBecause,
  check,
  changesSinceCheck,
  hasApplication,
  readingRuns,
  mayConfirm,
  run,
  onConfirm,
  onCorrectDetails,
}: {
  call: CallState;
  /** The Power BD record a migrated lead came from, when any. */
  powerBdUrl: string | null;
  /** Null when the call is not rolling and gives no deadline. */
  deadline: ListDeadline | null;
  share: OwnShare | null;
  /** Why a job thought the call suits the company. Never a score. */
  fitBecause: string | null;
  check: ReadingCheckShown | null;
  /** What changed since a check of an earlier version. */
  changesSinceCheck: Change[];
  hasApplication: boolean;
  /** True while a reading of the call is asked for and not answered. */
  readingRuns: boolean;
  mayConfirm: Allowed | null;
  run: Run;
  onConfirm: () => void;
  onCorrectDetails: () => void;
}) {
  const confirmed = check?.current === true;
  const currency = call.currency;

  return (
    <Panel unconfirmed={!confirmed} className="gm-stack">
      <div className="gm-between">
        <div>
          <h2>
            {call.funder ?? text.unknownFunder}
            {call.programme ? ` · ${call.programme}` : ""}
          </h2>
          <p className="gm-note">
            {fill(text.versionLine, { version: call.version })}
            {call.languages.length > 0
              ? ` · ${fill(text.languagesLine, { languages: call.languages.join(", ") })}`
              : ""}
          </p>
        </div>
        <ConfirmationMarker
          confirmed={confirmed}
          confirmedBy={check?.by}
          confirmedDate={check?.day}
          unconfirmedLabel={text.readingUnconfirmedBadge}
        />
      </div>

      {call.reading === "NOT_READ" && (
        <Callout tone="slate" icon={<FileWarning size={18} aria-hidden />}>
          {text.readingNotRead}
        </Callout>
      )}
      {call.reading === "FAILED" && (
        <Callout
          tone="red"
          role="alert"
          icon={<TriangleAlert size={18} aria-hidden />}
        >
          {text.readingFailed}
        </Callout>
      )}
      {call.reading === "READ" && (
        <p className="gm-note gm-row gm-wrap-row">
          <Bot size={14} aria-hidden />
          {call.readWith
            ? fill(confirmed ? text.readByModelConfirmed : text.readByModel, {
                model: call.readWith,
              })
            : confirmed
              ? text.readByJobConfirmed
              : text.readByJob}
        </p>
      )}

      {call.summary && <p>{call.summary}</p>}
      {(call.url || powerBdUrl) && (
        <p className="gm-row gm-wrap-row">
          {call.url && (
            <a
              className="gm-call-link"
              href={call.url}
              target="_blank"
              rel="noreferrer noopener"
            >
              <ExternalLink size={14} aria-hidden /> {text.openCallPage}
            </a>
          )}
          {powerBdUrl && (
            <a
              className="gm-call-link"
              href={powerBdUrl}
              onClick={(event) => {
                if (!isPlainClick(event)) return;
                let url: URL;
                try {
                  url = new URL(powerBdUrl, window.location.origin);
                } catch {
                  return;
                }
                if (url.origin !== window.location.origin) return;
                const driveSlug = extractDriveSlugFromPath(url.pathname);
                const nodeSlug = extractNodeSlugFromPath(url.pathname);
                if (!driveSlug || !nodeSlug) return;
                try {
                  openTarget({
                    driveSlug: decodeURIComponent(driveSlug),
                    nodeSlug: decodeURIComponent(nodeSlug),
                  });
                  event.preventDefault();
                } catch {
                  // Leave the ordinary link navigation in place.
                }
              }}
            >
              <ExternalLink size={14} aria-hidden />{" "}
              {text.openPowerBdRecord}
            </a>
          )}
        </p>
      )}

      {deadline ? (
        <DeadlineDisplay deadline={deadline} />
      ) : (
        <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
          {text.noDeadlineRead}
        </Callout>
      )}

      <div className="gm-call-facts">
        <div>
          <span className="gm-note">{text.ownShareLabel}</span>
          <strong className="gm-money gm-call-big">
            {share ? money(share.own, currency) : text.notKnownYet}
          </strong>
        </div>
        <div>
          <span className="gm-note">{text.grantShareLabel}</span>
          <strong className="gm-money gm-call-big">
            {share ? money(share.grant, currency) : text.notKnownYet}
          </strong>
        </div>
        <div>
          <span className="gm-note">{text.totalCostLabel}</span>
          <strong className="gm-money gm-call-big">
            {share ? money(share.cost, currency) : text.notKnownYet}
          </strong>
        </div>
      </div>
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

      {fitBecause && (
        <p className="gm-note gm-row gm-wrap-row">
          <span className="gm-badge gm-badge-dashed" data-tone="purple">
            <Bot size={14} aria-hidden />
            {text.fitByJob}
          </span>
          {fitBecause}
        </p>
      )}

      {check !== null && !check.current && (
        <Callout
          tone="amber"
          role="status"
          icon={<TriangleAlert size={18} aria-hidden />}
          title={text.checkOutdatedTitle}
        >
          <p>{fill(text.checkOutdated, { by: check.by, day: check.day })}</p>
          <ChangeList changes={changesSinceCheck} />
        </Callout>
      )}

      <Refused message={run.error} />
      {!hasApplication && (
        <p className="gm-note">{text.confirmNeedsApplication}</p>
      )}
      {mayConfirm && <Locked allowed={mayConfirm} />}
      {readingRuns && <p className="gm-note">{text.confirmWaitsForReading}</p>}

      <div className="gm-between">
        <span className="gm-note">
          {confirmed
            ? text.readingConfirmedNotice
            : text.readingUnconfirmedNotice}
        </span>
        <div className="gm-row gm-wrap-row">
          <Button onClick={onCorrectDetails} disabled={run.busy}>
            <Pencil size={15} aria-hidden />
            {text.correctDetails}
          </Button>
          {!confirmed && (
            <Button
              kind="primary"
              disabled={run.busy || readingRuns || mayConfirm?.ok !== true}
              onClick={onConfirm}
            >
              <CircleCheck size={15} aria-hidden />
              {run.busy ? strings.common.saving : text.confirmReading}
            </Button>
          )}
        </div>
      </div>
    </Panel>
  );
}
