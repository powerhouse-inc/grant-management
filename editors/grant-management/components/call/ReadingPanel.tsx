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
  Eye,
  FileWarning,
  History,
  ListPlus,
  Pencil,
  Scale,
  TriangleAlert,
  UserCheck,
  UserX,
} from "lucide-react";
import { languageName } from "../../lib/application/language.js";
import { callHistory } from "../../lib/call/changes.js";
import { detailConflicts } from "../../lib/call/conflicts.js";
import type { ConflictField, ConflictLine } from "../../lib/call/conflicts.js";
import { DETAILS_ANCHOR } from "../../lib/call/focus.js";
import type { PageRef } from "../../lib/call/judgements.js";
import {
  leftOutFiles,
  suggestGuide,
  leftOutStatus,
  unreadConfirmNote,
} from "../../lib/call/left-out.js";
import type { Change } from "../../lib/call/changes.js";
import { personSetDetails, summaryBy } from "../../lib/call/marks.js";
import type { FitNote } from "../../lib/call/marks.js";
import type { Allowed } from "../../lib/call/stage-actions.js";
import { fill } from "../../lib/call/text.js";
import type { CallState } from "../../lib/call/types.js";
import { readingFailedText } from "../../lib/now/wording.js";
import {
  Button,
  Callout,
  ConfirmationMarker,
  Panel,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { ChangeList } from "./ChangeList.js";
import { Locked, QuoteBlock, Refused } from "./shared.js";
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
 * An unconfirmed reading sits on the yellow surface, a confirmed one
 * on a plain one.
 */
export function ReadingPanel({
  call,
  callId,
  powerBdUrl,
  fit,
  check,
  changesSinceCheck,
  hasApplication,
  readingRuns,
  readingAsked = false,
  mayConfirm,
  run,
  markRun,
  personName,
  dayOf,
  onConfirm,
  onCorrectDetails,
  onMarkRead,
  onUnmarkRead,
  onAddGuide,
  onAddByHand,
  onOpenFile,
  onOpenPage,
  onSettleDetail,
  writeOff,
}: {
  call: CallState;
  callId: string;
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
  /** Saves that a person read a left-out file themselves. */
  markRun: Run;
  /** A person's name from the address that signed. */
  personName: (address: string) => string;
  /** A day as the screen writes it. */
  dayOf: (at: string) => string;
  onConfirm: () => void;
  onCorrectDetails: () => void;
  /** The person says they read this left-out file themselves. */
  onMarkRead: (fileId: string) => void;
  /** The person takes back a mark, such as one set by mistake. Anyone signed in may, so one person can work alone. */
  onUnmarkRead: (fileId: string) => void;
  onAddGuide: () => void;
  /** Opens the item dialog with this file as the source. */
  onAddByHand: (fileId: string) => void;
  /** Opens our copy of the file, when we hold one. */
  onOpenFile: (fileId: string) => void;
  /** Shows a page of a file with the quoted words marked. */
  onOpenPage: (page: PageRef, words: string) => void;
  /** Opens the details dialog to settle a detail the call's files disagree on. */
  onSettleDetail: (field: ConflictField) => void;
  /** Why the call can't be corrected now, such as being signed out. */
  writeOff: string | undefined;
}) {
  const confirmed = check?.current === true;
  const history = callHistory(call);
  const setByPerson = personSetDetails(call);
  const summary = summaryBy(call);
  const leftOut = leftOutFiles(call);
  const unread = leftOut.filter((line) => line.readBy === null);
  const unreadNote = confirmed ? null : unreadConfirmNote(unread.length);
  const conflicts = detailConflicts(call);
  // Only a copy of the page helps, so the way to add one is right here.
  const needsText = call.readingProblem === "NEEDS_BROWSER";
  const addText = (
    <Button
      onClick={onAddGuide}
      disabled={writeOff !== undefined}
      title={writeOff}
    >
      {text.addPageText}
    </Button>
  );
  const hasCopy = (fileId: string) =>
    call.files.some((file) => file.id === fileId && file.copy != null);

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
              ? ` · ${fill(text.languagesLine, { languages: call.languages.map(languageName).join(", ") })}`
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
      {/* The callout that asks for the rules says it better. */}
      {call.reading === "FAILED" && !suggestGuide(call) && (
        <Callout
          tone="red"
          role="alert"
          icon={<TriangleAlert size={18} aria-hidden />}
          action={needsText ? addText : undefined}
        >
          {!needsText && <p>{text.readingFailed}</p>}
          <p>{readingFailedText(call.readingProblem)}</p>
        </Callout>
      )}
      {call.reading === "READ" && call.readingProblem != null && (
        <Callout
          tone="amber"
          role="status"
          icon={<TriangleAlert size={18} aria-hidden />}
        >
          <p>{text.readingAttemptFailed}</p>
          <p>{readingFailedText(call.readingProblem)}</p>
        </Callout>
      )}
      {suggestGuide(call) && (
        <Callout
          tone="amber"
          action={
            <Button
              onClick={onAddGuide}
              disabled={writeOff !== undefined}
              title={writeOff}
            >
              {text.addGuide}
            </Button>
          }
        >
          {text.shortReading}
        </Callout>
      )}
      {unread.length > 0 && (
        <Callout
          tone="amber"
          role="status"
          icon={<FileWarning size={18} aria-hidden />}
          title={text.leftOutTitle}
        >
          <p>{text.leftOutBody}</p>
          <LeftOutList
            lines={leftOut}
            hasCopy={hasCopy}
            personName={personName}
            dayOf={dayOf}
            markRun={markRun}
            writeOff={writeOff}
            onOpenFile={onOpenFile}
            onMarkRead={onMarkRead}
            onUnmarkRead={onUnmarkRead}
          />
          <Refused message={markRun.error} />
          <div className="gm-row gm-wrap-row">
            <Button
              kind="quiet"
              onClick={() => onAddByHand(unread[0].fileId)}
              disabled={writeOff !== undefined}
              title={writeOff}
            >
              <ListPlus size={15} aria-hidden />
              {text.leftOutAdd}
            </Button>
          </div>
        </Callout>
      )}
      {leftOut.length > 0 && unread.length === 0 && (
        <details className="gm-left-out-done">
          <summary className="gm-note gm-row gm-wrap-row">
            <UserCheck size={14} aria-hidden />
            {text.leftOutAllChecked}
          </summary>
          <LeftOutList
            lines={leftOut}
            hasCopy={hasCopy}
            personName={personName}
            dayOf={dayOf}
            markRun={markRun}
            writeOff={writeOff}
            onOpenFile={onOpenFile}
            onMarkRead={onMarkRead}
            onUnmarkRead={onUnmarkRead}
          />
          <Refused message={markRun.error} />
        </details>
      )}
      {conflicts.length > 0 && (
        <Callout
          tone="amber"
          role="status"
          icon={<Scale size={18} aria-hidden />}
          title={text.conflictsTitle}
        >
          <p>{text.conflictsBody}</p>
          <ConflictList
            lines={conflicts}
            call={call}
            callId={callId}
            busy={run.busy}
            writeOff={writeOff}
            onOpenPage={onOpenPage}
            onSettleDetail={onSettleDetail}
          />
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
            <span className="gm-badge" data-tone="purple">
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
            <span className="gm-badge" data-tone="purple">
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
      {unreadNote !== null && hasApplication && !readingRuns && (
        <p className="gm-note">{unreadNote}</p>
      )}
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
            id={DETAILS_ANCHOR}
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

/**
 * The details the call's files disagree on: one sentence each, the quotes
 * side by side with the kept one marked, and a way to settle the detail.
 */
function ConflictList({
  lines,
  call,
  callId,
  busy,
  writeOff,
  onOpenPage,
  onSettleDetail,
}: {
  lines: ConflictLine[];
  call: CallState;
  callId: string;
  busy: boolean;
  writeOff: string | undefined;
  onOpenPage: (page: PageRef, words: string) => void;
  onSettleDetail: (field: ConflictField) => void;
}) {
  return (
    <ul className="gm-conflicts">
      {lines.map((line) => (
        <li key={line.field} className="gm-conflict">
          <p>{line.sentence}</p>
          <div className="gm-conflict-quotes">
            <QuoteBlock
              quote={line.kept.quote}
              files={call.files}
              callId={callId}
              onOpenPage={onOpenPage}
            >
              <span className="gm-badge" data-tone="slate">
                {text.conflictKept}
              </span>
            </QuoteBlock>
            {line.others.map((other) => (
              <QuoteBlock
                key={`${other.quote.fileId}:${other.quote.page ?? ""}:${other.value}`}
                quote={other.quote}
                files={call.files}
                callId={callId}
                onOpenPage={onOpenPage}
              />
            ))}
          </div>
          <div className="gm-row gm-wrap-row">
            <Button
              onClick={() => onSettleDetail(line.field)}
              disabled={busy || writeOff !== undefined}
              title={writeOff}
            >
              <Pencil size={15} aria-hidden />
              {fill(text.conflictCorrect, { detail: line.detail })}
            </Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * The files a reading left out or read only in part: what was read of each,
 * or who checked it by hand, with the ways to open it, check it or take the
 * check back.
 */
function LeftOutList({
  lines,
  hasCopy,
  personName,
  dayOf,
  markRun,
  writeOff,
  onOpenFile,
  onMarkRead,
  onUnmarkRead,
}: {
  lines: ReturnType<typeof leftOutFiles>;
  hasCopy: (fileId: string) => boolean;
  personName: (address: string) => string;
  dayOf: (at: string) => string;
  markRun: Run;
  writeOff: string | undefined;
  onOpenFile: (fileId: string) => void;
  onMarkRead: (fileId: string) => void;
  onUnmarkRead: (fileId: string) => void;
}) {
  return (
    <ul className="gm-left-out">
      {lines.map((line) => (
        <li key={line.fileId} className="gm-left-out-line">
          <span className="gm-left-out-file">
            <span className="gm-left-out-name">{line.name}</span>
            <span
              className="gm-note gm-row"
              data-checked={line.readBy !== null || undefined}
            >
              {line.readBy !== null && <UserCheck size={14} aria-hidden />}
              {leftOutStatus(line, personName, dayOf)}
            </span>
          </span>
          <span className="gm-row gm-wrap-row">
            {hasCopy(line.fileId) && (
              <Button
                kind="quiet"
                onClick={() => onOpenFile(line.fileId)}
                aria-label={fill(text.leftOutOpenFor, { name: line.name })}
              >
                <Eye size={15} aria-hidden />
                {text.leftOutOpen}
              </Button>
            )}
            {line.readBy === null ? (
              <Button
                onClick={() => onMarkRead(line.fileId)}
                disabled={markRun.busy || writeOff !== undefined}
                title={writeOff}
                aria-label={fill(text.leftOutMarkReadFor, { name: line.name })}
              >
                <UserCheck size={15} aria-hidden />
                {text.leftOutMarkRead}
              </Button>
            ) : (
              <Button
                kind="quiet"
                onClick={() => onUnmarkRead(line.fileId)}
                disabled={markRun.busy || writeOff !== undefined}
                title={writeOff}
                aria-label={fill(text.leftOutUnmarkFor, { name: line.name })}
              >
                <UserX size={15} aria-hidden />
                {text.leftOutUnmark}
              </Button>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
