import { useEffect, useMemo, useRef, useState } from "react";
import {
  useRenownAuth,
  RenownAuthButton,
} from "@powerhousedao/reactor-browser";
import { GrantApplication } from "document-models/grant-application";
import { GrantCompany } from "document-models/grant-company";
import { GrantEvidence } from "document-models/grant-evidence";
import { GrantSettings } from "document-models/grant-settings";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  FileText,
  Mail,
  RefreshCw,
  ShieldOff,
  Sparkles,
  Trash2,
  OctagonAlert,
  TriangleAlert,
} from "lucide-react";
import { checkApplication } from "../../kit/rules/index.js";
import { openRequests } from "../../lib/application/after.js";
import {
  aiOffered,
  banNotCopied,
  banRemoves,
  hasAiText,
  shownAiRule,
} from "../../lib/application/ai.js";
import {
  askedItems,
  changesSince,
  readCall,
} from "../../lib/application/call.js";
import { checkInput } from "../../lib/application/checks.js";
import type { EvidenceEntry } from "../../lib/application/checks.js";
import {
  deadlineInfo,
  deadlinePassed,
} from "../../lib/application/deadline.js";
import { nextThing } from "../../lib/application/rows.js";
import { writeBackStatus } from "../../lib/application/write-back-status.js";
import type { NextThing } from "../../lib/application/rows.js";
import {
  actorOf,
  allowed,
  deciderNames,
  stageSteps,
  stepDay,
} from "../../lib/application/stages.js";
import { fill } from "../../lib/application/text.js";
import type {
  ApplicationAction,
  ApplicationDocument,
  ApplicationState,
  CallView,
} from "../../lib/application/types.js";
import { groupDriveCompanies, primaryFactForKey } from "../../lib/companies.js";
import {
  formatDay,
  formatDayHere,
  formatDayTime,
  requestState,
} from "../../lib/dates.js";
import {
  GRANTS_CALL_QUERY,
  GRANTS_LESSONS_QUERY,
} from "../../lib/grants-types.js";
import type {
  GrantsCallData,
  GrantsLessonsData,
} from "../../lib/grants-types.js";
import { useGrantsQuery } from "../../lib/use-grants.js";
import type { CallFocus } from "../../lib/routes.js";
import {
  AiRuleBanner,
  AiRuleBadge,
  Button,
  Callout,
  DeadlineDisplay,
  Dialog,
  Panel,
  RoleBadge,
  StageBadge,
  StageTracker,
} from "../../ui/components.js";
import type { ExpandableTableHandle } from "../../ui/ExpandableTable.js";
import { strings } from "../../ui/strings.js";
import {
  useDriveDocuments,
  useDriveNodes,
  useDriveWrite,
  useEditorRecord,
  useHeldCall,
} from "../data/driveData.js";
import { AfterPanel, SubmissionActions } from "./AfterPanel.js";
import { WriteBackPanel } from "./WriteBackPanel.js";
import { ApplicationSections } from "./ApplicationSections.js";
import { AiUses } from "./AiUses.js";
import { BriefPanel } from "./BriefPanel.js";
import type { EarlierBrief } from "./BriefPanel.js";
import { BudgetPanel } from "./BudgetPanel.js";
import { ChecksPanel } from "./ChecksPanel.js";
import {
  blockedBy,
  NOTHING_BLOCKS,
  type Blocking,
} from "../../lib/call/requests.js";
import { blockText } from "../../lib/now/wording.js";
import type { ScreenContext } from "./context.js";
import { itemLine, signerName } from "./labels.js";
import { PackagePanel } from "./PackagePanel.js";
import { MissedPanel } from "./MissedPanel.js";
import { CallWords, Problem, WhyOff, jumpTo, offText } from "./parts.js";
import { RowsSection } from "./RowsSection.js";
import { usePackages } from "./use-packages.js";
import { useRun } from "./use-run.js";

const t = strings.application;

