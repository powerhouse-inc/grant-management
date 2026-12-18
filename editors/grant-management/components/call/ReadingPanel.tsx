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
  History,
  Pencil,
  TriangleAlert,
  UserCheck,
} from "lucide-react";
import { callHistory } from "../../lib/call/changes.js";
import type { Change } from "../../lib/call/changes.js";
import { personSetDetails, summaryBy } from "../../lib/call/marks.js";
import type { FitNote } from "../../lib/call/marks.js";
import type { Allowed } from "../../lib/call/stage-actions.js";
import { fill } from "../../lib/call/text.js";
import type { CallState } from "../../lib/call/types.js";
import {
  Button,
  Callout,
  ConfirmationMarker,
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
  fit,
  check,
  changesSinceCheck,
  hasApplication,
  readingRuns,
  readingAsked = false,
  mayConfirm,
  run,
  onConfirm,
  onCorrectDetails,
  writeOff,
}: {
  call: CallState;
  /** The Power BD record a migrated lead came from, when any. */
  powerBdUrl: string | null;
  /** Whether a job thought the call suits the company, and why. Never a score. */
  fit: FitNote | null;
  check: ReadingCheckShown | null;
  /** What changed since a check of an earlier version. */
  changesSinceCheck: Change[];
  hasApplication: boolean;
  /** True while a reading of the call is asked for and not answered. */
  readingRuns: boolean;
  /** A reading was asked for and has no answer yet; the notice above the steps says how it stands. */
  readingAsked?: boolean;
  mayConfirm: Allowed | null;
  run: Run;
  onConfirm: () => void;
  onCorrectDetails: () => void;
  /** Why the call can't be corrected now, such as being signed out. */
  writeOff: string | undefined;
}) {
  const confirmed = check?.current === true;
  const history = callHistory(call);
  const setByPerson = personSetDetails(call);
  const summary = summaryBy(call);

  return (
    <Panel unconfirmed={!confirmed} className="gm-stack gm-call-reading">
      <div className="gm-between">
        <div>
          <h2 id="gm-call-reading" tabIndex={-1}>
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

      {call.reading === "NOT_READ" && !readingAsked && (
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

      {call.summary && (
        <div className="gm-stack-sm">
          {summary !== "PERSON" && (
            <span className="gm-badge gm-badge-dashed" data-tone="purple">
              <Bot size={14} aria-hidden />
              {summary === "AI" ? text.summaryByAi : text.summaryByAiCorrected}
            </span>
          )}
          <p>{call.summary}</p>
        </div>
      )}
      {setByPerson.length > 0 && (
        <p className="gm-note gm-row gm-wrap-row">
          <UserCheck size={14} aria-hidden />
          {fill(text.detailsByPerson, { fields: setByPerson.join(", ") })}
        </p>
      )}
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
              <ExternalLink size={14} aria-hidden /> {text.openPowerBdRecord}
            </a>
          )}
        </p>
      )}

      {fit && (
        <div className="gm-stack-sm">
          <p className="gm-note gm-row gm-wrap-row">
            <span className="gm-badge gm-badge-dashed" data-tone="purple">
              <Bot size={14} aria-hidden />
              {fit.fits ? text.fitYes : text.fitNo}
            </span>
            {fit.because}
          </p>
          {fit.older && <p className="gm-note">{text.fitOlder}</p>}
        </div>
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

      <details className="gm-condition" id="gm-call-changes" tabIndex={-1}>
        <summary className="gm-call-summary">
          <History size={15} aria-hidden />
          {text.historyHeading} ({history.length})
        </summary>
        {history.length === 0 ? (
          <p className="gm-note">{text.historyEmpty}</p>
        ) : (
          <ChangeList changes={history} />
        )}
      </details>

      <Refused message={run.error} />
      {!hasApplication && (
        <p className="gm-note">{text.confirmNeedsApplication}</p>
      )}
      {mayConfirm && <Locked allowed={mayConfirm} />}
      <div className="gm-between">
        <span className="gm-note">
          {readingRuns
            ? text.confirmWaitsForReading
            : confirmed
              ? text.readingConfirmedNotice
              : text.readingUnconfirmedNotice}
        </span>
        <div className="gm-row gm-wrap-row">
          <Button
            onClick={onCorrectDetails}
            disabled={run.busy || writeOff !== undefined}
            title={writeOff}
          >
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
