import { useEditorFileDrop } from "@powerhousedao/reactor-browser";
import {
  useAttachments,
  usePHToast,
  useRenownAuth,
} from "@powerhousedao/reactor-browser";
import { generateId } from "document-model";
import type { Action } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import { GrantCall } from "document-models/grant-call";
import { GrantCompany } from "document-models/grant-company";
import { GrantEvidence } from "document-models/grant-evidence";
import { GrantSettings } from "document-models/grant-settings";
import { ArrowLeft, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { aiMayWrite, rulingAiRule } from "../../lib/call/ai-rule.js";
import {
  applicationFor,
  applicationName,
  applicationsOfCall,
  deleteRefusal,
  pickApplication,
  setCallInput,
  startApplication,
} from "../../lib/call/applicant.js";
import { conditionMarks } from "../../lib/application/call-changes.js";
import type { ChangeMark } from "../../lib/application/call-changes.js";
import { changesSinceCheck } from "../../lib/call/changes.js";
import type { Change } from "../../lib/call/changes.js";
import type {
  DateCorrection,
  DetailsCorrection,
  ItemCorrection,
  NewDate,
  NewItem,
  SettledDetail,
} from "../../lib/call/corrections.js";
import { settledDetailOf } from "../../lib/call/corrections.js";
import {
  displayedStatus,
  aimedCutOff,
  cutOffsOf,
  defaultDecideBy,
  laterCutOffs,
} from "../../lib/call/cut-off.js";
import { exclusionsFor } from "../../lib/call/exclusions.js";
import {
  DECISION_ANCHOR,
  anchorOfFocus,
  stepOfFocus,
} from "../../lib/call/focus.js";
import { goneItems, restoreItem } from "../../lib/call/gone.js";
import { confirmReading, decideGo } from "../../lib/call/go.js";
import type { GoPorts } from "../../lib/call/go.js";
import {
  judgedConditions,
  nextToJudge,
  tally,
} from "../../lib/call/judgements.js";
import type { JudgementInput, PageRef } from "../../lib/call/judgements.js";
import { suggestGuide } from "../../lib/call/left-out.js";
import { fitNote } from "../../lib/call/marks.js";
import { fundingRateFor, rateIn } from "../../kit/rules/funding-rate.js";
import { ownShare } from "../../lib/call/own-share.js";
import { readCallState } from "../../lib/call/read-call.js";
import {
  anyRunning,
  blockedBy,
  NOTHING_BLOCKS,
  openRequests,
} from "../../lib/call/requests.js";
import type { Blocking, RequestKind } from "../../lib/call/requests.js";
import { actionsFor, whoIs } from "../../lib/call/stage-actions.js";
import { syncCallInput } from "../../lib/call/sync.js";
import { fill, ourDay } from "../../lib/call/text.js";
import type {
  AiRuleKind,
  CallDate,
  CallState,
  Condition,
  CutOff,
  ItemKind,
  Outcome,
} from "../../lib/call/types.js";
import { deadlineInfo } from "../../lib/calls/deadline-info.js";
import {
  evidenceTitle,
  groupDriveCompanies,
  primaryFactForKey,
} from "../../lib/companies.js";
import { GRANTS_CALL_QUERY } from "../../lib/grants-types.js";
import type { GrantsCall, GrantsCallData } from "../../lib/grants-types.js";
import { APPLICATION_TYPE } from "../../lib/now/add-call.js";
import { focusedRequirement, type CallFocus } from "../../lib/routes.js";
import { grantsQuery } from "../../lib/server.js";
import { shortAddress } from "../../lib/settings.js";
import { useGrantsQuery } from "../../lib/use-grants.js";
import { useReloadOnChange } from "../../lib/use-reload-on-change.js";
import {
  useDriveCreate,
  useDriveDocuments,
  useDriveNodes,
  useDriveWrite,
  useHeldCall,
  useRecordRevision,
  useWriteThrough,
} from "../data/driveData.js";
import {
  Button,
  Callout,
  CallStatusBadge,
  Dialog,
  StepSection,
} from "../../ui/components.js";
import { stageLabel } from "../../ui/vocabulary.js";
import { callSteps, type CallStepId } from "../../lib/call/steps.js";
import type { ExpandableTableHandle } from "../../ui/ExpandableTable.js";
import { strings } from "../../ui/strings.js";
import { CALL_FILE_TYPES } from "../../lib/call/add-file.js";
import { FilePreviewDialog } from "../FilePreviewDialog.js";
import { AddFileDialog } from "./AddFileDialog.js";
import { AiRulePanel } from "./AiRulePanel.js";
import type { CallRuleInput } from "./AiRulePanel.js";
import { ApplicantPanel } from "./ApplicantPanel.js";
import type { Applicant } from "./ApplicantPanel.js";
import { MatchPanel } from "./MatchPanel.js";
import { CallSummary } from "./CallSummary.js";
import { ChangeList } from "./ChangeList.js";
import { ConditionsPanel } from "./ConditionsPanel.js";
import { DateDialog } from "./DateDialog.js";
import { todayAsDay } from "../../lib/dates.js";
import { DatesAndFilesPanel } from "./DatesAndFilesPanel.js";
import { DecisionPanel } from "./DecisionPanel.js";
import type { CallChanged } from "./DecisionPanel.js";
import { DetailsDialog } from "./DetailsDialog.js";
import { GoneItemsPanel } from "./GoneItemsPanel.js";
import { HistoryPanel } from "./HistoryPanel.js";
import { ItemDialog } from "./ItemDialog.js";
import type { HeldItem } from "./ItemDialog.js";
import { ItemsPanel } from "./ItemsPanel.js";
import { JudgeDialog } from "./JudgeDialog.js";
import { PageDialog } from "./PageDialog.js";
import { PointsPanel } from "./PointsPanel.js";
import { ReadingPanel } from "./ReadingPanel.js";
import { RequestsBar } from "./RequestsBar.js";
import { Locked, Refused, useNow, useRun, whyNot } from "./shared.js";
import { build, sendToApplication, sendToCall } from "./writes.js";
import type { Refusal } from "./writes.js";

const text = strings.call;

/** How often the call is read again: quickly while a request runs, slowly otherwise. */
const WAITING_REFRESH_MS = 15_000;
const IDLE_REFRESH_MS = 120_000;

export type CallScreenProps = {
  driveId: string;
  callId: string;
  applicationId: string | null;
  onOpenApplication: (applicationId: string) => void;
  /** Opens a company, such as to set its size when the call's rate depends on it. */
  onOpenCompany?: (companyId: string) => void;
  onBack: () => void;
  /**
   * The part of the screen to bring into view when it opens, such as the
   * decision when Now sends a decider here to decide, or the requirement a
   * blocking finding rests on.
   */
  focus?: CallFocus | null;
  /** What can stop the jobs, from Now: no workflows, a missing or troubled one, a refused model, the AI limit. */
  blocking?: Blocking;
};

const nowIso = () => new Date().toISOString();

/**
 * Brings a part of the screen into view and gives it the keyboard focus. A
 * folded card opens first, and its summary takes the focus.
 */
function bringIntoView(target: HTMLElement) {
  const card = target instanceof HTMLDetailsElement ? target : null;
  if (card !== null) card.open = true;
  target.scrollIntoView({ block: "start" });
  const summary = card?.querySelector("summary") ?? null;
  (summary ?? target).focus({ preventScroll: true });
}

/**
 * The Call screen: can we win this, as this company? Calls and
 * applications live in the one Grant Management drive (ADR 0004). The
 * call is read through the `grants` subgraph, with what the index adds to
 * it, and written on the server signed by the person. The application is
 * read and written through the open drive.
 */
export function CallScreen(props: CallScreenProps) {
  const { driveId, callId, onBack } = props;
  // True while a request of the call or the application waits for its answer.
  const [waiting, setWaiting] = useState(false);
  const query = useGrantsQuery<GrantsCallData<unknown>>(
    GRANTS_CALL_QUERY,
    { driveId, callId },
    { refreshMs: waiting ? WAITING_REFRESH_MS : IDLE_REFRESH_MS },
  );
  // What somebody else changes shows at once, not when the clock says so.
  useReloadOnChange(useRecordRevision(callId), query.reload);
  const found = query.data?.grantsCall ?? null;
  // The open drive hears of a change first, and shows a write at once.
  const state: unknown = useHeldCall(callId) ?? found?.state;
  const call = useMemo(() => readCallState(state), [state]);

  const back = (
    <Button kind="quiet" onClick={onBack}>
      <ArrowLeft size={16} aria-hidden />
      {strings.common.back}
    </Button>
  );

  if (found && call) {
    return (
      <CallView
        key={`${callId}:${props.applicationId ?? ""}`}
        {...props}
        found={found}
        call={call}
        stale={query.problem?.message}
        reload={query.reload}
        onWaiting={setWaiting}
      />
    );
  }

  return (
    <div className="gm-stack">
      <div>{back}</div>
      <h1 className="ds-title">{call?.title ?? text.title}</h1>
      {query.problem ? (
        <Callout
          tone="red"
          role="alert"
          icon={<TriangleAlert size={18} aria-hidden />}
          title={text.callNotLoaded}
          action={
            <Button onClick={query.reload}>{strings.common.tryAgain}</Button>
          }
        >
          {query.problem.message}
        </Callout>
      ) : query.loading ? (
        <p className="gm-note" role="status">
          {text.loadingCall}
        </p>
      ) : (
        <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
          {found ? text.callUnreadable : text.callNotFound}
        </Callout>
      )}
    </div>
  );
}

type OpenDialog =
  | { kind: "DETAILS"; settle?: SettledDetail }
  | { kind: "ADD_FILE"; dropped?: File[] }
  | { kind: "VIEW_FILE"; file: CallState["files"][number] }
  | { kind: "DELETE" }
  | { kind: "DELETE_APPLICATION" }
  | { kind: "DATE"; date: CallDate | null }
  | {
      kind: "ITEM";
      held: HeldItem | null;
      startKind: ItemKind;
      /** The file a new item's words come from, when the person starts from one. */
      fileId?: string;
    }
  | { kind: "JUDGE"; condition: Condition; outcome: Outcome | "" };

function CallView({
  driveId,
  callId,
  applicationId,
  onOpenApplication,
  onOpenCompany,
  onBack,
  focus,
  blocking = NOTHING_BLOCKS,
  found,
  call,
  stale,
  reload,
  onWaiting,
}: CallScreenProps & {
  found: GrantsCall<unknown>;
  call: CallState;
  /** Set when the last reload failed and the screen shows an older answer. */
  stale: string | undefined;
  reload: () => void;
  onWaiting: (waiting: boolean) => void;
}) {
  const auth = useRenownAuth();
  const write = useDriveWrite();
  const through = useWriteThrough();
  // What goes through the drive's copy changes its revision, which asks again.
  const held = useHeldCall(callId) !== undefined;
  const { createDocument } = useDriveCreate();
  const rawDocuments = useDriveDocuments();
  const rawNodes = useDriveNodes();
  const now = useNow();
  const toast = usePHToast();
  const attachments = useAttachments();
  const signedIn = Boolean(auth.address);
  // Why the call can't be written now. Writes are signed, so they need a person.
  const writeOff = signedIn ? undefined : strings.errors.signInRequired;
  // Files dropped anywhere on the call open Add a file with them.
  const { dragProps, isDragOver } = useEditorFileDrop({
    accept: CALL_FILE_TYPES.split(","),
    onFiles: (dropped) => {
      if (writeOff === undefined) setDialog({ kind: "ADD_FILE", dropped });
    },
  });

  const [shownId, setShownId] = useState(applicationId);

  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  // Steps a person opened or closed; the rest follow the current step.
  const [opened, setOpened] = useState<Partial<Record<CallStepId, boolean>>>(
    focus == null ? {} : { [stepOfFocus(focus)]: true },
  );
  const [page, setPage] = useState<{ ref: PageRef; words: string } | null>(
    null,
  );
  const [choice, setChoice] = useState<Applicant | null>(null);
  const [goChanged, setGoChanged] = useState<CallChanged | null>(null);
  const [movedOn, setMovedOn] = useState<Change[] | null>(null);
  // A document that was created but not tied to the call, so a retry reuses it.
  const untied = useRef<string | null>(null);
  // Each version of the call as this screen showed it, to say later what changed.
  const [seen, setSeen] = useState<ReadonlyMap<number, CallState>>(
    () => new Map([[call.version, call]]),
  );
  if (seen.get(call.version) !== call) {
    setSeen(new Map(seen).set(call.version, call));
  }

  const readingRun = useRun();
  const filesRun = useRun();
  const applicantRun = useRun();
  const matchRun = useRun();
  const callRuleRun = useRun();
  const ourRuleRun = useRun();
  const correctRun = useRun();
  const judgeRun = useRun();
  const decisionRun = useRun();
  const restoreRun = useRun();
  const markRun = useRun();
  const deleteRun = useRun();
  const deleteApplicationRun = useRun();

  const applications = useMemo(
    () => (rawDocuments ?? []).filter(GrantApplication.utils.isDocumentOfType),
    [rawDocuments],
  );
  const settings = useMemo(
    () =>
      (rawDocuments ?? []).find(GrantSettings.utils.isDocumentOfType)?.state
        .global,
    [rawDocuments],
  );
  const companies = useMemo(
    () =>
      groupDriveCompanies(
        rawNodes ?? [],
        (rawDocuments ?? []).filter(GrantCompany.utils.isDocumentOfType),
        (rawDocuments ?? []).filter(GrantEvidence.utils.isDocumentOfType),
      ),
    [rawNodes, rawDocuments],
  );

  const applicationDoc = pickApplication(applications, callId, shownId);
  const application = applicationDoc?.state.global ?? null;
  const shownApplicationId = applicationDoc?.header.id ?? null;
  const ofCall = applicationsOfCall(applications, callId);

  // What the applicant form shows: what a person chose there, else the
  // application's applicant, else the drive's first company applying alone.
  const current: Applicant | null = application?.companyId
    ? {
        companyId: application.companyId,
        role: application.role,
        leadName: application.leadName ?? "",
      }
    : null;
  const applicant: Applicant = choice ??
    current ?? {
      companyId: companies.at(0)?.company.header.id ?? "",
      role: "ALONE",
      leadName: "",
    };
  // Judgements belong to the application's own company. Without an
  // application the screen follows the form.
  const companyId =
    current?.companyId ??
    (applicant.companyId === "" ? null : applicant.companyId);
  const role = current?.role ?? applicant.role;
  const company = companies.find(
    (each) => each.company.header.id === companyId,
  );
  const companyName = (id: string | null | undefined) =>
    companies.find((each) => each.company.header.id === id)?.displayName ??
    null;

  const who = whoIs(application?.people ?? [], auth.address);
  const may = application ? actionsFor(application.stage, who) : null;
  const people = application?.people ?? settings?.people ?? [];
  const personName = (address: string) =>
    people.find((each) => each.address?.toLowerCase() === address.toLowerCase())
      ?.name ?? shortAddress(address);

  const items = judgedConditions({
    callId,
    conditions: call.conditions,
    judgements: application?.judgements ?? [],
    role,
  });
  const count = tally(items);
  const marks = application
    ? conditionMarks(
        application,
        items.map(({ condition, applies }) => ({ ...condition, applies })),
      )
    : new Map<string, ChangeMark>();
  const ruling = rulingAiRule(call, application);
  // A reading asked for before a person confirmed the call by hand is moot.
  const confirmedAt =
    application?.readingCheck?.callVersion === call.version
      ? application.readingCheck.at
      : null;
  const requests = openRequests(call, application, now).filter(
    (each) =>
      !(
        each.kind === "READING" &&
        confirmedAt !== null &&
        Date.parse(each.askedAt) <= Date.parse(confirmedAt)
      ),
  );
  // Only a request within its usual time holds the person up. A slow one,
  // or one the server can't run, leaves them free to confirm by hand.
  const running = (kind: RequestKind) =>
    requests.some(
      (each) =>
        each.kind === kind &&
        each.state === "RUNNING" &&
        blockedBy(kind, blocking) === null,
    );
  const asked = (kind: RequestKind) =>
    requests.some((each) => each.kind === kind);
  const waiting = anyRunning(requests);
  useEffect(() => onWaiting(waiting), [onWaiting, waiting]);

  const cutOff = application?.cutOff ?? aimedCutOff(call, null, now);
  const deadline = deadlineInfo(
    cutOff ?? { at: null, timeKnown: null, timeZone: null },
    { now, rolling: call.rolling },
  );
  // A call may set its rate by company size (ADR 0031): then the company's SIZE fact picks it.
  const rate = fundingRateFor(
    call,
    company
      ? (primaryFactForKey(company.company.state.global.facts, "SIZE")?.value ??
          null)
      : null,
  );
  const share = ownShare({
    fundingRate: rateIn(rate),
    amountMax: call.amountMax,
    cost: application?.brief?.cost,
  });
  const fit = fitNote(
    found.fits.find((each) => each.companyId === companyId),
    call,
  );
  const gone = goneItems(call);
  const deleteRefused = deleteRefusal(applications, callId);
  // Brought into view once, when the screen opens on a part of it, such as
  // the decision. Its step starts open (see `opened`). The part may come
  // later, such as the decision once the application has loaded.
  const focusedOnce = useRef(false);
  // A link to one item opens its line in the items table.
  const itemsTable = useRef<ExpandableTableHandle>(null);
  useEffect(() => {
    if (focus == null || focusedOnce.current) return;
    const target = document.getElementById(anchorOfFocus(focus));
    if (target === null) return;
    focusedOnce.current = true;
    const requirementId = focusedRequirement(focus);
    // On the next frame, after the shell has brought the new screen to its top.
    requestAnimationFrame(() => {
      if (requirementId !== null && itemsTable.current?.reveal(requirementId)) {
        return;
      }
      bringIntoView(target);
    });
  });

  /** What rules the call out for a company in a role. */
  const exclusionsOf = (id: string | null, as: Applicant["role"]) => {
    const entry = companies.find((each) => each.company.header.id === id);
    if (!entry || !id) return [];
    return exclusionsFor({
      callId,
      call,
      company: entry.company.state.global,
      role: as,
      ruledOut: found.row.ruledOut,
      companyId: id,
      stageOf: (applicationId) =>
        applications.find((each) => each.header.id === applicationId)?.state
          .global.stage,
    });
  };
  const exclusions = exclusionsOf(companyId, role);
  // The form shows what a change of company or role would mean before it is saved.
  const formExclusions = exclusionsOf(applicant.companyId, applicant.role);

  const check = application?.readingCheck ?? null;
  const checkIsCurrent = check !== null && check.callVersion === call.version;
  const sinceCheck =
    check !== null && !checkIsCurrent
      ? changesSinceCheck({
          shown: seen.get(check.callVersion) ?? null,
          fresh: call,
          checked: check,
        })
      : null;

  const evidence = (company?.evidence ?? []).map((doc) => ({
    id: doc.header.id,
    name: evidenceTitle(doc),
  }));
  const evidenceName = (documentId: string) =>
    companies
      .flatMap((each) => each.evidence)
      .filter((doc) => doc.header.id === documentId)
      .map(evidenceTitle)
      .at(0);

  // --- Writes -------------------------------------------------------------

  function toApplication(make: () => Action): Promise<Refusal> {
    if (shownApplicationId === null) {
      return Promise.resolve(strings.errors.notSaved);
    }
    const built = build(make);
    if (!built.ok) return Promise.resolve(built.message);
    return sendToApplication(write, shownApplicationId, built.action, signedIn);
  }

  async function toCall(make: () => Action): Promise<Refusal> {
    const built = build(make);
    if (!built.ok) return built.message;
    const way = held ? through : undefined;
    const refused = await sendToCall(callId, [built.action], way);
    if (!way) reload();
    return refused;
  }

  /**
   * After a change to the applicant, an item or the AI rule, the job is
   * asked to bring the application's checks up to date.
   */
  async function askRefresh(): Promise<Refusal> {
    if (!may?.REQUEST_REFRESH.ok) return null;
    const refused = await toApplication(() =>
      GrantApplication.actions.requestRefresh({ at: nowIso() }),
    );
    return refused === null
      ? null
      : fill(text.savedButNoRefresh, { reason: refused });
  }

  async function thenRefresh(write: Promise<Refusal>): Promise<Refusal> {
    const refused = await write;
    return refused ?? askRefresh();
  }

  const ports: GoPorts = {
    readCall: async () => {
      const read = await grantsQuery<GrantsCallData<unknown>>(
        GRANTS_CALL_QUERY,
        { driveId, callId },
      );
      if (!read.ok) return { ok: false, message: read.problem.message };
      const fresh = read.value.grantsCall
        ? readCallState(read.value.grantsCall.state)
        : null;
      return fresh
        ? { ok: true, call: fresh }
        : { ok: false, message: text.callNotFound };
    },
    syncCall: (input) =>
      toApplication(() => GrantApplication.actions.syncCall(input)),
    confirmReading: (input) =>
      toApplication(() => GrantApplication.actions.confirmReading(input)),
    decide: (input) =>
      toApplication(() => GrantApplication.actions.decide(input)),
    requestRefresh: (input) =>
      toApplication(() => GrantApplication.actions.requestRefresh(input)),
    newId: generateId,
    now: nowIso,
  };

  function confirm() {
    if (!application) return;
    setMovedOn(null);
    void readingRun.run(async () => {
      const result = await confirmReading(ports, { application, shown: call });
      if (result.outcome === "DONE") return null;
      if (result.outcome === "CALL_CHANGED") {
        setMovedOn(result.changes);
        reload();
        return text.confirmCallChanged;
      }
      return result.message;
    }, text.readingConfirmed);
  }

  function go(reason: string) {
    if (!application) return;
    setGoChanged(null);
    void decisionRun.run(async () => {
      const result = await decideGo(ports, {
        application,
        shown: seen.get(application.readingCheck?.callVersion ?? -1) ?? call,
        reason,
      });
      if (result.outcome === "DONE") {
        return result.refreshRefused === null
          ? null
          : fill(text.goButNoRefresh, { reason: result.refreshRefused });
      }
      if (result.outcome === "CALL_CHANGED") {
        setGoChanged(result);
        reload();
        return text.goRefusedTitle;
      }
      return result.message;
    }, text.goDone);
  }

  function start(wanted: Applicant) {
    const entry = companies.find(
      (each) => each.company.header.id === wanted.companyId,
    );
    if (!entry || !settings) return;
    void applicantRun.run(async () => {
      const result = await startApplication(
        {
          createApplication: async (name) => {
            if (untied.current !== null) {
              return { ok: true, id: untied.current };
            }
            try {
              const id = await createDocument(
                name,
                APPLICATION_TYPE,
                entry.folderId,
              );
              return { ok: true, id };
            } catch (error) {
              return {
                ok: false,
                message: `${strings.errors.notSavedPrefix}${error instanceof Error ? error.message : String(error)}`,
              };
            }
          },
          setCall: (id, input) => {
            const built = build(() => GrantApplication.actions.setCall(input));
            return built.ok
              ? sendToApplication(write, id, built.action, signedIn)
              : Promise.resolve(built.message);
          },
        },
        {
          name: applicationName(call, entry.displayName),
          setCall: setCallInput({
            callId,
            call,
            companyId: wanted.companyId,
            role: wanted.role,
            people: settings.people,
            now: nowIso(),
          }),
        },
      );
      if (!result.ok) {
        untied.current = result.applicationId;
        return result.message;
      }
      untied.current = null;
      setShownId(result.applicationId);
      setChoice(null);
      const id = result.applicationId;
      // `setCall` takes no lead's name, so a partner's lead is set right after.
      if (wanted.role === "PARTNER" && wanted.leadName !== "") {
        const refused = await sendToApplication(
          write,
          id,
          GrantApplication.actions.setApplicant(wanted),
          signedIn,
        );
        if (refused !== null) return refused;
      }
      const refused = await sendToApplication(
        write,
        id,
        GrantApplication.actions.requestRefresh({ at: nowIso() }),
        signedIn,
      );
      return refused === null
        ? null
        : fill(text.savedButNoRefresh, { reason: refused });
    }, text.started);
  }

  function setApplicant(wanted: Applicant) {
    void applicantRun
      .run(
        () =>
          thenRefresh(
            toApplication(() =>
              GrantApplication.actions.setApplicant({
                companyId: wanted.companyId,
                role: wanted.role,
                ...(wanted.role === "PARTNER" && wanted.leadName !== ""
                  ? { leadName: wanted.leadName }
                  : {}),
              }),
            ),
          ),
        text.applicantSaved,
      )
      .then((applied) => {
        // The form follows the application again.
        if (applied) setChoice(null);
      });
  }

  const correct = (make: () => Action) =>
    correctRun.run(() => thenRefresh(toCall(make)), text.correctionSaved);

  /** A person says they read a file the reading left out. Who comes from the signature. */
  function markRead(fileId: string) {
    void markRun.run(
      () =>
        toCall(() => GrantCall.actions.markFileRead({ fileId, at: nowIso() })),
      text.leftOutMarked,
    );
  }

  /** A person takes back a mark, such as one set by mistake. */
  function unmarkRead(fileId: string) {
    void markRun.run(
      () => toCall(() => GrantCall.actions.unmarkFileRead({ fileId })),
      text.leftOutUnmarked,
    );
  }

  function openFile(fileId: string) {
    const file = call.files.find((each) => each.id === fileId);
    if (file?.copy) setDialog({ kind: "VIEW_FILE", file });
  }

  function restore(id: string) {
    void restoreRun.run(
      () =>
        thenRefresh(
          toCall(() => GrantCall.actions.correctItem(restoreItem(id))),
        ),
      text.itemRestored,
    );
  }

  async function downloadCopy(file: CallState["files"][number]) {
    if (!file.copy || !attachments) return;
    try {
      await attachments.saveAttachment(
        { documentId: callId, ref: file.copy },
        { fileName: file.name, mimeType: "application/octet-stream" },
      );
    } catch (error) {
      toast?.(
        fill(text.downloadFailed, {
          reason: error instanceof Error ? error.message : String(error),
        }),
        { type: "error" },
      );
    }
  }

  function deleteCall() {
    void deleteRun
      .run(async () => {
        if (deleteRefused !== null) return deleteRefused;
        await write.remove(callId);
        return null;
      }, text.callDeleted)
      .then((deleted) => {
        if (deleted) onBack();
      });
  }

  // A considering or turned-down application opens on its call, not on its
  // own screen, so this is where it is deleted. The call stays.
  const deleteApplicationOff =
    may !== null && shownApplicationId !== null ? may.DELETE_APPLICATION : null;
  const offersDeleteApplication =
    deleteApplicationOff !== null &&
    (deleteApplicationOff.ok || deleteApplicationOff.why !== "STAGE");
  const shownCompany = companyName(application?.companyId) ?? text.thisCompany;

  function deleteApplication() {
    const id = shownApplicationId;
    if (id === null) return;
    void deleteApplicationRun
      .run(async () => {
        await write.remove(id);
        return null;
      }, text.applicationDeleted)
      .then((deleted) => {
        if (!deleted) return;
        setDialog(null);
        // The screen moves on to the call's next application, if it has one.
        setShownId(null);
        setChoice(null);
        setGoChanged(null);
        setMovedOn(null);
      });
  }

  function requestAgain(kind: RequestKind): (() => void) | null {
    if (kind === "READING") return requestReading;
    if (kind === "FETCH") return requestFetch;
    if (kind === "REFRESH" && may?.REQUEST_REFRESH.ok) return refresh;
    return null;
  }

  function requestReading() {
    void filesRun.run(
      () => toCall(() => GrantCall.actions.requestReading({ at: nowIso() })),
      text.readingAsked,
    );
  }

  function requestFetch() {
    void filesRun.run(
      () => toCall(() => GrantCall.actions.requestFetch({ at: nowIso() })),
      text.fetchAsked,
    );
  }

  function refresh() {
    void decisionRun.run(
      () =>
        toApplication(() =>
          GrantApplication.actions.requestRefresh({ at: nowIso() }),
        ),
      text.refreshAsked,
    );
  }

  const openPage = (ref: PageRef, words: string) => setPage({ ref, words });
  const openOther = (id: string) => {
    if (ofCall.some((each) => each.header.id === id)) {
      setShownId(id);
      setChoice(null);
      setGoChanged(null);
      setMovedOn(null);
    } else onOpenApplication(id);
  };

  const steps = callSteps({
    confirmed: checkIsCurrent,
    notJudged: count.notJudged,
    notKnown: count.notKnown,
    applies: count.applies,
    decided: application !== null && application.stage !== "CONSIDERING",
  });
  const isOpen = (id: CallStepId) => opened[id] ?? id === steps.current;
  const toggle = (id: CallStepId) =>
    setOpened((was) => ({ ...was, [id]: !isOpen(id) }));
  const decideBy = ourDay(application?.decideBy ?? null);
  const stepSummary: Record<CallStepId, string> = {
    CHECK:
      steps.states.CHECK === "DONE" ? text.stepCheckDone : text.stepCheckNow,
    RULES:
      steps.states.RULES === "LATER"
        ? text.stepRulesLater
        : count.applies === 0
          ? text.stepRulesNone
          : count.notJudged > 0
            ? fill(text.stepRulesOpen, {
                count: String(count.notJudged),
                total: String(count.applies),
              })
            : count.notKnown === 1
              ? text.stepRulesNotKnownOne
              : count.notKnown > 1
                ? fill(text.stepRulesNotKnown, {
                    count: String(count.notKnown),
                  })
                : text.stepRulesDone,
    DECIDE:
      application === null
        ? text.stepDecideNoApplication
        : steps.states.DECIDE === "DONE"
          ? fill(text.stepDecideDone, { stage: stageLabel(application.stage) })
          : steps.states.DECIDE === "LATER"
            ? count.applies === 0 && checkIsCurrent
              ? text.stepDecideNowNoDay
              : text.stepDecideLater
            : decideBy
              ? fill(text.stepDecideNow, { day: decideBy })
              : text.stepDecideNowNoDay,
  };

  return (
    <div
      className="gm-stack gm-call"
      {...(writeOff === undefined && dialog === null ? dragProps : {})}
    >
      {isDragOver && (
        <div className="gm-drop-overlay" aria-hidden="true">
          {text.dropOnCall}
        </div>
      )}
      <header
        className="gm-stack-sm gm-call-header"
        id="gm-call-overview"
        tabIndex={-1}
      >
        <div className="gm-between">
          <Button kind="quiet" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden />
            {strings.common.back}
          </Button>
          <CallStatusBadge value={displayedStatus(call, now)} />
        </div>
        <h1 className="ds-title" tabIndex={-1}>
          {call.title?.trim() || text.untitledCall}
        </h1>
        <p className="gm-note">{text.question}</p>
      </header>

      {stale && (
        <Callout
          tone="amber"
          role="status"
          icon={<TriangleAlert size={18} aria-hidden />}
          title={text.staleTitle}
          action={<Button onClick={reload}>{strings.common.tryAgain}</Button>}
        >
          {stale}
        </Callout>
      )}

      <RequestsBar
        requests={requests.filter(({ kind }) => kind !== "MATCH")}
        busy={filesRun.busy || decisionRun.busy}
        now={now}
        blocking={blocking}
        readingStopped={call.reading !== "READ"}
        onAgain={requestAgain}
        onByHand={() => {
          correctRun.setError(undefined);
          setDialog({ kind: "DETAILS" });
        }}
      />

      <div className="gm-call-layout">
        <CallSummary
          call={call}
          application={application}
          company={companyName(companyId)}
          match={
            application && (
              <MatchPanel
                key={shownApplicationId}
                application={application}
                call={call}
                now={now}
                blocking={blocking}
                excluded={exclusions.length > 0}
                busy={matchRun.busy}
                error={matchRun.error}
                onRequest={
                  who.listed
                    ? () => {
                        void matchRun.run(() =>
                          toApplication(() =>
                            GrantApplication.actions.requestMatch({
                              requestedAt: nowIso(),
                            }),
                          ),
                        );
                      }
                    : undefined
                }
              />
            )
          }
          confirmed={checkIsCurrent}
          deadline={deadline}
          share={share}
          rate={rate}
          aiOffered={aiMayWrite(ruling)}
          excluded={exclusions.length > 0}
          reading={running("READING")}
          onOpen={() =>
            shownApplicationId && onOpenApplication(shownApplicationId)
          }
          onSetSize={
            company && onOpenCompany
              ? () => onOpenCompany(company.company.header.id)
              : undefined
          }
        />
        <div className="gm-stack gm-call-body">
          <StepSection
            id="gm-step-check"
            number={1}
            title={text.stepCheck}
            state={steps.states.CHECK}
            summary={stepSummary.CHECK}
            open={isOpen("CHECK")}
            onToggle={() => toggle("CHECK")}
          >
            <ReadingPanel
              call={call}
              callId={callId}
              powerBdUrl={found.powerBdUrl ?? null}
              fit={fit}
              check={
                check === null
                  ? null
                  : {
                      current: checkIsCurrent,
                      by: personName(check.by),
                      day: ourDay(check.at),
                    }
              }
              changesSinceCheck={[
                ...(sinceCheck?.found ?? []),
                ...(sinceCheck?.recorded ?? []),
              ]}
              hasApplication={application !== null}
              readingRuns={running("READING")}
              readingAsked={asked("READING")}
              mayConfirm={may?.CONFIRM_READING ?? null}
              run={readingRun}
              markRun={markRun}
              personName={personName}
              dayOf={ourDay}
              onConfirm={confirm}
              onCorrectDetails={() => {
                correctRun.setError(undefined);
                setDialog({ kind: "DETAILS" });
              }}
              onMarkRead={markRead}
              onUnmarkRead={unmarkRead}
              onAddGuide={() => setDialog({ kind: "ADD_FILE" })}
              onAddByHand={(fileId) => {
                correctRun.setError(undefined);
                setDialog({
                  kind: "ITEM",
                  held: null,
                  startKind: "CONDITION",
                  fileId,
                });
              }}
              onOpenFile={openFile}
              onOpenPage={openPage}
              onSettleDetail={(settle) => {
                correctRun.setError(undefined);
                setDialog({ kind: "DETAILS", settle: settledDetailOf(settle) });
              }}
              writeOff={writeOff}
            />

            <PointsPanel call={call} callId={callId} onOpenPage={openPage} />

            {movedOn && (
              <Callout
                tone="amber"
                role="alert"
                icon={<TriangleAlert size={18} aria-hidden />}
                title={text.movedOnTitle}
              >
                <p>{text.movedOnBody}</p>
                <ChangeList changes={movedOn} />
              </Callout>
            )}

            <DatesAndFilesPanel
              call={call}
              callId={callId}
              now={now}
              aimedDateId={cutOff?.dateId ?? null}
              run={filesRun}
              readingRuns={running("READING")}
              fetchRuns={running("FETCH")}
              onAddDate={() => {
                correctRun.setError(undefined);
                setDialog({ kind: "DATE", date: null });
              }}
              onCorrectDate={(date) => {
                correctRun.setError(undefined);
                setDialog({ kind: "DATE", date });
              }}
              onRequestReading={requestReading}
              onRequestFetch={requestFetch}
              onOpenPage={openPage}
              writeOff={writeOff}
              onAddFile={() => setDialog({ kind: "ADD_FILE" })}
              onDownloadCopy={(file) => void downloadCopy(file)}
              onViewCopy={(file) => setDialog({ kind: "VIEW_FILE", file })}
            />
          </StepSection>

          <StepSection
            id="gm-step-rules"
            number={2}
            title={text.stepRules}
            state={steps.states.RULES}
            summary={stepSummary.RULES}
            open={isOpen("RULES")}
            onToggle={() => toggle("RULES")}
          >
            <AiRulePanel
              key={`ai:${shownApplicationId ?? ""}:${application?.aiRule ?? ""}`}
              call={call}
              callId={callId}
              application={application}
              ruling={ruling}
              mayBan={may?.BAN_AI ?? { ok: false, why: "STAGE" }}
              maySetRule={may?.SET_AI_RULE ?? { ok: false, why: "STAGE" }}
              callRun={callRuleRun}
              applicationRun={ourRuleRun}
              onSetCallRule={(input: CallRuleInput) =>
                callRuleRun.run(
                  () =>
                    thenRefresh(
                      toCall(() =>
                        GrantCall.actions.correctDetails({ aiRule: input }),
                      ),
                    ),
                  text.aiRuleSaved,
                )
              }
              onSetApplicationRule={(rule: AiRuleKind) =>
                ourRuleRun.run(
                  () =>
                    thenRefresh(
                      toApplication(() =>
                        GrantApplication.actions.setAiRule({ rule }),
                      ),
                    ),
                  text.aiRuleSaved,
                )
              }
              onOpenPage={openPage}
              writeOff={writeOff}
            />

            <ApplicantPanel
              companies={companies.map((each) => ({
                id: each.company.header.id,
                name: each.displayName,
              }))}
              others={ofCall.map((each) => ({
                id: each.header.id,
                companyName:
                  companyName(each.state.global.companyId) ??
                  text.unknownCompany,
                stage: each.state.global.stage,
              }))}
              shownApplicationId={shownApplicationId}
              current={current}
              applicationOfCompany={(id) =>
                applicationFor(applications, callId, id)?.header.id ?? null
              }
              exclusions={formExclusions}
              maySetApplicant={may?.SET_APPLICANT ?? null}
              signedIn={signedIn}
              run={applicantRun}
              onStart={start}
              onSetApplicant={setApplicant}
              onShowApplication={openOther}
              value={applicant}
              onChange={setChoice}
            />

            <ConditionsPanel
              items={items}
              marks={marks}
              next={application ? nextToJudge(items) : null}
              count={count}
              readingConfirmed={checkIsCurrent}
              hasApplication={application !== null}
              companyName={companyName(companyId) ?? text.thisCompany}
              files={call.files}
              callId={callId}
              mayJudge={may?.JUDGE ?? null}
              writeOff={writeOff}
              evidenceName={evidenceName}
              onJudge={(condition, outcome) => {
                judgeRun.setError(undefined);
                setDialog({ kind: "JUDGE", condition, outcome });
              }}
              onCorrect={(condition) => {
                correctRun.setError(undefined);
                setDialog({
                  kind: "ITEM",
                  held: { kind: "CONDITION", item: condition },
                  startKind: "CONDITION",
                });
              }}
              onAdd={() => {
                correctRun.setError(undefined);
                setDialog({ kind: "ITEM", held: null, startKind: "CONDITION" });
              }}
              onOpenPage={openPage}
            />

            <ItemsPanel
              table={itemsTable}
              requirements={call.requirements.filter((item) => !item.gone)}
              criteria={call.criteria.filter((item) => !item.gone)}
              threshold={call.threshold ?? null}
              readingConfirmed={checkIsCurrent}
              files={call.files}
              callId={callId}
              writeOff={writeOff}
              onCorrectRequirement={(item) => {
                correctRun.setError(undefined);
                setDialog({
                  kind: "ITEM",
                  held: { kind: "REQUIREMENT", item },
                  startKind: "REQUIREMENT",
                });
              }}
              onCorrectCriterion={(item) => {
                correctRun.setError(undefined);
                setDialog({
                  kind: "ITEM",
                  held: { kind: "CRITERION", item },
                  startKind: "CRITERION",
                });
              }}
              onAddRequirement={() => {
                correctRun.setError(undefined);
                setDialog({
                  kind: "ITEM",
                  held: null,
                  startKind: "REQUIREMENT",
                });
              }}
              onAddCriterion={() => {
                correctRun.setError(undefined);
                setDialog({ kind: "ITEM", held: null, startKind: "CRITERION" });
              }}
              onOpenPage={openPage}
            />

            <GoneItemsPanel
              items={gone}
              run={restoreRun}
              disabledWhy={writeOff}
              onRestore={(item) => restore(item.id)}
            />

            {may?.REQUEST_REFRESH.ok && (
              <div className="gm-between">
                <span className="gm-note">{text.refreshNote}</span>
                <Button disabled={decisionRun.busy} onClick={refresh}>
                  <RefreshCw size={15} aria-hidden />
                  {text.requestRefresh}
                </Button>
              </div>
            )}
          </StepSection>

          <StepSection
            id="gm-step-decide"
            number={3}
            title={text.stepDecide}
            state={steps.states.DECIDE}
            summary={stepSummary.DECIDE}
            open={isOpen("DECIDE")}
            onToggle={() => toggle("DECIDE")}
          >
            {/* Last time's reason before anything else is argued (story 38). */}
            <HistoryPanel
              pastAwards={found.pastAwards}
              earlierDecisions={found.earlierDecisions}
              companyName={companyName}
              shownApplicationId={shownApplicationId}
              onShowApplication={(decision) =>
                openOther(decision.applicationId)
              }
            />

            {application && may && shownApplicationId && (
              <section
                id={DECISION_ANCHOR}
                tabIndex={-1}
                aria-label={text.decisionHeading}
              >
                <DecisionPanel
                  key={shownApplicationId}
                  application={application}
                  callVersion={call.version}
                  cutOffs={cutOffsOf(call)}
                  later={laterCutOffs(call, application.cutOff)}
                  aimedDateId={cutOff?.dateId ?? null}
                  suggestedDecideBy={defaultDecideBy(cutOff, now)}
                  defaultDecideByFor={(each: CutOff) =>
                    defaultDecideBy(each, now)
                  }
                  now={now}
                  count={count}
                  excluded={exclusions.length > 0}
                  may={{
                    setDecideBy: may.SET_DECIDE_BY,
                    sync: may.SYNC_CALL,
                    go: may.DECIDE_GO,
                    noGo: may.DECIDE_NO_GO,
                    explainMissed: may.EXPLAIN_MISSED,
                    reopen: may.REOPEN_MISSED,
                    refresh: may.REQUEST_REFRESH,
                  }}
                  run={decisionRun}
                  changed={goChanged}
                  personName={personName}
                  onSetDecideBy={(input) =>
                    void decisionRun.run(
                      () =>
                        toApplication(() =>
                          GrantApplication.actions.setDecideBy(input),
                        ),
                      text.decideBySaved,
                    )
                  }
                  onSync={() =>
                    void decisionRun.run(
                      () =>
                        toApplication(() =>
                          GrantApplication.actions.syncCall(
                            syncCallInput(call, application, {
                              now: nowIso(),
                              newId: generateId,
                            }),
                          ),
                        ),
                      text.synced,
                    )
                  }
                  onGo={go}
                  onNoGo={(reason) => {
                    setGoChanged(null);
                    void decisionRun.run(
                      () =>
                        toApplication(() =>
                          GrantApplication.actions.decide({
                            go: false,
                            reason,
                            at: nowIso(),
                            closedOn: todayAsDay(),
                          }),
                        ),
                      text.noGoDone,
                    );
                  }}
                  onExplainMissed={(why) =>
                    void decisionRun.run(
                      () =>
                        toApplication(() =>
                          GrantApplication.actions.explainMissed({ why }),
                        ),
                      text.missedWhySaved,
                    )
                  }
                  onReopen={(input) =>
                    void decisionRun.run(async () => {
                      const refused = await toApplication(() =>
                        GrantApplication.actions.setDecideBy(input),
                      );
                      if (refused !== null) return refused;
                      // The stage is "considering" again, so the checks can be asked for.
                      const refresh = await sendToApplication(
                        write,
                        shownApplicationId,
                        GrantApplication.actions.requestRefresh({
                          at: nowIso(),
                        }),
                        signedIn,
                      );
                      return refresh === null
                        ? null
                        : fill(text.savedButNoRefresh, { reason: refresh });
                    }, text.reopened)
                  }
                  onRefresh={refresh}
                  onOpenApplication={() =>
                    onOpenApplication(shownApplicationId)
                  }
                />
              </section>
            )}
          </StepSection>

          <div className="gm-actions">
            {offersDeleteApplication && (
              <Button
                kind="danger"
                disabled={!deleteApplicationOff.ok || deleteApplicationRun.busy}
                title={whyNot(deleteApplicationOff)}
                onClick={() => {
                  deleteApplicationRun.setError(undefined);
                  setDialog({ kind: "DELETE_APPLICATION" });
                }}
              >
                <Trash2 size={15} aria-hidden />
                {text.deleteApplication}
              </Button>
            )}
            <Button
              kind="danger"
              disabled={writeOff !== undefined || deleteRun.busy}
              title={writeOff}
              onClick={() => {
                deleteRun.setError(undefined);
                setDialog({ kind: "DELETE" });
              }}
            >
              <Trash2 size={15} aria-hidden />
              {text.deleteCall}
            </Button>
          </div>
          {offersDeleteApplication && <Locked allowed={deleteApplicationOff} />}
        </div>
      </div>

      {dialog?.kind === "DETAILS" && (
        <DetailsDialog
          call={call}
          settle={dialog.settle}
          busy={correctRun.busy}
          refusal={correctRun.error}
          onSave={(correction: DetailsCorrection) =>
            correct(() => GrantCall.actions.correctDetails(correction))
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "DATE" && (
        <DateDialog
          date={dialog.date}
          defaultZone={cutOff?.timeZone ?? call.dates.at(0)?.timeZone ?? ""}
          files={call.files}
          busy={correctRun.busy}
          refusal={correctRun.error}
          newId={generateId}
          onAdd={(input: NewDate) =>
            correct(() => GrantCall.actions.addDate(input))
          }
          onCorrect={(input: DateCorrection) =>
            correct(() => GrantCall.actions.correctDate(input))
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "ITEM" && (
        <ItemDialog
          held={dialog.held}
          startKind={dialog.startKind}
          {...(dialog.fileId === undefined
            ? {}
            : { startFileId: dialog.fileId })}
          files={call.files}
          lists={call}
          busy={correctRun.busy}
          refusal={correctRun.error}
          newId={generateId}
          onAdd={(input: NewItem) =>
            correct(() => GrantCall.actions.addItem(input))
          }
          onCorrect={(input: ItemCorrection) =>
            correct(() => GrantCall.actions.correctItem(input))
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "VIEW_FILE" && dialog.file.copy && (
        <FilePreviewDialog
          documentId={callId}
          fileRef={dialog.file.copy}
          name={dialog.file.name}
          onDownload={() => void downloadCopy(dialog.file)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "ADD_FILE" && (
        <AddFileDialog
          callId={callId}
          readAfter={
            call.files.length === 0 ||
            suggestGuide(call) ||
            call.readingProblem === "NEEDS_BROWSER"
          }
          signedIn={signedIn}
          {...(dialog.dropped ? { dropped: dialog.dropped } : {})}
          onAdded={() => {
            toast?.(text.fileAdded, { type: "success" });
            reload();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "DELETE" && (
        <Dialog
          title={fill(text.deleteCallTitle, {
            title: call.title?.trim() || text.untitledCall,
          })}
          close={() => setDialog(null)}
        >
          <div className="gm-stack">
            {deleteRefused === null ? (
              <p>{text.deleteCallBody}</p>
            ) : (
              <Refused message={deleteRefused} />
            )}
            <Refused message={deleteRun.error} />
            <div className="gm-actions">
              <Button onClick={() => setDialog(null)} disabled={deleteRun.busy}>
                {text.deleteCallKeep}
              </Button>
              {deleteRefused === null && (
                <Button
                  kind="danger"
                  disabled={deleteRun.busy}
                  onClick={deleteCall}
                >
                  <Trash2 size={15} aria-hidden />
                  {deleteRun.busy
                    ? strings.common.saving
                    : text.deleteCallConfirm}
                </Button>
              )}
            </div>
          </div>
        </Dialog>
      )}
      {dialog?.kind === "DELETE_APPLICATION" && (
        <Dialog
          title={fill(text.deleteApplicationTitle, { company: shownCompany })}
          close={() => setDialog(null)}
        >
          <div className="gm-stack">
            <p>{fill(text.deleteApplicationBody, { company: shownCompany })}</p>
            <p className="gm-note">{strings.application.deleteNote}</p>
            <Refused message={deleteApplicationRun.error} />
            <div className="gm-actions">
              <Button
                onClick={() => setDialog(null)}
                disabled={deleteApplicationRun.busy}
              >
                {text.deleteCallKeep}
              </Button>
              <Button
                kind="danger"
                disabled={
                  deleteApplicationRun.busy || deleteApplicationOff?.ok !== true
                }
                onClick={deleteApplication}
              >
                <Trash2 size={15} aria-hidden />
                {deleteApplicationRun.busy
                  ? strings.application.deleting
                  : text.deleteApplication}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
      {dialog?.kind === "JUDGE" && (
        <JudgeDialog
          condition={dialog.condition}
          startOutcome={dialog.outcome}
          companyName={companyName(companyId) ?? text.thisCompany}
          evidence={evidence}
          files={call.files}
          callId={callId}
          busy={judgeRun.busy}
          refusal={judgeRun.error}
          newId={generateId}
          onJudge={(input: JudgementInput) =>
            judgeRun.run(
              () =>
                toApplication(() =>
                  GrantApplication.actions.judgeCondition(input),
                ),
              text.judgementSaved,
            )
          }
          onOpenPage={openPage}
          onClose={() => setDialog(null)}
        />
      )}
      {page && (
        <PageDialog
          key={`${page.ref.documentId}:${page.ref.fileId ?? ""}:${page.ref.page}`}
          page={page.ref}
          words={page.words}
          onClose={() => setPage(null)}
        />
      )}
    </div>
  );
}