/** How often the clock of the screen moves, for days left and "didn't finish". */
const CLOCK_MS = 60_000;
/** How often the call is asked for again, so a change to it shows without a reload. */
const CALL_REFRESH_MS = 120_000;
/** The settings keep nothing from models until they are read. */
const NOTHING_KEPT: readonly never[] = [];

type Props = {
  driveId: string;
  applicationId: string;
  /** Opens the call, on the part named: the decision, or the part of the call a blocking finding rests on. */
  onOpenCall: (
    callId: string,
    applicationId: string,
    focus?: CallFocus,
  ) => void;
  onBack: () => void;
  /** What can stop the jobs, from Now: the update to the latest call may never run. */
  blocking?: Blocking;
};

/**
 * One application: its stages, the brief, a row for each thing to send,
 * the budget, the checks, the package and what came after. The application
 * is read from the company's drive, and its call from the server.
 */
export function ApplicationScreen(props: Props) {
  const documents = useDriveDocuments();
  const found = (documents ?? [])
    .filter(GrantApplication.utils.isDocumentOfType)
    .find((each) => each.header.id === props.applicationId);

  if (found === undefined) {
    return (
      <div className="gm-stack gm-application">
        <div className="ds-title">
          <h1 tabIndex={-1}>{t.title}</h1>
        </div>
        <Panel className="gm-stack-sm">
          <p className="gm-note" role="status">
            {documents === undefined ? t.loading : t.notInDrive}
          </p>
          <div className="gm-actions">
            <Button onClick={props.onBack}>
              <ArrowLeft size={15} aria-hidden />
              {strings.common.back}
            </Button>
          </div>
        </Panel>
      </div>
    );
  }
  return <ApplicationView key={found.header.id} {...props} document={found} />;
}

