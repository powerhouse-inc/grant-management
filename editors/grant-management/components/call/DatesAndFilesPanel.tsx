import {
  BookOpenText,
  CalendarClock,
  Download,
  Eye,
  ExternalLink,
  FilePlus,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  TriangleAlert,
  UserCheck,
} from "lucide-react";
import { dateWhen } from "../../lib/call/changes.js";
import type { PageRef } from "../../lib/call/judgements.js";
import { fill, ourDay } from "../../lib/call/text.js";
import type { CallDate, CallState } from "../../lib/call/types.js";
import { Button, Panel } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { Refused } from "./shared.js";
import type { Run } from "./shared.js";

const text = strings.call;

const DATE_KINDS: Record<CallDate["kind"], string> = {
  OPENS: text.dateOpens,
  CUT_OFF: text.dateCutOff,
  RESULT: text.dateResult,
};

/**
 * The call's dates and the files it was read from. A person adds or
 * corrects a date here, and asks for the files to be fetched or read again.
 */
export function DatesAndFilesPanel({
  call,
  callId,
  now,
  aimedDateId,
  run,
  readingRuns,
  fetchRuns,
  onAddDate,
  onCorrectDate,
  onRequestReading,
  onRequestFetch,
  onOpenPage,
  writeOff,
  onAddFile,
  onDownloadCopy,
  onViewCopy,
}: {
  call: CallState;
  callId: string;
  now: string;
  /** The deadline the application aims for, to mark it. */
  aimedDateId: string | null;
  run: Run;
  readingRuns: boolean;
  fetchRuns: boolean;
  onAddDate: () => void;
  onCorrectDate: (date: CallDate) => void;
  onRequestReading: () => void;
  onRequestFetch: () => void;
  onOpenPage: (page: PageRef, words: string) => void;
  /** Why the call can't be written now, such as being signed out. */
  writeOff: string | undefined;
  onAddFile: () => void;
  /** Saves the copy of an uploaded file the server keeps. */
  onDownloadCopy: (file: CallState["files"][number]) => void;
  /** Shows the kept copy inside the app. */
  onViewCopy: (file: CallState["files"][number]) => void;
}) {
  const dates = call.dates.toSorted((a, b) => a.at.localeCompare(b.at));
  const canFetch = call.files.some((file) => file.url);

  return (
    <div className="gm-call-two">
      <Panel className="gm-stack-sm">
        <div className="gm-between">
          <h2 id="gm-call-dates" tabIndex={-1} className="gm-row">
            <CalendarClock size={18} aria-hidden />
            {text.datesHeading}
          </h2>
          <Button
            kind="quiet"
            disabled={writeOff !== undefined}
            title={writeOff}
            onClick={onAddDate}
          >
            <Plus size={15} aria-hidden />
            {text.addDate}
          </Button>
        </div>
        {call.rolling && <p className="gm-note">{text.rollingNote}</p>}
        {dates.length === 0 ? (
          <p className="gm-note">
            {readingRuns ? text.datesComeWithReading : text.noDates}
          </p>
        ) : (
          <ul className="gm-call-list">
            {dates.map((date) => (
              <li
                key={date.id}
                className={date.gone ? "gm-call-gone" : undefined}
              >
                <div className="gm-between">
                  <div>
                    <strong>{DATE_KINDS[date.kind]}</strong>
                    <div>{dateWhen(date, now)}</div>
                    {date.source?.words && (
                      <p className="gm-note gm-call-break">
                        {fill(text.dateQuoted, { words: date.source.words })}
                      </p>
                    )}
                    <div className="gm-row gm-wrap-row">
                      {date.id === aimedDateId && (
                        <span className="gm-badge" data-tone="blue">
                          {text.aimedDeadline}
                        </span>
                      )}
                      {date.corrected && (
                        <span className="gm-badge" data-tone="green">
                          <UserCheck size={14} aria-hidden />
                          {text.correctedByPerson}
                        </span>
                      )}
                      {date.gone && (
                        <span className="gm-badge" data-tone="slate">
                          {text.dateGoneBadge}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="gm-row gm-wrap-row">
                    {date.source?.page != null && date.source.fileId && (
                      <Button
                        kind="quiet"
                        aria-label={fill(text.seePageOf, {
                          page: date.source.page,
                        })}
                        onClick={() =>
                          onOpenPage(
                            {
                              documentId: callId,
                              fileId: date.source?.fileId ?? null,
                              page: date.source?.page ?? 1,
                            },
                            date.source?.words ?? "",
                          )
                        }
                      >
                        <BookOpenText size={15} aria-hidden />
                        {text.seePage}
                      </Button>
                    )}
                    <Button
                      kind="quiet"
                      aria-label={fill(text.correctDateOf, {
                        name: DATE_KINDS[date.kind],
                      })}
                      disabled={writeOff !== undefined}
                      title={writeOff}
                      onClick={() => onCorrectDate(date)}
                    >
                      <Pencil size={15} aria-hidden />
                      {text.correct}
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel className="gm-stack-sm">
        <div className="gm-between">
          <h2 className="gm-row">
            <FileText size={18} aria-hidden />
            {text.filesHeading}
          </h2>
          <Button
            kind="quiet"
            disabled={writeOff !== undefined}
            title={writeOff}
            onClick={onAddFile}
          >
            <FilePlus size={15} aria-hidden />
            {text.addFile}
          </Button>
        </div>
        {call.files.length === 0 ? (
          <p className="gm-note">{text.noFilesYet}</p>
        ) : (
          <ul className="gm-call-list">
            {call.files.map((file) => (
              <li key={file.id}>
                <div className="gm-between">
                  <div>
                    <strong className="gm-call-break">{file.name}</strong>
                    <div className="gm-note">
                      {file.copiedAt
                        ? fill(text.fileCopied, { day: ourDay(file.copiedAt) })
                        : text.fileNotCopied}
                      {file.pages != null
                        ? ` · ${fill(file.pages === 1 ? text.filePage : text.filePages, { pages: file.pages })}`
                        : file.copy
                          ? text.notReadYet
                          : ""}
                    </div>
                    {file.problem && (
                      <div className="gm-row gm-call-problem">
                        <TriangleAlert size={14} aria-hidden />
                        {file.problem}
                      </div>
                    )}
                  </div>
                  <div className="gm-row gm-wrap-row">
                    {file.pages != null && file.pages > 0 && (
                      <Button
                        kind="quiet"
                        aria-label={fill(text.readFileOf, { name: file.name })}
                        onClick={() =>
                          onOpenPage(
                            { documentId: callId, fileId: file.id, page: 1 },
                            "",
                          )
                        }
                      >
                        <BookOpenText size={15} aria-hidden />
                        {text.readFile}
                      </Button>
                    )}
                    {file.copy && (
                      <Button
                        kind="quiet"
                        aria-label={fill(strings.filePreview.viewNamed, {
                          name: file.name,
                        })}
                        onClick={() => onViewCopy(file)}
                      >
                        <Eye size={15} aria-hidden />
                        {strings.filePreview.view}
                      </Button>
                    )}
                    {file.copy && (
                      <Button
                        kind="quiet"
                        aria-label={fill(text.downloadCopyOf, {
                          name: file.name,
                        })}
                        onClick={() => onDownloadCopy(file)}
                      >
                        <Download size={15} aria-hidden />
                        {text.downloadCopy}
                      </Button>
                    )}
                    {file.url && (
                      <a
                        href={file.url}
                        target="_blank"
                        rel="noreferrer noopener"
                      >
                        <ExternalLink size={14} aria-hidden /> {text.openLink}
                      </a>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        <Refused message={run.error} />
        <p className="gm-note">{text.filesNote}</p>
        <div className="gm-actions">
          <Button
            disabled={
              run.busy || fetchRuns || !canFetch || writeOff !== undefined
            }
            title={writeOff}
            onClick={onRequestFetch}
          >
            <Download size={15} aria-hidden />
            {fetchRuns ? text.fetchRunning : text.requestFetch}
          </Button>
          <Button
            disabled={
              run.busy ||
              readingRuns ||
              call.files.length === 0 ||
              writeOff !== undefined
            }
            title={writeOff}
            onClick={onRequestReading}
          >
            <RefreshCw size={15} aria-hidden />
            {readingRuns ? text.readingRunning : text.requestReading}
          </Button>
        </div>
      </Panel>
    </div>
  );
}
