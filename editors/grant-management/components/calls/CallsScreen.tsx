import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { DocumentOf } from "document-model";
import type { GrantApplication } from "document-models/grant-application";
import {
  Ban,
  BookOpen,
  ChevronRight,
  FileWarning,
  FolderKanban,
  Search,
} from "lucide-react";
import { amountText } from "../../lib/calls/amounts.js";
import { applicationForCall } from "../../lib/calls/applications.js";
import { deadlineInfo } from "../../lib/calls/deadline-info.js";
import { reasonTexts, type ReasonContext } from "../../lib/calls/reasons.js";
import type { DriveCompanyEntry } from "../../lib/companies.js";
import {
  GRANTS_CALLS_QUERY,
  type GrantsCallRow,
  type GrantsCallsData,
} from "../../lib/grants-types.js";
import { useGrantsQuery } from "../../lib/use-grants.js";
import {
  AiRuleBadge,
  Button,
  CallStatusBadge,
  DeadlineDisplay,
  Panel,
  Segment,
  StageBadge,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { aiRules, callStatuses } from "../../ui/vocabulary.js";
import type { AiRule, CallStatus } from "../../ui/vocabulary.js";
import { ServerNotice, type Actor } from "./ServerNotice.js";

type ApplicationDocument = DocumentOf<typeof GrantApplication>;

/** How many calls one list asks for. The server gives at most two hundred. */
const LIMIT = 100;

type CallsScreenProps = {
  driveId: string;
  show: "open" | "ruled-out";
  onShow: (show: "open" | "ruled-out") => void;
  companies: readonly DriveCompanyEntry[];
  applications: readonly ApplicationDocument[];
  /** The company in view, whose application opens with a call. */
  companyId: string | null;
  /** False when the settings have suggestions turned off. */
  suggesting: boolean;
  actor: Actor;
  onOpenCall: (callId: string, applicationId: string | null) => void;
};

/**
 * Calls: the open ones by deadline, a search, and the ones ruled out with
 * the reason in plain words. The rows come from the `grants` subgraph, which
 * orders them and never gives a score.
 */
export function CallsScreen({
  driveId,
  show,
  onShow,
  companies,
  applications,
  companyId,
  suggesting,
  actor,
  onOpenCall,
}: CallsScreenProps) {
  const text = strings.calls;
  const [draft, setDraft] = useState("");
  const [words, setWords] = useState("");
  // The time the list is read at: deadlines count their days from it.
  const [now] = useState(() => new Date().toISOString());

  const query = useGrantsQuery<GrantsCallsData>(GRANTS_CALLS_QUERY, {
    driveId,
    text: words || null,
    show: show === "ruled-out" ? "RULED_OUT" : "OPEN",
    limit: LIMIT,
  });
  const rows = query.data?.grantsCalls;

  const listed = useMemo(
    () =>
      applications.map((each) => ({
        ...each.state.global,
        id: each.header.id,
      })),
    [applications],
  );

  const reasonContext = useMemo<ReasonContext>(
    () => ({
      companyName: (id) =>
        companies.find((entry) => entry.company.header.id === id)
          ?.displayName ?? null,
      callTitle: (id) => rows?.find((row) => row.id === id)?.title ?? null,
      awardLabel: (company, awardId) => {
        const award = companies
          .find((entry) => entry.company.header.id === company)
          ?.company.state.global.awards.find((each) => each.id === awardId);
        return award ? `${award.project} (${award.programme})` : null;
      },
    }),
    [companies, rows],
  );

  function search(e: FormEvent) {
    e.preventDefault();
    setWords(draft.trim());
  }

  function renderRow(row: GrantsCallRow) {
    const application = applicationForCall(listed, row.id, companyId);
    const due = deadlineInfo(
      { at: row.cutOff, timeKnown: row.timeKnown, timeZone: row.timeZone },
      { now, rolling: row.rolling },
    );
    const amount = amountText(row);
    const reasons = reasonTexts(row.ruledOut, reasonContext);
    const from = [row.funder, row.programme].filter(Boolean).join(" · ");
    return (
      <article key={row.id} className="gm-list-item gm-stack-sm gm-call-row">
        <div className="gm-between">
          <h3>{row.title ?? text.untitled}</h3>
          <div className="gm-row gm-wrap-row">
            {Object.hasOwn(callStatuses, row.status) && (
              <CallStatusBadge value={row.status as CallStatus} />
            )}
            {Object.hasOwn(aiRules, row.aiRule) && (
              <AiRuleBadge value={row.aiRule as AiRule} />
            )}
            {row.reading !== "READ" && (
              <span
                className="gm-badge gm-badge-dashed"
                data-tone={row.reading === "FAILED" ? "red" : "amber"}
              >
                {row.reading === "FAILED" ? (
                  <FileWarning size={14} aria-hidden />
                ) : (
                  <BookOpen size={14} aria-hidden />
                )}
                {row.reading === "FAILED" ? text.readingFailed : text.notRead}
              </span>
            )}
          </div>
        </div>
        {(from || amount) && (
          <p className="gm-note">
            {from}
            {from && amount ? " · " : ""}
            {amount && <span className="gm-money">{amount}</span>}
          </p>
        )}
        {row.summary && <p>{row.summary}</p>}
        {due ? (
          <DeadlineDisplay deadline={due} compact />
        ) : (
          <p className="gm-note">{text.deadlineUnknown}</p>
        )}
        {reasons.length > 0 && (
          <div className="gm-stack-sm gm-call-reasons">
            <span className="gm-badge" data-tone="red">
              <Ban size={14} aria-hidden />
              {show === "ruled-out"
                ? text.ruledOutHeading
                : text.ruledOutForSome}
            </span>
            <ul>
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="gm-between">
          <div className="gm-row gm-wrap-row">
            {application && (
              <>
                <span className="gm-badge" data-tone="blue">
                  <FolderKanban size={14} aria-hidden />
                  {text.hasApplication}
                </span>
                <StageBadge value={application.stage} role={application.role} />
              </>
            )}
          </div>
          <div className="gm-actions">
            <Button
              kind="primary"
              onClick={() => onOpenCall(row.id, application?.id ?? null)}
            >
              {text.openAction}
              <ChevronRight size={16} aria-hidden />
            </Button>
          </div>
        </div>
      </article>
    );
  }

  const empty =
    show === "ruled-out"
      ? words
        ? text.emptyRuledOutSearch
        : text.emptyRuledOut
      : words
        ? text.emptyOpen
        : text.emptyOpenNoSearch;

  return (
    <div className="gm-stack gm-calls">
      <div className="ds-title">
        <h1 tabIndex={-1}>{text.title}</h1>
        <p className="gm-note">{text.subtitle}</p>
      </div>

      <form
        className="gm-inline-form"
        role="search"
        onSubmit={(e) => search(e)}
      >
        <label>
          {text.searchLabel}
          <input
            type="search"
            value={draft}
            placeholder={text.searchPlaceholder}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <Button type="submit">
          <Search size={16} aria-hidden />
          {text.searchAction}
        </Button>
      </form>

      <Segment
        label={text.showLabel}
        items={[text.showOpen, text.showRuledOut]}
        value={show === "ruled-out" ? text.showRuledOut : text.showOpen}
        change={(name) =>
          onShow(name === text.showRuledOut ? "ruled-out" : "open")
        }
      />

      <p className="gm-note">
        {show === "ruled-out"
          ? text.ruledOutIntro
          : suggesting
            ? text.orderNote
            : text.suggestionsOff}
      </p>

      {query.problem && (
        <ServerNotice
          problem={query.problem}
          actor={actor}
          onRetry={query.reload}
        />
      )}
      {!rows && query.loading && (
        <p className="gm-note" role="status">
          {text.loading}
        </p>
      )}

      {rows && (
        <Panel className="gm-stack-sm">
          {rows.length === 0 ? (
            <p className="gm-note">{empty}</p>
          ) : (
            rows.map(renderRow)
          )}
          {rows.length >= LIMIT && (
            <p className="gm-note">
              {text.limitNote.replace("{count}", String(LIMIT))}
            </p>
          )}
        </Panel>
      )}
    </div>
  );
}