function ApplicationView({
  driveId,
  applicationId,
  onOpenCall,
  onBack,
  blocking = NOTHING_BLOCKS,
  document,
}: Props & { document: ApplicationDocument }) {
  const [live] = useEditorRecord<ApplicationDocument, ApplicationAction>(
    document,
  );
  const state = live.state.global;
  const documents = useDriveDocuments();
  const nodes = useDriveNodes();
  const auth = useRenownAuth();
  const signedIn = Boolean(auth.address);
  const { run, busy } = useRun(applicationId, signedIn);

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);
  const now = useMemo(() => new Date(nowMs).toISOString(), [nowMs]);

  const callId = state.callId ?? null;
  // The open drive holds its calls, up to date. Only one it does not hold is asked for.
  const heldCall = useHeldCall(callId);
  const callQuery = useGrantsQuery<GrantsCallData>(
    GRANTS_CALL_QUERY,
    { driveId, callId: callId ?? "" },
    {
      skip: callId === null || heldCall !== undefined,
      refreshMs: CALL_REFRESH_MS,
    },
  );
  const answered = callQuery.data?.grantsCall ?? null;
  const served = useMemo(
    () =>
      callId !== null && heldCall !== undefined
        ? { id: callId, state: heldCall }
        : answered,
    [callId, heldCall, answered],
  );
  const call = useMemo(
    () => (served === null ? null : readCall(served.id, served.state)),
    [served],
  );

  const funder = call?.funder ?? null;
  const lessonsQuery = useGrantsQuery<GrantsLessonsData>(
    GRANTS_LESSONS_QUERY,
    { driveId, funder: funder ?? "" },
    { skip: funder === null },
  );
  const lessons = useMemo(
    () => lessonsQuery.data?.grantsLessons ?? [],
    [lessonsQuery.data],
  );

  const drive = useMemo(() => {
    const all = documents ?? [];
    const evidenceDocs = all.filter(GrantEvidence.utils.isDocumentOfType);
    const companies = groupDriveCompanies(
      nodes ?? [],
      all.filter(GrantCompany.utils.isDocumentOfType),
      evidenceDocs,
    );
    const entry = (each: (typeof evidenceDocs)[number]): EvidenceEntry => ({
      id: each.header.id,
      state: each.state.global,
    });
    const ours = companies.find(
      (each) => each.company.header.id === state.companyId,
    );
    const settings =
      all.find(GrantSettings.utils.isDocumentOfType)?.state.global ?? null;
    const earlierBriefs: EarlierBrief[] = all
      .filter(GrantApplication.utils.isDocumentOfType)
      .flatMap((each) => {
        const brief = each.state.global.brief;
        return each.header.id === applicationId || brief == null
          ? []
          : [{ applicationId: each.header.id, brief }];
      });
    return {
      evidence: evidenceDocs.map(entry),
      companyEvidence: (ours?.evidence ?? []).map(entry),
      companyName: ours?.displayName ?? null,
      company:
        ours === undefined
          ? null
          : {
              signers: ours.company.state.global.signers,
              awards: ours.company.state.global.awards,
              size:
                primaryFactForKey(ours.company.state.global.facts, "SIZE")
                  ?.value ?? null,
            },
      people: settings?.people ?? [],
      // A write-back goes only to the vault the settings name (ADR 0043).
      hasVault: settings?.vaultDriveId != null,
      keptFromModels: settings?.keptFromModels ?? NOTHING_KEPT,
      earlierBriefs,
    };
  }, [documents, nodes, state.companyId, applicationId]);

  const actor = actorOf(state.people, auth.address);
  const may = useMemo(() => allowed(state, actor), [state, actor]);
  // "Go to item" and a request's items open an item through its table.
  const rowsTable = useRef<ExpandableTableHandle>(null);
  const aiRule = shownAiRule(state, call);
  const offered = aiOffered(state, call);
  const items = useMemo(() => askedItems(state, call), [state, call]);
  const liveFindings = useMemo(
    () =>
      call === null
        ? null
        : checkApplication(
            checkInput(state, call, drive.evidence, drive.company, now),
          ),
    [state, call, drive.evidence, drive.company, now],
  );

  const ctx: ScreenContext = {
    driveId,
    applicationId,
    state,
    call,
    items,
    evidence: drive.evidence,
    companyEvidence: drive.companyEvidence,
    company: drive.company,
    people: drive.people,
    actor,
    signedIn,
    allowed: may,
    aiRule,
    aiOffered: offered,
    liveFindings,
    lessons,
    now,
    blocking,
    run,
    busy,
    openCall:
      callId === null
        ? null
        : (focus) => onOpenCall(callId, applicationId, focus),
    showRow: (rowId) => {
      if (rowsTable.current?.reveal(rowId) !== true) {
        jumpTo(`gm-app-row-${rowId}`);
      }
    },
  };
  const packages = usePackages(ctx);

  const stage = state.stage;
  const started = stage !== "CONSIDERING" && stage !== "NO_GO";
  // The call's own title first, as the Applications list does: the document
  // is named after the file or the link until the call has been read.
  const title = call?.title?.trim() || document.header.name.trim() || t.title;
  const steps = stageSteps(state, document.header.createdAtUtcIso).map(
    (each) => ({
      stage: each.stage,
      date:
        each.at !== null
          ? formatDay(stepDay(each.at))
          : each.due !== null
            ? fill(t.stageDue, { day: formatDay(stepDay(each.due)) })
            : undefined,
    }),
  );
  const decision =
    state.result == null
      ? undefined
      : state.result.funded
        ? ("funded" as const)
        : ("not_funded" as const);
  const showRows = started || state.rows.length > 0;
  const showPackage = showRows || state.packages.length > 0;
  const showChecks =
    stage === "PREPARING" ||
    stage === "ANSWERING" ||
    stage === "MISSED" ||
    state.findings.length > 0;
  const showAfter =
    stage === "SUBMITTED" ||
    stage === "ANSWERING" ||
    stage === "DECIDED" ||
    state.requests.length > 0 ||
    (stage === "WITHDRAWN" && state.submission != null);
  // A lesson can be kept in every stage: one that closed early shows its lessons alone.
  const showLessonsOnly =
    !showAfter &&
    (stage === "NO_GO" ||
      stage === "MISSED" ||
      stage === "WITHDRAWN" ||
      state.lessons.length > 0);

  const tracker = (
    <StageTracker
      steps={steps}
      current={stage}
      role={state.role}
      decision={decision}
    />
  );
  const next = nextThing(state, items, { aiOffered: offered });
  const requests = openRequests(state);
  const nextItem =
    "rowId" in next
      ? items.find((item) => item.row.id === next.rowId)
      : undefined;
  // The side menu names the write-back only where its panel shows.
  const writeBack =
    stage === "DECIDED" || state.writeBack != null
      ? writeBackStatus(state, drive.hasVault, now).kind
      : "HIDDEN";
  const sections = {
    writeBack: writeBack === "HIDDEN" ? null : writeBack,
    showRows,
    showChecks,
    showPackage,
    showAfter,
    showLessonsOnly,
  };

  return (
    <div className="gm-stack gm-application">
      <header className="gm-stack-sm">
        <div className="gm-between">
          <Button kind="quiet" onClick={onBack}>
            <ArrowLeft size={15} aria-hidden />
            {strings.common.back}
          </Button>
          {callId !== null && (
            <Button onClick={() => onOpenCall(callId, applicationId)}>
              <FileText size={15} aria-hidden />
              {t.openCall}
            </Button>
          )}
        </div>
        <div className="gm-app-title">
          <div className="ds-title">
            <h1 tabIndex={-1}>{title}</h1>
            <p className="gm-note">
              {[call?.funder, call?.programme, drive.companyName]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {(stage === "CONSIDERING" || stage === "PREPARING") && (
            <DeadlineDisplay deadline={deadlineInfo(state.cutOff, now)} />
          )}
        </div>

        <div className="gm-app-timeline">{tracker}</div>
        <div className="gm-app-meta">
          <details className="gm-app-history gm-app-details">
            <summary>
              <StageBadge value={stage} role={state.role} decision={decision} />
              {t.stagesHeading}
              <ChevronDown aria-hidden />
            </summary>
            {tracker}
          </details>
          <div className="gm-row gm-wrap-row gm-app-role">
            <RoleBadge value={state.role} />
            {state.role === "PARTNER" && state.leadName != null && (
              <span className="gm-note">
                {t.partnerLeadNote}: {state.leadName}
              </span>
            )}
            {state.role === "PARTNER" && started && (
              <span className="gm-note">
                {fill(t.partnerNote, {
                  lead: state.leadName ?? t.partnerLeadUnknown,
                })}
              </span>
            )}
          </div>
          <details className="gm-app-details gm-app-policy">
            <summary>
              <AiRuleBadge value={aiRule} />
              {t.aiDetails}
              <ChevronDown aria-hidden />
            </summary>
            <div className="gm-stack-sm">
              {aiRule !== "BANNED" && <AiRuleBanner rule={aiRule} />}
              {call?.aiRule?.source != null && (
                <>
                  <strong>{t.aiFunderWords}</strong>
                  <CallWords call={call} quote={call.aiRule.source} />
                </>
              )}
              <p className="gm-note">
                {fill(t.aiWhoMayChange, {
                  names: deciderNames(state.people).join(", ") || t.why.nobody,
                })}
              </p>
              <AiUses ctx={ctx} />
            </div>
          </details>
        </div>
      </header>

      {aiRule === "BANNED" && <AiRuleBanner rule={aiRule} />}
      {banNotCopied(state, call) && <ApplyBan ctx={ctx} />}
      {!signedIn && (
        <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
          {strings.common.signInNotice}
          <RenownAuthButton />
        </Callout>
      )}
      {actor === "NOT_LISTED" && (
        <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
          {t.notListed}
        </Callout>
      )}

      <CallNotice
        callId={callId}
        loading={callQuery.loading}
        problem={callQuery.problem?.message ?? null}
        missing={!callQuery.loading && callId !== null && served === null}
        unreadable={served !== null && call === null}
        reload={callQuery.reload}
      />

      <Waiting ctx={ctx} />
      {stage === "PREPARING" && deadlinePassed(state.cutOff, now) && (
        <Callout
          tone="red"
          role="alert"
          icon={<TriangleAlert size={18} aria-hidden />}
        >
          {t.deadlinePassed}
        </Callout>
      )}
      {stage === "NO_GO" && state.decision != null && (
        <Callout tone="slate" title={t.noGoTitle}>
          {fill(t.decisionBy, {
            reason: state.decision.reason,
            by: signerName(state.people, state.decision.by),
            at: formatDayTime(state.decision.at),
          })}
        </Callout>
      )}
      {stage === "CONSIDERING" && state.suggestion != null && (
        <Callout
          tone="purple"
          icon={<Sparkles size={18} aria-hidden />}
          title={strings.applications.suggested}
        >
          {fill(strings.applications.suggestedBecause, {
            because: state.suggestion.because,
          })}
        </Callout>
      )}
      {stage === "WITHDRAWN" && (
        <Callout tone="slate" title={t.withdrawnTitle}>
          {fill(t.withdrawnOn, { day: formatDayHere(state.closedOn) })}
        </Callout>
      )}
      {requests.map((request) => (
        <Callout
          key={request.id}
          tone="amber"
          icon={<Mail size={18} aria-hidden />}
          title={t.requestOpenTitle}
          action={
            // The primary action already makes this jump when answering a single request.
            next.kind === "ANSWER_REQUEST" &&
            requests.length === 1 ? undefined : (
              <Button onClick={() => jumpTo("gm-app-after")}>
                {t.goThere}
                <ArrowRight size={15} aria-hidden />
              </Button>
            )
          }
        >
          <DeadlineDisplay
            compact
            deadline={deadlineInfo(
              {
                at: request.dueAt,
                timeKnown: true,
                timeZone: request.timeZone,
              },
              now,
            )}
          />
        </Callout>
      ))}

      <div className="gm-app-layout">
        <aside className="gm-stack-sm gm-app-guide">
          <NextStep
            ctx={ctx}
            next={next}
            item={nextItem && itemLine(nextItem)}
            showRow={ctx.showRow}
            openCall={
              callId === null
                ? null
                : () => onOpenCall(callId, applicationId, "decision")
            }
          />
          <ApplicationSections state={state} {...sections} />
        </aside>

        <div className="gm-stack gm-app-work">
          {stage === "MISSED" && <MissedPanel ctx={ctx} />}
          <BriefPanel ctx={ctx} earlierBriefs={drive.earlierBriefs} />
          {showRows && <RowsSection ctx={ctx} table={rowsTable} />}
          {showRows && <BudgetPanel ctx={ctx} />}
          {showChecks && <ChecksPanel ctx={ctx} packages={packages} />}
          {showPackage && <PackagePanel ctx={ctx} packages={packages} />}
          {showAfter && <AfterPanel ctx={ctx} />}
          {writeBack !== "HIDDEN" ? (
            <WriteBackPanel
              ctx={ctx}
              hasVault={drive.hasVault}
              companyName={drive.companyName}
              keptFromModels={drive.keptFromModels}
            />
          ) : null}
          {showLessonsOnly && <AfterPanel ctx={ctx} lessonsOnly />}
          {(stage === "CONSIDERING" || stage === "NO_GO") && (
            <DeleteApplication ctx={ctx} title={title} onDeleted={onBack} />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Deleting an application started by mistake. Only before the work starts,
 * and only by a decider: the screen checks, because deleting is the drive's
 * and no reducer sees it.
 */
function DeleteApplication({
  ctx,
  title,
  onDeleted,
}: {
  ctx: ScreenContext;
  title: string;
  onDeleted: () => void;
}) {
  const write = useDriveWrite();
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const off = offText(ctx.allowed.deleteApplication, "row", ctx.state.people);
  const why =
    ctx.allowed.deleteApplication === "STAGE" ? t.deleteWhyStage : off;

  async function remove() {
    setProblem(null);
    setDeleting(true);
    try {
      await write.remove(ctx.applicationId);
      setAsking(false);
      onDeleted();
    } catch (error) {
      setProblem(
        fill(t.deleteFailed, {
          why: error instanceof Error ? error.message : String(error),
        }),
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="gm-stack-sm">
      <div className="gm-actions">
        <Button
          kind="danger"
          disabled={why !== "" || ctx.busy}
          onClick={() => setAsking(true)}
        >
          <Trash2 size={15} aria-hidden />
          {t.deleteApplication}
        </Button>
      </div>
      <WhyOff text={why} />
      {asking && (
        <Dialog title={t.deleteTitle} close={() => setAsking(false)}>
          <div className="gm-stack">
            <p>{fill(t.deleteBody, { title })}</p>
            <p className="gm-note">{t.deleteNote}</p>
            <Problem message={problem} />
            <div className="gm-actions">
              <Button onClick={() => setAsking(false)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="danger"
                disabled={deleting}
                onClick={() => void remove()}
              >
                <Trash2 size={15} aria-hidden />
                {deleting ? t.deleting : t.deleteApplication}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** Says when the call isn't there to read: still loading, a problem, or gone. */
function CallNotice({
  callId,
  loading,
  problem,
  missing,
  unreadable,
  reload,
}: {
  callId: string | null;
  loading: boolean;
  problem: string | null;
  missing: boolean;
  unreadable: boolean;
  reload: () => void;
}) {
  if (callId === null) {
    return <Callout tone="amber">{t.callNone}</Callout>;
  }
  if (problem !== null) {
    return (
      <Callout
        tone="red"
        role="alert"
        title={t.callProblem}
        action={<Button onClick={reload}>{strings.common.tryAgain}</Button>}
      >
        {problem}
      </Callout>
    );
  }
  if (missing || unreadable) {
    return (
      <Callout
        tone="amber"
        action={<Button onClick={reload}>{strings.common.tryAgain}</Button>}
      >
        {t.callMissing}
      </Callout>
    );
  }
  if (loading) {
    return (
      <p className="gm-note" role="status">
        {t.callLoading}
      </p>
    );
  }
  return null;
}

/** The funder bans AI in the call and the application has not taken the ban over yet. */
function ApplyBan({ ctx }: { ctx: ScreenContext }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const removes = banRemoves(ctx.state);
  const lines = [
    [t.banRemovesStatements, removes.statements],
    [t.banRemovesQuestions, removes.questions],
    [t.banRemovesJudgements, removes.judgements],
    [t.banRemovesFindings, removes.findings],
  ] as const;
  async function apply() {
    setProblem(null);
    const sent = await ctx.run(
      GrantApplication.actions.setAiRule({ rule: "BANNED" }),
    );
    if (sent.ok) setAsking(false);
    else setProblem(sent.message);
  }
  return (
    <>
      <Callout
        tone="red"
        role="alert"
        icon={<ShieldOff size={18} aria-hidden />}
        title={t.banNotCopiedTitle}
        action={
          <Button
            kind="danger"
            disabled={ctx.busy}
            onClick={() =>
              // Nothing to remove: the ban only closes what isn't used.
              hasAiText(ctx.state) ? setAsking(true) : void apply()
            }
          >
            {t.banApply}
          </Button>
        }
      >
        {hasAiText(ctx.state) ? t.banNotCopiedRemoves : t.banNotCopiedBody}
      </Callout>
      {!asking && <Problem message={problem} />}
      {asking && (
        <Dialog title={t.banConfirmTitle} close={() => setAsking(false)}>
          <div className="gm-stack">
            <p>{t.banConfirmBody}</p>
            <ul className="gm-app-list">
              {lines
                .filter(([, count]) => count > 0)
                .map(([text, count]) => (
                  <li key={text}>{fill(text, { count })}</li>
                ))}
            </ul>
            <p className="gm-note">{t.banConfirmAfter}</p>
            <Problem message={problem} />
            <div className="gm-actions">
              <Button onClick={() => setAsking(false)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="danger"
                disabled={ctx.busy}
                onClick={() => void apply()}
              >
                {t.banApply}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Which items and conditions of the call changed since the application was matched, or that some may have. */
function CallChanges({
  ours,
  call,
  state,
}: {
  ours: number;
  call: CallView;
  state: ApplicationState;
}) {
  const items = changesSince(call, state);
  if (items.length === 0) {
    return <>{fill(t.callChanged, { ours, theirs: call.version })}</>;
  }
  return (
    <div className="gm-stack-sm">
      <span>{fill(t.callChangedItems, { ours, theirs: call.version })}</span>
      <ul className="gm-plain-list">
        {items.map((item) => (
          <li key={`${item.kind}-${item.how}-${item.number}`}>
            {fill(
              (item.kind === "CONDITION"
                ? t.callConditionChange
                : t.callItemChange)[item.how],
              {
                number: item.number,
                text:
                  item.text.length > 90
                    ? `${item.text.slice(0, 89)}…`
                    : item.text,
              },
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A refresh that runs, one that can't or didn't finish, and a call that changed since the rows were matched. */
export function Waiting({ ctx }: { ctx: ScreenContext }) {
  const { state, call } = ctx;
  const [problem, setProblem] = useState<string | null>(null);
  const refreshing = requestState(state.refreshAskedAt, Date.parse(ctx.now));
  const blocked = blockedBy("REFRESH", ctx.blocking);
  const open =
    state.stage === "CONSIDERING" ||
    state.stage === "PREPARING" ||
    state.stage === "SUBMITTED" ||
    state.stage === "ANSWERING";
  const changed = call !== null && call.version > state.callVersion;
  // Matching the call again works only while the application follows its call.
  const follows = state.stage === "CONSIDERING" || state.stage === "PREPARING";
  const sent = state.stage === "SUBMITTED" || state.stage === "ANSWERING";

  async function refresh() {
    setProblem(null);
    const sent = await ctx.run(
      GrantApplication.actions.requestRefresh({
        at: new Date().toISOString(),
      }),
    );
    if (!sent.ok) setProblem(sent.message);
  }

  const again = (label: string) => (
    <Button disabled={ctx.busy} onClick={() => void refresh()}>
      <RefreshCw size={15} aria-hidden />
      {label}
    </Button>
  );

  return (
    <>
      {refreshing !== "NONE" && blocked && (
        <Callout
          tone="red"
          role="alert"
          icon={<OctagonAlert size={18} aria-hidden />}
          title={strings.call.requestBlocked.REFRESH}
        >
          {blockText(blocked)}
        </Callout>
      )}
      {refreshing === "WAITING" && !blocked && (
        <Callout
          tone="blue"
          role="status"
          icon={<RefreshCw size={18} aria-hidden />}
        >
          {t.refreshWorking}
        </Callout>
      )}
      {refreshing === "LATE" && !blocked && (
        <Callout
          tone="amber"
          icon={<RefreshCw size={18} aria-hidden />}
          action={open ? again(strings.common.tryAgain) : undefined}
        >
          {t.refreshDidNotFinish}
        </Callout>
      )}
      {refreshing === "NONE" && changed && follows && (
        <Callout
          tone="amber"
          icon={<TriangleAlert size={18} aria-hidden />}
          title={t.callChangedTitle}
          action={again(t.callMatchAgain)}
        >
          <CallChanges ours={state.callVersion} call={call} state={state} />
        </Callout>
      )}
      {refreshing === "NONE" && changed && sent && (
        <Callout
          tone="slate"
          icon={<TriangleAlert size={18} aria-hidden />}
          title={t.callChangedTitle}
        >
          {fill(t.callChangedAfterSubmit, {
            ours: state.callVersion,
            theirs: call.version,
          })}
        </Callout>
      )}
      <Problem message={problem} />
    </>
  );
}

const NEXT_TEXT: Record<NextThing["kind"], string> = {
  DECIDE: t.next.decide,
  WRITE_BRIEF: t.next.writeBrief,
  CONFIRM_BRIEF: t.next.confirmBrief,
  ANSWER_QUESTION: t.next.answerQuestion,
  WRITE_ROW: t.next.writeRow,
  CONFIRM_ROW: t.next.confirmRow,
  FIX_BLOCKER: t.next.fixBlocker,
  BUILD_PACKAGE: t.next.buildPackage,
  RECORD_SUBMISSION: t.next.recordSubmission,
  ANSWER_REQUEST: t.next.answerRequest,
  CONFIRM_PROPOSED_RESULT: t.next.proposedResult,
  WAIT_FOR_RESULT: t.next.waitForResult,
  SET_KEEP_FILES: t.next.keepFiles,
  EXPLAIN_MISSED: t.next.explainMissed,
  NOTHING: "",
};

/** Where on the screen the next thing is. Null when there is nowhere to go. */
function placeOf(
  next: NextThing,
): { id: string; label: string; rowId?: string } | null {
  const label = t.nextAction;
  switch (next.kind) {
    case "WRITE_BRIEF":
    case "CONFIRM_BRIEF":
      return { id: "gm-app-brief", label: label.brief };
    case "ANSWER_QUESTION":
    case "WRITE_ROW":
    case "CONFIRM_ROW":
    case "FIX_BLOCKER":
      return next.rowId === null
        ? { id: "gm-app-checks", label: label.checks }
        : {
            id: `gm-app-row-${next.rowId}`,
            label: label.item,
            rowId: next.rowId,
          };
    case "BUILD_PACKAGE":
    case "RECORD_SUBMISSION":
      return { id: "gm-app-package", label: label.package };
    case "ANSWER_REQUEST":
      return { id: "gm-app-after", label: label.request };
    case "CONFIRM_PROPOSED_RESULT":
    case "SET_KEEP_FILES":
      return { id: "gm-app-after", label: label.result };
    case "EXPLAIN_MISSED":
      return { id: "gm-app-missed", label: label.missed };
    case "DECIDE":
    case "WAIT_FOR_RESULT":
    case "NOTHING":
      return null;
  }
}

/** The one thing that waits for a person, with a way to get to it. */
function NextStep({
  ctx,
  next,
  item,
  openCall,
  showRow,
}: {
  ctx: ScreenContext;
  next: NextThing;
  item: string | undefined;
  openCall: (() => void) | null;
  /** Opens an item in its table and brings it into view. */
  showRow: (rowId: string) => void;
}) {
  if (next.kind === "NOTHING") return null;
  const place = placeOf(next);
  const action =
    next.kind === "WAIT_FOR_RESULT" ? (
      <SubmissionActions ctx={ctx} />
    ) : next.kind === "DECIDE" && openCall !== null ? (
      <Button kind="primary" onClick={openCall}>
        {t.nextAction.decide}
        <ArrowRight size={15} aria-hidden />
      </Button>
    ) : place !== null ? (
      <Button
        kind="primary"
        onClick={() =>
          place.rowId === undefined ? jumpTo(place.id) : showRow(place.rowId)
        }
      >
        {place.label}
        <ArrowRight size={15} aria-hidden />
      </Button>
    ) : undefined;
  return (
    <section className="gm-app-next gm-stack-sm">
      <h2>{t.next.heading}</h2>
      <div>
        <p>{NEXT_TEXT[next.kind]}</p>
        {item && <p className="gm-note">{item}</p>}
      </div>
      {action}
    </section>
  );
}
