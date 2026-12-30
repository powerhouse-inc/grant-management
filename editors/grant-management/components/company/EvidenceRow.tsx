import { useState } from "react";
import type { FormEvent } from "react";
import type { ActionOf } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import { GrantEvidence } from "document-models/grant-evidence";
import {
  Bot,
  CalendarClock,
  CalendarX2,
  CircleCheck,
  Clock3,
  Download,
  Eye,
  FileQuestion,
  FileSearch,
  FileText,
  FileWarning,
  IdCard,
  LockKeyhole,
  LockOpen,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { problemCode } from "../../kit/files/problems.js";
import { fill } from "../../lib/call/text.js";
import { evidenceTitle } from "../../lib/companies.js";
import type { EvidenceDocument } from "../../lib/companies.js";
import {
  formatDay,
  formatDayHere,
  formatDayTime,
  isDayString,
  toMidnightUtc,
} from "../../lib/dates.js";
import { formatDispatchErrors } from "../../lib/errors.js";
import { thingOf, useOnce } from "../../lib/once.js";
import {
  classifyEvidenceExpiry,
  deletionNote,
  expiryPhrase,
  proposedDetails,
  readingState,
  usedByOpenApplication,
  usesOf,
} from "../../lib/evidence.js";
import type {
  ApplicationUse,
  DeletionNote,
  DetailField,
  ExpiryPhrase,
  ReadingState,
} from "../../lib/evidence.js";
import { Button, EvidenceKindBadge } from "../../ui/components.js";
import { useDriveWrite, useEditorRecord } from "../data/driveData.js";
import { strings } from "../../ui/strings.js";
import { isEvidenceKind } from "../../ui/vocabulary.js";

const text = strings.company;

const DETAIL_NAMES: Record<DetailField, string> = {
  title: text.detailTitle,
  issuer: text.detailIssuer,
  issuedOn: text.detailIssuedOn,
  validUntil: text.detailValidUntil,
  signedBy: text.detailSignedBy,
};

function expiryText(phrase: ExpiryPhrase): string {
  switch (phrase.kind) {
    case "EXPIRED_DAYS_AGO":
      return fill(strings.common.expiredDaysAgo, { n: phrase.days });
    case "EXPIRED_YESTERDAY":
      return strings.common.expiredYesterday;
    case "EXPIRES_TODAY":
      return strings.common.expiresToday;
    case "EXPIRES_TOMORROW":
      return strings.common.expiresTomorrow;
    default:
      return fill(strings.common.expiresInDays, { n: phrase.days });
  }
}

/** Why a file couldn't be read, from the strings file when the job stored one of its own sentences. */
function problemText(problem: string): string {
  const code = problemCode(problem);
  return code === null ? problem : text.fileProblems[code];
}

function ReadingBadge({ reading }: { reading: ReadingState }) {
  switch (reading.kind) {
    case "NO_FILE":
      return null;
    case "READING":
      return (
        <span className="gm-badge" data-tone="blue" role="status">
          <FileSearch size={14} aria-hidden />
          {text.readingNow}
        </span>
      );
    case "DID_NOT_FINISH":
      return (
        <span className="gm-badge" data-tone="amber">
          <Clock3 size={14} aria-hidden />
          {text.readingDidNotFinish}
        </span>
      );
    case "PROBLEM":
      return (
        <span className="gm-badge" data-tone="red">
          <FileWarning size={14} aria-hidden />
          {text.readingProblem}
        </span>
      );
    case "READ":
      return (
        <span
          className="gm-badge"
          data-tone={reading.pages > 0 ? "green" : "amber"}
        >
          <FileText size={14} aria-hidden />
          {reading.pages === 0
            ? text.readingNoText
            : reading.pages === 1
              ? text.readingReadOne
              : fill(text.readingReadMany, { n: reading.pages })}
        </span>
      );
    default:
      return (
        <span className="gm-badge" data-tone="slate">
          <FileQuestion size={14} aria-hidden />
          {text.readingNotAsked}
        </span>
      );
  }
}

function deletionText(
  note: Exclude<DeletionNote, { kind: "NOT_PERSONAL" }>,
  applicationName: (id: string) => string,
): string {
  if (note.kind === "KEPT_WHILE_OPEN") {
    return fill(text.deleteKeptWhileOpen, {
      application: applicationName(note.applicationId),
    });
  }
  if (note.kind === "ASK_CONTRACT_DATE") {
    return fill(text.deleteAskContract, {
      application: applicationName(note.applicationId),
    });
  }
  const when = fill(note.now ? text.deleteDueNow : text.deleteDueOn, {
    day: formatDay(note.day),
  });
  const why =
    note.why === "NEVER_USED"
      ? text.deleteWhyNeverUsed
      : note.why === "CONTRACT"
        ? text.deleteWhyContract
        : text.deleteWhyLastClosed;
  return `${when} ${why}`;
}

type EvidenceRowProps = {
  doc: EvidenceDocument;
  /** Today where we are, as `YYYY-MM-DD`. */
  today: string;
  nowMs: number;
  applications: readonly ApplicationUse[];
  signedIn: boolean;
  canDownload: boolean;
  /** Shows the file inside the app. */
  onView: () => void;
  onEdit: () => void;
  onDownload: () => void;
  /** Asks to delete the file. The caller confirms first. */
  onDelete: () => void;
  /** Shows a refused change at the top of the screen, and as a toast. */
  onError: (message: string) => void;
  onSaved: (message: string) => void;
};

/**
 * One evidence file: what it is, how private, when it expires, how its
 * reading stands, what a job proposed for it, and, for a personal file,
 * when it is due for deletion and why.
 */
export function EvidenceRow({
  doc,
  today,
  nowMs,
  applications,
  signedIn,
  canDownload,
  onView,
  onEdit,
  onDownload,
  onDelete,
  onError,
  onSaved,
}: EvidenceRowProps) {
  const [liveDoc, dispatch] = useEditorRecord<
    EvidenceDocument,
    ActionOf<typeof GrantEvidence>
  >(doc);
  const write = useDriveWrite();
  const once = useOnce();
  const current = liveDoc;
  const evState = current.state.global;
  const [contractDay, setContractDay] = useState("");
  const [contractError, setContractError] = useState<string>();

  const expiryStatus = classifyEvidenceExpiry(evState.validUntil, today);
  const phrase = expiryPhrase(evState.validUntil, today);
  const reading = readingState(evState, nowMs);
  const proposed = proposedDetails(evState);
  const deletion = deletionNote(
    {
      personal: evState.personal,
      addedAt: evState.addedAt ?? doc.header.createdAtUtcIso,
    },
    usesOf(doc.header.id, applications),
    today,
  );
  const applicationName = (id: string) =>
    applications.find((each) => each.id === id)?.name ??
    text.untitledApplication;

  /** Sends one change of this file: a double click sends it once. */
  function change(action: ActionOf<typeof GrantEvidence>, toast: string) {
    once(thingOf(action), (over) =>
      dispatch(
        action,
        (errors) => {
          over();
          onError(formatDispatchErrors(errors, { signedIn }));
        },
        (_next, { rejected }) => {
          over();
          if (rejected.length === 0) onSaved(toast);
        },
      ),
    );
  }

  function askForReading() {
    const at = new Date().toISOString();
    change(
      GrantEvidence.actions.requestFileReading({ at }),
      text.readingAskedToast,
    );
  }

  function confirmDetails() {
    // Setting a proposed value as a person keeps it, and a job no longer changes it.
    change(
      GrantEvidence.actions.setDetails(
        Object.fromEntries(proposed.map(({ field, value }) => [field, value])),
      ),
      strings.settings.savedToast,
    );
  }

  function saveContractDate(e: FormEvent, applicationId: string) {
    e.preventDefault();
    setContractError(undefined);
    if (!isDayString(contractDay)) {
      setContractError(text.contractDateRequired);
      return;
    }
    const action = GrantApplication.actions.setKeepFilesUntil({
      date: toMidnightUtc(contractDay),
    });
    once(
      thingOf(action),
      (over) =>
        void write.dispatchTo(
          action,
          applicationId,
          (errors) => {
            over();
            const message = formatDispatchErrors(errors, { signedIn });
            setContractError(message);
            onError(message);
          },
          (_next, { rejected }) => {
            over();
            if (rejected.length > 0) return;
            setContractDay("");
            onSaved(strings.settings.savedToast);
          },
        ),
    );
  }

  const title = evidenceTitle(current);
  const itemClass =
    "gm-list-item gm-co-file" +
    (expiryStatus === "expired"
      ? " gm-expired"
      : expiryStatus === "expiring_soon" || proposed.length > 0
        ? " gm-unconfirmed"
        : "");
  const fileLine = [
    evState.file ? evState.file.name : text.fileRefMissing,
    evState.issuer ? `${text.issuerPrefix}: ${evState.issuer}` : null,
    evState.signedBy ? `${text.signedByPrefix}: ${evState.signedBy}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <article className={itemClass}>
      <div className="gm-co-file-title">
        {evState.kind && isEvidenceKind(evState.kind) ? (
          <EvidenceKindBadge value={evState.kind} />
        ) : (
          <span className="gm-badge" data-tone="slate">
            <FileQuestion size={14} aria-hidden />
            {text.unlabelledKind}
          </span>
        )}
        <h3>{title}</h3>
      </div>

      <div className="gm-co-actions gm-co-file-actions">
        {reading.kind !== "NO_FILE" && reading.kind !== "READING" ? (
          <Button kind="quiet" className="gm-co-text" onClick={askForReading}>
            <RefreshCw size={15} aria-hidden />
            {reading.kind === "NOT_ASKED" ? text.readFile : text.readFileAgain}
          </Button>
        ) : null}
        <Button
          kind="quiet"
          iconOnly
          aria-label={fill(text.editEvidenceNamed, { title })}
          title={text.editEvidenceAction}
          onClick={onEdit}
        >
          <Pencil size={16} aria-hidden />
        </Button>
        {evState.file && canDownload ? (
          <Button
            kind="quiet"
            iconOnly
            aria-label={fill(strings.filePreview.viewNamed, { name: title })}
            title={strings.filePreview.view}
            onClick={onView}
          >
            <Eye size={16} aria-hidden />
          </Button>
        ) : null}
        {evState.file && canDownload ? (
          <Button
            kind="quiet"
            iconOnly
            aria-label={fill(text.downloadNamed, { title })}
            title={text.downloadFile}
            onClick={onDownload}
          >
            <Download size={16} aria-hidden />
          </Button>
        ) : null}
        <Button
          kind="quiet"
          iconOnly
          className="gm-co-remove"
          aria-label={fill(text.deleteEvidenceNamed, { title })}
          title={text.deleteEvidenceAction}
          onClick={onDelete}
        >
          <Trash2 size={16} aria-hidden />
        </Button>
      </div>

      <div className="gm-co-file-body">
        <div className="gm-row gm-wrap-row gm-co-badges">
          {expiryStatus === "expired" ? (
            <span className="gm-badge" data-tone="red">
              <CalendarX2 size={14} aria-hidden />
              {text.expired}
            </span>
          ) : null}
          {expiryStatus === "expiring_soon" ? (
            <span className="gm-badge" data-tone="amber">
              <Clock3 size={14} aria-hidden />
              {text.expiringSoon}
            </span>
          ) : null}
          <span
            className="gm-badge"
            data-tone={evState.confidential ? "blue" : "slate"}
          >
            {evState.confidential ? (
              <LockKeyhole size={14} aria-hidden />
            ) : (
              <LockOpen size={14} aria-hidden />
            )}
            {evState.confidential ? text.confidential : text.notConfidential}
          </span>
          {evState.personal ? (
            <span className="gm-badge" data-tone="purple">
              <IdCard size={14} aria-hidden />
              {text.personalData}
            </span>
          ) : null}
          {reading.kind !== "NO_FILE" ? (
            <ReadingBadge reading={reading} />
          ) : null}
          {reading.kind === "PROBLEM" ? (
            <span className="gm-note">{problemText(reading.problem)}</span>
          ) : null}
          {reading.kind === "READING" || reading.kind === "DID_NOT_FINISH" ? (
            <span className="gm-note">{formatDayTime(reading.askedAt)}</span>
          ) : null}
        </div>

        <p className="gm-note">{fileLine}</p>

        <p className="gm-note gm-co-dates">
          {text.issuedLabel}:{" "}
          {evState.issuedOn ? formatDay(evState.issuedOn) : "—"} ·{" "}
          {text.expiresLabel}:{" "}
          <strong>
            {evState.validUntil ? formatDay(evState.validUntil) : text.noExpiry}
          </strong>
          {phrase ? ` · ${expiryText(phrase)}` : ""}
          {evState.addedAt
            ? ` · ${text.addedLabel} ${formatDayHere(evState.addedAt)}`
            : ""}
        </p>

        {expiryStatus === "expired" &&
        usedByOpenApplication(doc.header.id, applications) ? (
          <p className="gm-note gm-row gm-evidence-line">
            <CalendarX2 size={14} aria-hidden />
            <span>{text.usedByOpenApplication}</span>
          </p>
        ) : null}

        {proposed.length > 0 ? (
          <div className="gm-co-proposed">
            <div className="gm-stack-sm">
              <span className="gm-badge" data-tone="amber">
                <Bot size={14} aria-hidden />
                {text.proposedDetailsBadge}
              </span>
              <p className="gm-note">
                {fill(text.proposedDetailsNote, {
                  fields: proposed
                    .map(({ field }) => DETAIL_NAMES[field])
                    .join(", "),
                })}
              </p>
            </div>
            <Button kind="primary" onClick={confirmDetails}>
              <CircleCheck size={15} aria-hidden />
              {text.confirmDetails}
            </Button>
          </div>
        ) : null}

        {deletion.kind !== "NOT_PERSONAL" ? (
          <div className="gm-stack-sm gm-evidence-line">
            <p className="gm-note gm-row">
              <CalendarClock size={14} aria-hidden />
              <span>{deletionText(deletion, applicationName)}</span>
            </p>
            {deletion.kind === "ASK_CONTRACT_DATE" ? (
              <form
                className="gm-inline-form"
                onSubmit={(e) => saveContractDate(e, deletion.applicationId)}
              >
                <label>
                  {text.contractDateLabel}
                  <input
                    type="date"
                    value={contractDay}
                    onChange={(e) => setContractDay(e.target.value)}
                  />
                </label>
                <Button type="submit" kind="primary">
                  {text.saveContractDate}
                </Button>
                {contractError ? (
                  <p className="gm-note" role="alert">
                    {contractError}
                  </p>
                ) : null}
              </form>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
