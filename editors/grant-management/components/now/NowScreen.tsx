import { ourMoment } from "../../lib/call/text.js";
import {
  OverviewTotals,
  OverviewFocus,
  QueueGroup,
} from "../../ui/overview.js";
import { countOpen } from "../../lib/calls/applications.js";
import { SetupProgress } from "../SetupProgress.js";
import { useMemo, useRef, useState } from "react";
import { usePHToast } from "@powerhousedao/reactor-browser";
import type { DocumentOf } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import {
  Award,
  CalendarClock,
  CalendarX2,
  ChevronRight,
  CircleCheck,
  Clock3,
  Euro,
  FileClock,
  FileWarning,
  History,
  LibraryBig,
  MessageCircleQuestion,
  MessageSquareWarning,
  OctagonAlert,
  TriangleAlert,
  RefreshCw,
  Sparkles,
  WifiOff,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { deadlineInfo } from "../../lib/calls/deadline-info.js";
import type { DriveCompanyEntry } from "../../lib/companies.js";
import {
  formatDay,
  formatDayTime,
  viewerZone,
  formatDayHere,
  todayAsDay,
} from "../../lib/dates.js";
import type {
  GrantsNowData,
  GrantsNowItem,
  GrantsNowKind,
} from "../../lib/grants-types.js";
import type { Blocking } from "../../lib/call/requests.js";
import { arrangeNow, workGroups } from "../../lib/now/arrange.js";
import {
  shownAsStopped,
  stoppedGroups,
  waitingRequests,
} from "../../lib/now/waiting.js";
import { suggestionFacts, type NowCall } from "../../lib/now/suggestion.js";
import { nothingFits, scanText, type LastScan } from "../../lib/now/scan.js";
import { leadsTo, type LeadsContext } from "../../lib/now/leads-to.js";
import {
  daysText,
  describeNow,
  suggestedBecause,
  watchText,
  type NowWordsContext,
} from "../../lib/now/wording.js";
import type { Route } from "../../lib/routes.js";
import type { SettingsPerson } from "../../lib/settings.js";
import type { GrantsQueryState } from "../../lib/use-grants.js";
import {
  Button,
  Callout,
  DeadlineDisplay,
  MakerBadge,
  Panel,
  SourceProblemBadge,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { sourceProblems } from "../../ui/vocabulary.js";
import type { SourceProblem, Tone } from "../../ui/vocabulary.js";
import { ServerNotice, type Actor } from "../calls/ServerNotice.js";
import { ServerIdentityWarning } from "../ServerIdentityWarning.js";
import { useDriveWrite } from "../data/driveData.js";
import { PowerBdLeadsCard } from "./PowerBdLeadsCard.js";
import { dispatchTo } from "./dispatch.js";
import { ReasonDialog } from "./ReasonDialog.js";
import { CallFacts, LastNoGo } from "./SuggestionFacts.js";
import { InProgress, StoppedRequests, WaitingList } from "./WaitingWork.js";

type ApplicationDocument = DocumentOf<typeof GrantApplication>;

const KIND_LOOK: Record<GrantsNowKind, readonly [Tone, LucideIcon]> = {
  FUNDER_REQUEST: ["purple", MessageSquareWarning],
  DECISION_OVERDUE: ["red", OctagonAlert],
  DEADLINE: ["amber", CalendarClock],
  PROPOSED_RESULT: ["amber", Award],
  MISSED_TO_EXPLAIN: ["red", CalendarX2],
  EVIDENCE_EXPIRING: ["amber", FileClock],
  ERASURE_NEEDED: ["amber", Clock3],
  REVIEW_STOPPED: ["amber", RefreshCw],
  DRAFT_STOPPED: ["amber", RefreshCw],
  WRITE_BACK_FAILED: ["red", LibraryBig],
  READING_FAILED: ["red", FileWarning],
  CONTRACT_DATE_NEEDED: ["amber", Clock3],
  QUESTION: ["blue", MessageCircleQuestion],
  SUGGESTION: ["purple", Sparkles],
  SOURCE_FAILED: ["red", WifiOff],
  WATCH_NOT_RUN: ["amber", Clock3],
  AI_LIMIT_REACHED: ["amber", Euro],
  AI_NOT_WORKING: ["red", OctagonAlert],
  JOBS_NOT_SET_UP: ["red", OctagonAlert],
  JOBS_OUT_OF_DATE: ["amber", TriangleAlert],
  REQUEST_NOT_FINISHED: ["amber", RefreshCw],
  UNDO: ["purple", History],
};

/** Kinds whose date is a deadline with a time zone, shown in both zones. */
const ZONED: readonly GrantsNowKind[] = [
  "FUNDER_REQUEST",
  "MISSED_TO_EXPLAIN",
  "QUESTION",
];

const fill = (text: string, values: Record<string, string>): string =>
  text.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

export function localDeadline(at: string, zone = viewerZone()) {
  return `${ourMoment(at, zone)} (${zone})`;
}
const sameAddress = (a: string | null | undefined, b: string | undefined) =>
  a != null && b !== undefined && a.toLowerCase() === b.toLowerCase();

type NowScreenProps = {
  onAddCall: () => void;
  query: GrantsQueryState<GrantsNowData>;
  applications: readonly ApplicationDocument[];
  /** The drive's calls, for the requests waiting on them and what a suggestion shows. */
  calls: readonly NowCall[];
  /** When the watched sources were last read, or null before the first time. */
  scan?: LastScan | null;
  /** What can stop the jobs, from the Now query. */
  blocking: Blocking;
  companies: readonly DriveCompanyEntry[];
  people: readonly SettingsPerson[];
  /** False when the settings have suggestions turned off. */
  suggesting: boolean;
  /** Whether the settings name a knowledge vault, which a write-back goes to. */
  hasVault?: boolean;
  /** The signed-in person's address. */
  address: string | undefined;
  /** The Switchboard's own address, or null when not known. */
  switchboardAddress?: string | null;
  actor: Actor;
  go: (route: Route) => void;
};

type Asking =
  | { kind: "TURN_DOWN"; item: GrantsNowItem }
  | { kind: "EXPLAIN"; item: GrantsNowItem };

/**
 * Now: the one thing to do first, then the rest. Overdue decisions stay at
 * the top and failed sources stay in view. The list is the subgraph's
 * `grantsNow`, which the daily reminder reads too.
 */
export function NowScreen({
  onAddCall,
  query,
  applications,
  calls,
  blocking,
  scan = null,
  companies,
  people,
  suggesting,
  hasVault = true,
  address,
  switchboardAddress = null,
  actor,
  go,
}: NowScreenProps) {
  const overview = useRef<HTMLDivElement>(null);
  const toast = usePHToast();
  const write = useDriveWrite();
  const [asking, setAsking] = useState<Asking>();

  const now = query.data?.grantsNow.now ?? "";
  const applicationStates = useMemo(
    () =>
      applications.map((document) => ({
        ...document.state.global,
        id: document.header.id,
      })),
    [applications],
  );
  // Requests the server lists only after an hour, read from the drive.
  const waiting = useMemo(
    () =>
      now === ""
        ? []
        : waitingRequests(
            {
              calls,
              applications: applicationStates,
              companies: companies.map((entry) => ({
                id: entry.company.header.id,
                name: entry.displayName,
                factsAskedAt: entry.company.state.global.factsAskedAt,
              })),
              evidence: companies.flatMap((entry) =>
                entry.evidence.map((file) => ({
                  ...file.state.global,
                  id: file.header.id,
                  companyId: entry.company.header.id,
                })),
              ),
              hasVault,
            },
            blocking,
            now,
          ),
    [calls, applicationStates, companies, hasVault, blocking, now],
  );
  const layout = useMemo(
    () =>
      query.data
        ? arrangeNow(
            query.data.grantsNow.items.filter(
              (item) => !shownAsStopped(item, waiting),
            ),
          )
        : undefined,
    [query.data, waiting],
  );
  const groups = layout && workGroups(layout);
  const stopped = stoppedGroups(waiting);
  const running = waiting.filter((request) => request.block === null);

  const wordsContext = useMemo<NowWordsContext>(
    () => ({
      personName: (who) =>
        people.find((person) => sameAddress(person.address, who))?.name ?? null,
      companyName: (id) =>
        companies.find((entry) => entry.company.header.id === id)
          ?.displayName ?? null,
    }),
    [people, companies],
  );

  const leadsContext = useMemo<LeadsContext>(
    () => ({
      application: (id) => {
        const found = applications.find((each) => each.header.id === id);
        return found ? { ...found.state.global, id } : undefined;
      },
      companyOfEvidence: (evidenceId) =>
        companies.find((entry) =>
          entry.evidence.some((file) => file.header.id === evidenceId),
        )?.company.header.id ?? null,
    }),
    [applications, companies],
  );

  /** Whether the signed-in person is on an application's list or may decide on it, and who may decide. */
  function decidersOf(applicationId: string | null) {
    const list =
      applications.find((each) => each.header.id === applicationId)?.state
        .global.people ?? [];
    return {
      listed: list.some((person) => sameAddress(person.address, address)),
      mine: list.some(
        (person) => person.mayDecide && sameAddress(person.address, address),
      ),
      names: list.filter((person) => person.mayDecide).map((p) => p.name),
    };
  }

  function lockOf(ask: Asking): string | undefined {
    if (!actor.signedIn) return strings.server.signIn;
    const { listed, mine, names } = decidersOf(ask.item.applicationId);
    // Explaining a missed deadline is open to anyone on the application's list.
    if (ask.kind === "EXPLAIN") {
      return listed ? undefined : strings.application.notListed;
    }
    if (mine) return undefined;
    return names.length > 0
      ? `${strings.errors.deciderOnly} (${names.join(", ")})`
      : strings.errors.deciderOnly;
  }

  async function save(ask: Asking, reason: string): Promise<string | null> {
    const applicationId = ask.item.applicationId;
    if (applicationId === null) return strings.errors.notSaved;
    const action =
      ask.kind === "TURN_DOWN"
        ? GrantApplication.actions.decide({
            go: false,
            reason,
            at: new Date().toISOString(),
            closedOn: todayAsDay(),
          })
        : GrantApplication.actions.explainMissed({ why: reason });
    const refusal = await dispatchTo(
      write,
      applicationId,
      [action],
      actor.signedIn,
    );
    if (refusal === null) {
      toast?.(
        ask.kind === "TURN_DOWN"
          ? strings.now.turnDownDone
          : strings.now.explainMissedDone,
        { type: "success" },
      );
      query.reload();
    }
    return refusal;
  }

  function renderDates(item: GrantsNowItem) {
    if (!item.dueAt) return null;
    const zoned =
      ZONED.includes(item.kind) ||
      (item.kind === "DEADLINE" && item.what === "CUT_OFF");
    if (zoned) {
      const info = deadlineInfo(
        { at: item.dueAt, timeKnown: item.timeKnown, timeZone: item.timeZone },
        { now },
      );
      return info ? <DeadlineDisplay deadline={info} compact /> : null;
    }
    const days = daysText(item.daysLeft);
    const late = item.daysLeft !== null && item.daysLeft < 0;
    const label =
      item.kind === "EVIDENCE_EXPIRING"
        ? formatDay(item.dueAt)
        : fill(strings.now.decisionDue, { day: formatDay(item.dueAt) });
    return (
      <div className="gm-row gm-wrap-row">
        <span className="gm-note">{label}</span>
        {days && (
          <span className="gm-badge" data-tone={late ? "red" : "amber"}>
            <Clock3 size={14} aria-hidden />
            {days}
          </span>
        )}
      </div>
    );
  }

  const needsCompany =
    !query.problem && !!layout && !layout.first && companies.length === 0;
  const setup = needsCompany;

  /** What a suggestion shows besides why it fits. */
  const factsOf = (item: GrantsNowItem) =>
    item.kind === "SUGGESTION" && now !== ""
      ? suggestionFacts(item, calls, applicationStates, now)
      : null;

  function renderItem(item: GrantsNowItem, first = false) {
    const words = describeNow(item, wordsContext);
    const facts = factsOf(item);
    const lastNo = <LastNoGo facts={facts} />;
    const callFacts = <CallFacts facts={facts} now={now} />;
    const route = leadsTo(item, leadsContext);
    const [tone, Icon] = KIND_LOOK[item.kind];
    const company =
      item.companyId === null ? null : wordsContext.companyName(item.companyId);
    const t = strings.now;
    const compact = !first;
    const source = item.kind === "SOURCE_FAILED";
    const retry = item.kind === "REQUEST_NOT_FINISHED";
    const problem =
      source && item.what && Object.hasOwn(sourceProblems, item.what)
        ? (item.what as SourceProblem)
        : null;
    const action =
      compact && Object.hasOwn(t.quickAction, item.kind)
        ? t.quickAction[item.kind as keyof typeof t.quickAction]
        : words.action;
    const label =
      retry && item.what && Object.hasOwn(t.retryTask, item.what)
        ? t.retryTask[item.what as keyof typeof t.retryTask]
        : words.label;
    const showCompany = company && companies.length > 1;
    const Heading = first ? "h2" : "h3";
    const actions = !source && (
      <div className="gm-actions">
        {item.kind === "SUGGESTION" && item.applicationId !== null && (
          <Button
            kind="quiet"
            aria-label={t.turnDownAction + " · " + words.title}
            onClick={() => setAsking({ kind: "TURN_DOWN", item })}
          >
            {t.turnDownAction}
          </Button>
        )}
        {item.kind === "MISSED_TO_EXPLAIN" && item.applicationId !== null && (
          <Button
            aria-label={
              (first ? t.explainMissedTitle : t.explain) + " · " + words.title
            }
            onClick={() => setAsking({ kind: "EXPLAIN", item })}
          >
            {first ? t.explainMissedTitle : t.explain}
          </Button>
        )}
        {route && (
          <Button
            kind={
              first
                ? "primary"
                : item.kind === "MISSED_TO_EXPLAIN" || retry
                  ? "quiet"
                  : "secondary"
            }
            aria-label={action + " · " + words.title}
            onClick={() => go(route)}
          >
            {action}
            <ChevronRight size={15} aria-hidden />
          </Button>
        )}
      </div>
    );
    const title = (
      <Heading tabIndex={-1} data-now-kind={item.kind}>
        {words.title}
      </Heading>
    );
    const maker = words.byModel && <MakerBadge value="MODEL" />;
    if (first)
      return (
        <Panel key={item.key} className="gm-stack-sm gm-now-first">
          <div className="gm-between">
            <span className="gm-badge" data-tone={tone}>
              <Icon size={14} aria-hidden />
              {t.oneThingFirst} · {words.label}
            </span>
            {showCompany && (
              <span className="gm-note">{fill(t.forCompany, { company })}</span>
            )}
          </div>
          {title}
          {lastNo}
          {maker}
          {words.text && <p>{words.text}</p>}
          {callFacts}
          {renderDates(item)}
          {item.kind === "UNDO" && <p className="gm-note">{t.noUndoHere}</p>}
          {actions}
        </Panel>
      );

    const dateOnly =
      item.kind === "EVIDENCE_EXPIRING" ||
      item.kind === "DECISION_OVERDUE" ||
      item.kind === "SUGGESTION" ||
      item.what === "DECIDE_BY" ||
      (item.kind === "MISSED_TO_EXPLAIN" && !item.timeKnown);
    const dateLabel =
      item.kind === "EVIDENCE_EXPIRING"
        ? item.what === "EXPIRED"
          ? t.expiredOn
          : t.fileExpires
        : item.kind === "MISSED_TO_EXPLAIN"
          ? t.missedOn
          : t.reviewDeadline;
    const detail =
      retry && label !== words.label
        ? item.at
          ? fill(t.words.askedAt, { at: formatDayTime(item.at) })
          : null
        : item.kind === "DECISION_OVERDUE"
          ? item.text
            ? suggestedBecause(item.text)
            : null
          : (item.kind === "EVIDENCE_EXPIRING" && item.what !== "EXPIRED") ||
              item.what === "DECIDE_BY"
            ? null
            : words.text;

    return (
      <article key={item.key} className="gm-queue-row">
        <div className="gm-row-copy">
          <div className="gm-row gm-wrap-row gm-task-meta">
            {source && problem ? (
              <SourceProblemBadge value={problem} />
            ) : (
              <span className="gm-task-kind" data-tone={tone}>
                <Icon size={14} aria-hidden />
                {label}
              </span>
            )}
            {maker}
            {showCompany && <span className="gm-note">{company}</span>}
          </div>
          {title}
          {lastNo}
          {detail && <p className="gm-note">{detail}</p>}
          {callFacts}
          {item.dueAt &&
            (dateOnly ? (
              <div className="gm-row gm-wrap-row gm-note">
                <span>
                  {dateLabel} {formatDay(item.dueAt)}
                </span>
                {item.daysLeft != null && (
                  <strong className="gm-days" data-late={item.daysLeft < 0}>
                    {daysText(item.daysLeft)}
                  </strong>
                )}
              </div>
            ) : (
              renderDates(item)
            ))}
          {item.kind === "UNDO" && <p className="gm-note">{t.noUndoHere}</p>}
        </div>
        {actions}
      </article>
    );
  }

  const items = query.data?.grantsNow.items ?? [];
  function shortcut(kind: GrantsNowKind) {
    return {
      count: items
        .filter((item) => item.kind === kind)
        .reduce(
          (sum, item) => sum + (kind === "QUESTION" ? (item.count ?? 1) : 1),
          0,
        ),
      open: () => {
        const el = overview.current?.querySelector<HTMLElement>(
          `.gm-now [data-now-kind="${kind}"]`,
        );
        el?.focus({ preventScroll: true });
        el?.scrollIntoView({ block: "center" });
      },
    };
  }
  const dates = items
    .filter(
      (item) =>
        item.dueAt &&
        (item.daysLeft ?? 0) >= 0 &&
        ["FUNDER_REQUEST", "DEADLINE", "EVIDENCE_EXPIRING"].includes(item.kind),
    )
    .sort((a, b) => Date.parse(a.dueAt!) - Date.parse(b.dueAt!))
    .flatMap((item) => {
      const route = leadsTo(item, leadsContext);
      if (!route) return [];
      const words = describeNow(item, wordsContext);
      const when =
        item.timeKnown === false ||
        item.kind === "EVIDENCE_EXPIRING" ||
        item.what === "DECIDE_BY"
          ? formatDay(item.dueAt)
          : localDeadline(item.dueAt!);
      return [
        {
          id: item.key,
          title: words.title,
          kind:
            item.kind === "FUNDER_REQUEST"
              ? strings.now.replyDue
              : item.kind === "EVIDENCE_EXPIRING"
                ? strings.now.expiry
                : item.what === "CUT_OFF"
                  ? strings.now.closing
                  : words.label,
          when,
          open: () => go(route),
        },
      ];
    });
  const asked = asking?.item;
  const askedTitle = asked ? describeNow(asked, wordsContext).title : "";

  return (
    <div ref={overview} className="gm-stack gm-now gm-overview">
      <div className="gm-between ds-title">
        <div>
          <h1 tabIndex={-1}>{strings.now.title}</h1>
          <p className="gm-note">
            {setup
              ? strings.firstRun.title
              : now
                ? formatDayHere(now)
                : strings.now.subtitle}
          </p>
        </div>
      </div>

      {layout && !query.problem && calls.length === 0 && (
        <div className="gm-actions">
          <Button
            kind="primary"
            onClick={onAddCall}
            disabled={companies.length === 0}
            title={
              companies.length === 0 ? strings.now.addCall.noCompany : undefined
            }
          >
            {strings.shell.addCall}
          </Button>
          <Button
            onClick={() => go({ screen: "settings", section: "sources" })}
          >
            {strings.now.chooseSources}
          </Button>
        </div>
      )}
      {setup && <SetupProgress current="company" hasCompany={false} />}
      {query.problem && (
        <ServerNotice problem={query.problem} onRetry={query.reload} />
      )}
      {query.problem && layout && (
        <p className="gm-note">{strings.now.showingOlder}</p>
      )}
      {!layout && query.loading && (
        <p className="gm-note" role="status">
          {strings.now.loading}
        </p>
      )}

      {layout && (
        <>
          {!setup && !query.problem && (
            <OverviewTotals
              applications={{
                count: countOpen(
                  applications.map((a) => ({
                    id: a.header.id,
                    stage: a.state.global.stage,
                  })),
                ),
                open: () => go({ screen: "applications" }),
              }}
              overdue={shortcut("DECISION_OVERDUE")}
              requests={shortcut("FUNDER_REQUEST")}
              questions={shortcut("QUESTION")}
            />
          )}
          <OverviewFocus
            dates={dates}
            aside={
              <>
                {!setup && !query.problem && (
                  <PowerBdLeadsCard
                    onOpenCall={(callId) =>
                      go({ screen: "call", callId, applicationId: null })
                    }
                  />
                )}

                {layout.watchNotRun && (
                  <Callout
                    tone="amber"
                    role="status"
                    icon={<Clock3 size={18} aria-hidden />}
                    title={strings.now.kinds.WATCH_NOT_RUN}
                    action={
                      calls.length > 0 && (
                        <Button
                          onClick={() =>
                            go({ screen: "settings", section: "sources" })
                          }
                        >
                          {strings.now.openSettingsAction}
                        </Button>
                      )
                    }
                  >
                    {watchText(layout.watchNotRun)}
                  </Callout>
                )}

                {layout.aiLimit && (
                  <Callout
                    tone="amber"
                    icon={<Euro size={18} aria-hidden />}
                    title={strings.now.aiLimitTitle}
                    action={
                      <Button
                        onClick={() =>
                          go({ screen: "settings", section: "ai" })
                        }
                      >
                        {strings.now.openSettingsAction}
                      </Button>
                    }
                  >
                    {strings.now.aiLimitNote}
                  </Callout>
                )}

                <ServerIdentityWarning
                  people={people}
                  switchboardAddress={switchboardAddress}
                  onOpenSettings={() => go({ screen: "settings" })}
                />

                {groups && (
                  <QueueGroup
                    title={strings.now.retries}
                    count={groups.retries.length}
                  >
                    {groups.retries.map((item) => renderItem(item))}
                  </QueueGroup>
                )}
                <QueueGroup
                  title={strings.now.sourceIssues}
                  count={layout.failedSources.length}
                  action={
                    <Button
                      kind="quiet"
                      onClick={() =>
                        go({ screen: "settings", section: "sources" })
                      }
                    >
                      {strings.now.settingsLink}
                    </Button>
                  }
                >
                  {layout.failedSources.map((item) => renderItem(item))}
                </QueueGroup>
              </>
            }
          >
            {layout.blocking.map((item) => {
              const words = describeNow(item, wordsContext);
              const [tone, Icon] = KIND_LOOK[item.kind];
              // The requests this stops are listed under it, not apart.
              const stops = stopped.find(
                (group) => group.key === `item:${item.key}`,
              );
              return (
                <Callout
                  key={item.key}
                  tone={tone}
                  role={tone === "red" ? "alert" : "status"}
                  icon={<Icon size={18} aria-hidden />}
                  title={words.label}
                >
                  {stops ? (
                    <>
                      <p>{words.text}</p>
                      <p>{strings.now.waitingOnThis}</p>
                      <WaitingList requests={stops.requests} go={go} />
                    </>
                  ) : (
                    words.text
                  )}
                </Callout>
              );
            })}
            <StoppedRequests
              groups={stopped.filter(
                (group) =>
                  !layout.blocking.some(
                    (item) => group.key === `item:${item.key}`,
                  ),
              )}
              go={go}
            />
            {layout.first ? (
              renderItem(layout.first, true)
            ) : needsCompany ? (
              <Panel className="gm-stack">
                <h2>{strings.firstRun.companyTitle}</h2>
                <p>{strings.firstRun.companyNote}</p>
                <div>
                  <Button
                    kind="primary"
                    onClick={() => go({ screen: "company", companyId: null })}
                  >
                    {strings.firstRun.companyAction}
                    <ChevronRight size={16} aria-hidden />
                  </Button>
                </div>
              </Panel>
            ) : (
              !query.problem &&
              layout.count === 0 &&
              stopped.length === 0 && (
                <Callout
                  tone="green"
                  icon={<CircleCheck size={18} aria-hidden />}
                  title={strings.now.nothingFirstTitle}
                >
                  {running.length > 0
                    ? strings.now.nothingWorkingBody
                    : strings.now.nothingFirstBody}
                </Callout>
              )
            )}

            {groups && (
              <>
                <QueueGroup
                  title={strings.now.decisions}
                  count={groups.decisions.length}
                >
                  {groups.decisions.map((item) => renderItem(item))}
                </QueueGroup>
                <QueueGroup
                  title={strings.now.followUp}
                  count={groups.followUp.length}
                >
                  {groups.followUp.map((item) => renderItem(item))}
                </QueueGroup>
              </>
            )}
            <InProgress requests={running} go={go} />
          </OverviewFocus>
          {!setup &&
            !query.problem &&
            (!suggesting || !layout.failedSources.length || scan) && (
              <footer className="gm-between gm-now-footer">
                <div className="gm-note">
                  {!suggesting && (
                    <p>
                      {fill(strings.now.suggestionsOff, {
                        section: strings.settings.aiSection,
                      })}
                    </p>
                  )}
                  {nothingFits({
                    suggesting,
                    scan,
                    items,
                    blocking,
                    stopped: stopped.length,
                  }) && <p>{strings.now.nothingFits}</p>}
                  {scan && <p>{scanText(scan)}</p>}
                  {!layout.failedSources.length && (
                    <p>{strings.now.noFailedSources}</p>
                  )}
                </div>
                <Button
                  kind="quiet"
                  onClick={() =>
                    go({
                      screen: "settings",
                      section: suggesting ? "sources" : "ai",
                    })
                  }
                >
                  {strings.now.openSettingsAction}
                </Button>
              </footer>
            )}
        </>
      )}

      {asking && (
        <ReasonDialog
          title={
            asking.kind === "TURN_DOWN"
              ? strings.now.turnDownTitle
              : strings.now.explainMissedTitle
          }
          about={askedTitle}
          prompt={
            asking.kind === "TURN_DOWN"
              ? strings.now.turnDownPrompt
              : strings.now.explainMissedPrompt
          }
          note={
            asking.kind === "TURN_DOWN"
              ? strings.now.turnDownNote
              : strings.now.explainMissedNote
          }
          action={
            asking.kind === "TURN_DOWN"
              ? strings.now.turnDownAction
              : strings.now.explainMissedAction
          }
          locked={lockOf(asking)}
          save={(reason) => save(asking, reason)}
          close={() => setAsking(undefined)}
        />
      )}
    </div>
  );
}
