import { useId, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { DocumentOf } from "document-model";
import type { GrantApplication } from "document-models/grant-application";
import { GrantCall } from "document-models/grant-call";
import {
  Ban,
  BookOpen,
  Bot,
  ChevronRight,
  FileWarning,
  Plus,
  Search,
} from "lucide-react";
import { amountText } from "../../lib/calls/amounts.js";
import { applicationForCall } from "../../lib/calls/applications.js";
import { isOver } from "../../kit/index/list-calls.js";
import { hasPassed } from "../../lib/call/cut-off.js";
import { deadlineInfo } from "../../lib/calls/deadline-info.js";
import { reasonTexts, type ReasonContext } from "../../lib/calls/reasons.js";
import type { DriveCompanyEntry } from "../../lib/companies.js";
import type { CallsShow } from "../../lib/routes.js";
import {
  GRANTS_CALLS_QUERY,
  type GrantsCallRow,
  type GrantsCallsData,
} from "../../lib/grants-types.js";
import { useGrantsQuery } from "../../lib/use-grants.js";
import {
  GATHER_LIST_MS,
  useReloadOnChange,
} from "../../lib/use-reload-on-change.js";
import {
  Badge,
  Button,
  CallStatusBadge,
  Panel,
  Segment,
  StageBadge,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { aiRules, callStatuses } from "../../ui/vocabulary.js";
import type { AiRule, CallStatus } from "../../ui/vocabulary.js";
import { ListDeadlineDisplay } from "./ListDeadlineDisplay.js";
import { useRecordsProgress } from "../data/driveData.js";
import { ServerNotice } from "./ServerNotice.js";

type ApplicationDocument = DocumentOf<typeof GrantApplication>;

/** How many calls one list asks for. The server gives at most two hundred. */
const LIMIT = 100;

type CallsScreenProps = {
  driveId: string;
  show: CallsShow;
  onShow: (show: CallsShow) => void;
  /** The words the calls are searched for, kept in the address. */
  search: string;
  onSearch: (text: string) => void;
  companies: readonly DriveCompanyEntry[];
  applications: readonly ApplicationDocument[];
  /** The company in view, whose application opens with a call. */
  companyId: string | null;
  /** False when the settings have suggestions turned off. */
  suggesting: boolean;
  onOpenCall: (callId: string, applicationId: string | null) => void;
  /** Opens Add call: a call from its link or its files. */
  onAddCall: () => void;
};

/**
 * Calls: the open ones by deadline, a search, the ones ruled out with the
 * reason in plain words, and the ones that are over. The rows come from the
 * `grants` subgraph, which orders them and never gives a score.
 */
export function CallsScreen({
  driveId,
  show,
  onShow,
  search: words,
  onSearch,
  companies,
  applications,
  companyId,
  suggesting,
  onOpenCall,
  onAddCall,
}: CallsScreenProps) {
  const text = strings.calls;
  const searchId = useId();
  const view = show;
  // The box follows the address, so Back brings the earlier words back too.
  const [draft, setDraft] = useState(words);
  const [shownWords, setShownWords] = useState(words);
  if (shownWords !== words) {
    setShownWords(words);
    setDraft(words);
  }
  // The time the list is read at: deadlines count their days from it.
  const [now] = useState(() => new Date().toISOString());

  const query = useGrantsQuery<GrantsCallsData>(GRANTS_CALLS_QUERY, {
    driveId,
    text: words || null,
    show:
      view === "closed"
        ? "CLOSED"
        : view === "ruled-out"
          ? "RULED_OUT"
          : "OPEN",
    limit: LIMIT,
  });
  // A call added or changed by anyone shows without waiting for the clock.
  const progress = useRecordsProgress(GrantCall.documentModel.global.id);
  useReloadOnChange(progress, query.reload, GATHER_LIST_MS);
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
    onSearch(draft.trim());
  }

  function renderRow(row: GrantsCallRow) {
    const application = applicationForCall(listed, row.id, companyId);
    const due = deadlineInfo(
      { at: row.cutOff, timeKnown: row.timeKnown, timeZone: row.timeZone },
      { now, rolling: row.rolling },
    );
    const amount = amountText(row);
    const reasons = reasonTexts(row.ruledOut, reasonContext);
    const over =
      row.cutOff !== null &&
      isOver(
        row,
        hasPassed(
          {
            dateId: "",
            at: row.cutOff,
            timeKnown: row.timeKnown ?? false,
            timeZone: row.timeZone ?? "UTC",
          },
          now,
        ),
      );
    const from = [row.funder, row.programme].filter(Boolean).join(" · ");
    return (
      <article key={row.id} className="gm-record gm-call-row">
        <div className="gm-record-main">
          <div className="gm-row gm-wrap-row">
            <h2>
              <button
                type="button"
                className="gm-record-open"
                onClick={() => onOpenCall(row.id, application?.id ?? null)}
              >
                <span className="sr-only">{text.openAction} </span>
                {row.title ?? text.untitled}
                <ChevronRight size={16} aria-hidden />
              </button>
            </h2>
            {Object.hasOwn(callStatuses, row.status) && (
              <CallStatusBadge
                value={
                  over && row.status !== "CANCELLED"
                    ? "CLOSED"
                    : (row.status as CallStatus)
                }
              />
            )}
            {Object.hasOwn(aiRules, row.aiRule) && (
              <Badge
                entry={aiRules[row.aiRule as AiRule]}
                labelOverride={
                  row.aiRule === "NOT_STATED"
                    ? text.aiRule.replace("{rule}", aiRules.NOT_STATED[0])
                    : undefined
                }
              />
            )}
            {row.reading !== "READ" && (
              <span
                className="gm-badge"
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
          {(from || amount) && (
            <p className="gm-note gm-row gm-wrap-row">
              {from && <span>{from}</span>}
              {amount && <span className="gm-money">{amount}</span>}
            </p>
          )}
          {row.summary && (
            <p className="gm-record-summary">
              {row.reading !== "NOT_READ" && (
                <span className="gm-badge" data-tone="purple">
                  <Bot size={14} aria-hidden />
                  {text.summaryByAi}
                </span>
              )}
              {row.summary}
            </p>
          )}
          {reasons.length > 0 && (
            <div className="gm-stack-sm gm-call-reasons">
              <span className="gm-badge" data-tone="red">
                <Ban size={14} aria-hidden />
                {view === "open" ? text.ruledOutForSome : text.ruledOutHeading}
              </span>
              <ul>
                {reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="gm-record-side">
          {due ? (
            <ListDeadlineDisplay deadline={due} />
          ) : (
            <p className="gm-note">{text.deadlineUnknown}</p>
          )}
          {application && (
            <div className="gm-row gm-wrap-row gm-note">
              {text.hasApplication}
              <StageBadge value={application.stage} role={application.role} />
            </div>
          )}
        </div>
      </article>
    );
  }

  const empty =
    view === "closed"
      ? words
        ? text.emptyClosedSearch
        : text.emptyClosed
      : view === "ruled-out"
        ? words
          ? text.emptyRuledOutSearch
          : text.emptyRuledOut
        : words
          ? text.emptyOpen
          : text.emptyOpenNoSearch;
  const views = {
    open: text.showOpen,
    "ruled-out": text.showRuledOut,
    closed: text.showClosed,
  } as const;

  return (
    <div className="gm-stack gm-calls">
      <div className="gm-title-row">
        <div className="ds-title">
          <h1 tabIndex={-1}>{text.title}</h1>
          <p className="gm-note">
            {view === "closed"
              ? text.closedIntro
              : view === "ruled-out"
                ? text.ruledOutIntro
                : suggesting
                  ? text.orderNote
                  : text.suggestionsOff}
          </p>
        </div>
        <Button kind="primary" onClick={onAddCall}>
          <Plus size={16} aria-hidden />
          {strings.shell.addCall}
        </Button>
      </div>

      <div className="gm-call-filters">
        <form
          className="gm-call-search"
          role="search"
          onSubmit={(e) => search(e)}
        >
          <label htmlFor={searchId}>{text.searchLabel}</label>
          <input
            id={searchId}
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button type="submit">
            <Search size={16} aria-hidden />
            {text.searchAction}
          </Button>
        </form>

        <Segment
          label={text.showLabel}
          items={[text.showOpen, text.showRuledOut, text.showClosed]}
          value={views[view]}
          change={(name) => {
            const next = (Object.keys(views) as CallsShow[]).find(
              (each) => views[each] === name,
            );
            if (next !== undefined) onShow(next);
          }}
        />
      </div>
      {query.problem && (
        <ServerNotice problem={query.problem} onRetry={query.reload} />
      )}
      {!rows && query.loading && (
        <p className="gm-note" role="status">
          {text.loading}
        </p>
      )}

      {rows && (
        <div className="gm-records">
          {rows.length === 0 ? (
            <Panel>
              <p className="gm-note">{empty}</p>
            </Panel>
          ) : (
            rows.map(renderRow)
          )}
          {rows.length >= LIMIT && (
            <p className="gm-note">
              {text.limitNote.replace("{count}", String(LIMIT))}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
