import { FilePreviewDialog } from "./FilePreviewDialog.js";
import { useEffect, useId, useMemo, useState } from "react";
import {
  useAttachments,
  usePHToast,
  useRenownAuth,
} from "@powerhousedao/reactor-browser";
import { generateId } from "document-model";
import type { ActionOf } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import { GrantCompany } from "document-models/grant-company";
import { GrantEvidence } from "document-models/grant-evidence";
import { GrantSettings } from "document-models/grant-settings";
import {
  Building2,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  TriangleAlert,
  Upload,
} from "lucide-react";
import type {
  CompanyAward,
  CompanyFact,
  CompanySigner,
  DriveCompanyEntry,
  EvidenceDocument,
} from "../lib/companies.js";
import {
  evidenceOutsideCompanies,
  evidenceTitle,
  formatFactValue,
  planFactSave,
  primaryFactForKey,
} from "../lib/companies.js";
import { fill } from "../lib/call/text.js";
import {
  arrangeFacts,
  companyCounts,
  filesNeedingLookFirst,
} from "../lib/company-view.js";
import { formatDay, formatDayHere, todayHere } from "../lib/dates.js";
import { formatDispatchErrors } from "../lib/errors.js";
import { usedByNames } from "../lib/evidence.js";
import type { ApplicationUse } from "../lib/evidence.js";
import { dialogOf, thingOf, useOnce } from "../lib/once.js";
import type { SettingsPerson } from "../lib/settings.js";
import { displayActor } from "../lib/settings.js";
import {
  Button,
  Callout,
  CompanySizeBadge,
  Dialog,
  Panel,
} from "../ui/components.js";
import { strings } from "../ui/strings.js";
import { euros, isCompanySize, sourceKinds } from "../ui/vocabulary.js";
import { AwardDialog } from "./AwardDialog.js";
import type { AwardFormValues } from "./AwardDialog.js";
import { CompanyOverview, SectionLinks } from "./company/CompanyOverview.js";
import type { CompanySection } from "./company/CompanyOverview.js";
import { DeleteCompanyDialog } from "./company/DeleteCompanyDialog.js";
import { DeleteEvidenceDialog } from "./company/DeleteEvidenceDialog.js";
import { EvidenceRow } from "./company/EvidenceRow.js";
import { FactRow, factTitle } from "./company/FactRow.js";
import type { SeePage } from "./company/FactRow.js";
import type { CitableFile } from "./company/SourceFields.js";
import { FindFacts } from "./company/FindFacts.js";
import { ProfilePanel } from "./company/ProfilePanel.js";
import { PageDialog } from "./company/PageDialog.js";
import { CreateCompanyDialog } from "./CreateCompanyDialog.js";
import { EditEvidenceDialog } from "./EditEvidenceDialog.js";
import { FactDialog } from "./FactDialog.js";
import type { FactFormValues } from "./FactDialog.js";
import { SignerDialog } from "./SignerDialog.js";
import type { SignerFormValues } from "./SignerDialog.js";
import { UploadEvidenceDialog } from "./UploadEvidenceDialog.js";
import { useVaultDriveId } from "./data/useVaultNotes.js";
import { useDriveDocuments, useEditorRecord } from "./data/driveData.js";

type CompanyAction = ActionOf<typeof GrantCompany>;

/** How often the screen looks at the clock, so "reading" turns into "didn't finish" on its own. */
const CLOCK_MS = 60_000;

type CompanyScreenProps = {
  driveId: string;
  companies: readonly DriveCompanyEntry[];
  selectedCompanyId: string | null;
  onSelectCompany: (companyDocumentId: string) => void;
  people: readonly SettingsPerson[];
  /** A fact changed or was confirmed, so the company's open applications check again. */
  onFactsChanged?: (companyDocumentId: string) => void;
};

export function CompanyScreen({
  driveId,
  companies,
  selectedCompanyId,
  onSelectCompany,
  people,
  onFactsChanged,
}: CompanyScreenProps) {
  const [createOpen, setCreateOpen] = useState(false);

  const activeEntry =
    companies.length > 0
      ? (companies.find(
          (entry) => entry.company.header.id === selectedCompanyId,
        ) ?? companies[0])
      : undefined;

  if (!activeEntry) {
    return (
      <div className="gm-stack">
        <div className="gm-between ds-title">
          <h1 tabIndex={-1}>{strings.company.title}</h1>
          <Button kind="primary" onClick={() => setCreateOpen(true)}>
            <Plus size={16} aria-hidden />
            {strings.company.createCompany}
          </Button>
        </div>

        <Panel className="gm-stack">
          <div className="gm-row">
            <Building2 size={20} aria-hidden />
            <h2>{strings.company.noCompaniesTitle}</h2>
          </div>
          <p className="gm-note">{strings.company.noCompaniesBody}</p>
          <div className="gm-actions">
            <Button kind="primary" onClick={() => setCreateOpen(true)}>
              <Plus size={16} aria-hidden />
              {strings.company.createCompany}
            </Button>
          </div>
        </Panel>

        {createOpen && (
          <CreateCompanyDialog
            companies={companies}
            onCreated={onSelectCompany}
            onClose={() => setCreateOpen(false)}
          />
        )}
      </div>
    );
  }

  return (
    <>
      <CompanyDetail
        key={activeEntry.company.header.id}
        driveId={driveId}
        entry={activeEntry}
        companies={companies}
        onSelectCompany={onSelectCompany}
        onOpenCreateCompany={() => setCreateOpen(true)}
        people={people}
        onFactsChanged={onFactsChanged}
      />

      {createOpen && (
        <CreateCompanyDialog
          companies={companies}
          onCreated={onSelectCompany}
          onClose={() => setCreateOpen(false)}
        />
      )}
    </>
  );
}

type CompanyDetailProps = {
  driveId: string;
  entry: DriveCompanyEntry;
  companies: readonly DriveCompanyEntry[];
  onSelectCompany: (companyDocumentId: string) => void;
  onOpenCreateCompany: () => void;
  people: readonly SettingsPerson[];
  onFactsChanged?: (companyDocumentId: string) => void;
};

/** An award's source in one line: its kind, the evidence file by its title, the page, the link and the day it was seen. */
function sourceSummary(
  source: CompanyFact["source"],
  evidence: readonly EvidenceDocument[],
): string {
  const parts: string[] = [sourceKinds[source.kind]];
  if (source.kind === "EVIDENCE" && source.documentId) {
    const doc = evidence.find((each) => each.header.id === source.documentId);
    parts.push(
      doc === undefined
        ? strings.company.sourceDocumentGone
        : evidenceTitle(doc),
    );
  }
  if (source.page != null)
    parts.push(`${strings.common.pageLabel} ${source.page}`);
  if (source.url) parts.push(source.url);
  const seenDay = formatDayHere(source.seenAt);
  if (seenDay) parts.push(`${strings.common.seenOn} ${seenDay}`);
  return parts.join(" · ");
}

function formatAwardAmount(award: CompanyAward): string | null {
  if (award.amount == null) return null;
  const currency = award.currency?.toUpperCase() ?? "EUR";
  if (currency === "EUR") return euros(award.amount);
  return `${new Intl.NumberFormat("en-IE", { maximumFractionDigits: 2 }).format(award.amount)} ${currency}`;
}

function CompanyDetail({
  driveId,
  entry,
  companies,
  onSelectCompany,
  onOpenCreateCompany,
  people,
  onFactsChanged,
}: CompanyDetailProps) {
  const [liveCompanyDoc, dispatch] = useEditorRecord<
    typeof entry.company,
    CompanyAction
  >(entry.company);
  const attachments = useAttachments();
  const auth = useRenownAuth();
  const toast = usePHToast();
  const signedIn = Boolean(auth.address);

  const state = liveCompanyDoc.state.global;

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);
  // The Now list counts days from the same day, so both screens agree on "expiring".
  const today = todayHere(new Date(nowMs));

  // What the deletion rule needs of every application in the drive.
  const driveDocuments = useDriveDocuments();
  const applicationDocs = useMemo(
    () =>
      (driveDocuments ?? []).filter(GrantApplication.utils.isDocumentOfType),
    [driveDocuments],
  );
  const applications = useMemo<ApplicationUse[]>(
    () =>
      applicationDocs.map((doc) => ({
        id: doc.header.id,
        name: doc.header.name.trim() || strings.company.untitledApplication,
        stage: doc.state.global.stage,
        closedOn: doc.state.global.closedOn,
        keepFilesUntil: doc.state.global.keepFilesUntil,
        result: doc.state.global.result,
        rows: doc.state.global.rows,
        judgements: doc.state.global.judgements,
        packages: doc.state.global.packages,
      })),
    [applicationDocs],
  );
  // Every evidence file in the drive: a source may cite another company's file.
  const allEvidence = useMemo(
    () => (driveDocuments ?? []).filter(GrantEvidence.utils.isDocumentOfType),
    [driveDocuments],
  );
  const looseEvidence = useMemo(
    () => evidenceOutsideCompanies(companies, allEvidence),
    [companies, allEvidence],
  );
  const personalFileNames = useMemo(
    () =>
      allEvidence
        .filter((doc) => doc.state.global.personal)
        .map((doc) => doc.header.name),
    [allEvidence],
  );
  const citableFiles = useMemo<CitableFile[]>(() => {
    const ours = new Set(entry.evidence.map((doc) => doc.header.id));
    return [
      ...entry.evidence,
      ...allEvidence.filter((doc) => !ours.has(doc.header.id)),
    ].map((doc) => ({
      id: doc.header.id,
      title: evidenceTitle(doc),
      otherCompany: !ours.has(doc.header.id),
    }));
  }, [entry.evidence, allEvidence]);
  const settingsId =
    (driveDocuments ?? []).find(GrantSettings.utils.isDocumentOfType)?.header
      .id ?? null;
  const hasVault = useVaultDriveId() !== null;
  const mayDecide = people.some(
    (person) =>
      person.mayDecide &&
      person.address?.trim().toLowerCase() === auth.address?.toLowerCase(),
  );
  const applyingAsThis = applicationDocs
    .filter((doc) => doc.state.global.companyId === entry.company.header.id)
    .map(
      (doc) => doc.header.name.trim() || strings.company.untitledApplication,
    );

  const sizeFact = primaryFactForKey(state.facts, "SIZE");
  const countryFact = primaryFactForKey(state.facts, "COUNTRY");
  const regionFact = primaryFactForKey(state.facts, "REGION");

  const [error, setError] = useState<string>();
  const [dialogError, setDialogError] = useState<string>();

  const [factDialog, setFactDialog] = useState<
    { mode: "add" } | { mode: "edit"; fact: CompanyFact } | null
  >(null);
  const [removingFact, setRemovingFact] = useState<CompanyFact | null>(null);

  const [awardDialog, setAwardDialog] = useState<
    { mode: "add" } | { mode: "edit"; award: CompanyAward } | null
  >(null);
  const [removingAward, setRemovingAward] = useState<CompanyAward | null>(null);

  const [signerDialog, setSignerDialog] = useState<
    { mode: "add" } | { mode: "edit"; signer: CompanySigner } | null
  >(null);
  const [removingSigner, setRemovingSigner] = useState<CompanySigner | null>(
    null,
  );

  const [seeingPage, setSeeingPage] = useState<SeePage | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [editingEvidence, setEditingEvidence] =
    useState<EvidenceDocument | null>(null);
  const [viewingEvidence, setViewingEvidence] =
    useState<EvidenceDocument | null>(null);
  const [deletingEvidence, setDeletingEvidence] =
    useState<EvidenceDocument | null>(null);
  const [deletingCompany, setDeletingCompany] = useState(false);

  const factsChanged = () => onFactsChanged?.(entry.company.header.id);

  const once = useOnce();
  function runCompanyAction(
    actionOrActions: CompanyAction | CompanyAction[],
    onApplied?: () => void,
    onRejected?: (message: string) => void,
  ) {
    setError(undefined);
    setDialogError(undefined);
    // Only a dialog hears of its own refusal.
    const thing = onRejected ? dialogOf : thingOf;
    once(thing(actionOrActions), (over) =>
      dispatch(
        actionOrActions,
        (errors) => {
          over();
          const message = formatDispatchErrors(errors, { signedIn });
          setError(message);
          onRejected?.(message);
          toast?.(message, { type: "error" });
        },
        (_nextDoc, { rejected }) => {
          over();
          if (rejected.length === 0) {
            toast?.(strings.settings.savedToast, { type: "success" });
            onApplied?.();
          }
        },
      ),
    );
  }

  function handleSaveFact(values: FactFormValues) {
    // Nothing changed sends nothing, so a confirmed fact keeps its
    // confirmation. A confirmed fact that changes is replaced in one step
    // (ADR 0013), and a model's value keeps its source and its mark.
    const plan = planFactSave(
      factDialog?.mode === "edit" ? factDialog.fact : undefined,
      values,
      { id: generateId(), now: new Date().toISOString() },
    );
    if (plan.kind === "NOTHING") {
      setFactDialog(null);
      toast?.(strings.company.nothingChanged, { type: "info" });
      return;
    }
    // A value that is the person's own is confirmed in the same step.
    const id = plan.input.id;
    runCompanyAction(
      plan.confirm
        ? [
            GrantCompany.actions.setFact(plan.input),
            GrantCompany.actions.confirmFact({ id }),
          ]
        : GrantCompany.actions.setFact(plan.input),
      () => {
        setFactDialog(null);
        factsChanged();
      },
      (message) => setDialogError(message),
    );
  }

  function handleSaveAward(values: AwardFormValues) {
    const existing = awardDialog?.mode === "edit" ? awardDialog.award : null;
    runCompanyAction(
      GrantCompany.actions.setAward({
        id: existing?.id ?? generateId(),
        programme: values.programme,
        project: values.project,
        awardedOn: values.awardedOn,
        amount: values.amount,
        currency: values.currency,
        // A source left as it was stays exactly as it was.
        source: values.source ??
          existing?.source ?? {
            kind: "PERSON",
            seenAt: new Date().toISOString(),
          },
      }),
      () => setAwardDialog(null),
      (message) => setDialogError(message),
    );
  }

  function handleSaveSigner(values: SignerFormValues) {
    const id =
      signerDialog?.mode === "edit" ? signerDialog.signer.id : generateId();
    runCompanyAction(
      GrantCompany.actions.setSigner({
        id,
        name: values.name,
        role: values.role,
      }),
      () => setSignerDialog(null),
      (message) => setDialogError(message),
    );
  }

  async function handleDownloadEvidence(ev: EvidenceDocument) {
    const file = ev.state.global.file;
    if (!file || !attachments) return;
    setError(undefined);
    try {
      await attachments.saveAttachment(
        { documentId: ev.header.id, ref: file.ref },
        { fileName: file.name, mimeType: file.mimeType },
      );
    } catch (err) {
      const message = formatDispatchErrors(
        [err instanceof Error ? err : new Error(String(err))],
        { signedIn },
      );
      setError(message);
      toast?.(message, { type: "error" });
    }
  }

  const subtitleParts = [countryFact?.value, regionFact?.value].filter(Boolean);
  const evidenceCountLabel =
    entry.evidence.length === 1
      ? strings.company.filesCountOne
      : `${entry.evidence.length} ${strings.company.filesCountMany}`;

  // A company holds tens of facts and files: arranging them each render is cheap.
  const arranged = arrangeFacts(state.facts);
  const counts = companyCounts(
    state.facts,
    entry.evidence.map((ev) => ev.state.global),
    today,
  );
  const orderedEvidence = filesNeedingLookFirst(
    entry.evidence,
    (ev) => ev.state.global,
    today,
  );

  // Section links and the overview move focus to a heading on this screen.
  const idBase = useId();
  const targetId = (name: string) => `${idBase}-${name}`;
  function goTo(name: string) {
    const target = document.getElementById(targetId(name));
    if (!target) return;
    target.focus({ preventScroll: true });
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({
      block: "start",
      behavior: still ? "auto" : "smooth",
    });
  }
  const sections: CompanySection[] = [
    {
      id: "profile",
      label: strings.company.profile.heading,
      count: (state.profile ?? state.proposedProfile)?.lines.length ?? 0,
    },
    {
      id: "facts",
      label: strings.company.factsHeading,
      count: state.facts.length,
    },
    {
      id: "files",
      label: strings.company.evidenceHeading,
      count: entry.evidence.length,
    },
    ...(looseEvidence.length > 0
      ? [
          {
            id: "loose",
            label: strings.company.looseEvidenceHeading,
            count: looseEvidence.length,
          },
        ]
      : []),
    {
      id: "signers",
      label: strings.company.signersHeading,
      count: state.signers.length,
    },
    {
      id: "awards",
      label: strings.company.awardsHeading,
      count: state.awards.length,
    },
  ];

  function openCorrect(fact: CompanyFact) {
    setDialogError(undefined);
    setFactDialog({ mode: "edit", fact });
  }
  function confirmFact(fact: CompanyFact) {
    runCompanyAction(
      GrantCompany.actions.confirmFact({ id: fact.id }),
      factsChanged,
    );
  }
  function renderFact(fact: CompanyFact) {
    return (
      <FactRow
        key={fact.id}
        fact={fact}
        evidence={allEvidence}
        confirmedByName={
          fact.confirmedBy != null
            ? displayActor(people, fact.confirmedBy)
            : undefined
        }
        onSeePage={setSeeingPage}
        onCorrect={openCorrect}
        onRemove={setRemovingFact}
        onConfirm={confirmFact}
      />
    );
  }
  function renderEvidence(ev: EvidenceDocument) {
    return (
      <EvidenceRow
        key={ev.header.id}
        doc={ev}
        today={today}
        nowMs={nowMs}
        applications={applications}
        signedIn={signedIn}
        canDownload={Boolean(attachments)}
        onEdit={() => setEditingEvidence(ev)}
        onDownload={() => void handleDownloadEvidence(ev)}
        onView={() => setViewingEvidence(ev)}
        onDelete={() => setDeletingEvidence(ev)}
        onError={(message) => {
          setError(message);
          toast?.(message, { type: "error" });
        }}
        onSaved={(message) => toast?.(message, { type: "success" })}
      />
    );
  }

  return (
    <div className="gm-stack gm-co">
      <header className="gm-between ds-title gm-co-head">
        <div className="gm-co-id">
          <h1 tabIndex={-1}>{entry.displayName}</h1>
          {(sizeFact && isCompanySize(sizeFact.value)) ||
          subtitleParts.length > 0 ? (
            <div className="gm-row gm-wrap-row">
              {sizeFact && isCompanySize(sizeFact.value) ? (
                <CompanySizeBadge value={sizeFact.value} />
              ) : null}
              {subtitleParts.length > 0 ? (
                <span className="gm-note">{subtitleParts.join(" · ")}</span>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="gm-row gm-wrap-row gm-co-head-actions">
          <Button onClick={onOpenCreateCompany}>
            <Plus size={16} aria-hidden />
            {strings.company.createCompany}
          </Button>
          <Button
            kind="primary"
            disabled={entry.folderId === null}
            onClick={() => setUploadOpen(true)}
          >
            <Upload size={16} aria-hidden />
            {strings.company.uploadFile}
          </Button>
        </div>
      </header>

      {companies.length > 1 ? (
        // Chosen by id: two companies may go by the same name.
        <div
          className="gm-segment"
          role="group"
          aria-label={strings.company.selectCompany}
        >
          {companies.map((each) => (
            <button
              type="button"
              key={each.company.header.id}
              aria-pressed={each.company.header.id === entry.company.header.id}
              onClick={() => onSelectCompany(each.company.header.id)}
            >
              {each.displayName}
            </button>
          ))}
        </div>
      ) : null}

      {entry.folderId === null ? (
        <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
          {strings.company.noFolderUpload}
        </Callout>
      ) : null}

      {!signedIn ? (
        <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
          {strings.common.signInNotice}
        </Callout>
      ) : null}

      {error ? (
        <Callout
          tone="red"
          role="alert"
          icon={<ShieldAlert size={18} aria-hidden />}
        >
          {error}
        </Callout>
      ) : null}

      <CompanyOverview counts={counts} onJump={goTo} />

      <SectionLinks sections={sections} onGo={goTo} />

      <ProfilePanel
        state={state}
        headingId={targetId("profile")}
        nowMs={nowMs}
        mayDecide={mayDecide}
        hasVault={hasVault}
        confirmedByName={
          state.profile == null
            ? null
            : displayActor(people, state.profile.confirmedBy)
        }
        onAsk={() =>
          runCompanyAction(
            GrantCompany.actions.requestProfile({
              at: new Date().toISOString(),
            }),
          )
        }
        onConfirm={(lines) =>
          runCompanyAction(
            GrantCompany.actions.confirmProfile({
              lines,
              at: new Date().toISOString(),
            }),
          )
        }
        onDismiss={() =>
          runCompanyAction(
            GrantCompany.actions.dismissProfile({
              at: new Date().toISOString(),
            }),
          )
        }
        onLeaveOut={(noteId, leftOut) =>
          runCompanyAction(
            GrantCompany.actions.leaveOutNote({ noteId, leftOut }),
          )
        }
      />

      {/* Company facts */}
      <section className="gm-co-section" aria-labelledby={targetId("facts")}>
        <div className="gm-between">
          <h2 id={targetId("facts")} tabIndex={-1}>
            {strings.company.factsHeading}
          </h2>
          <Button
            onClick={() => {
              setDialogError(undefined);
              setFactDialog({ mode: "add" });
            }}
          >
            <Plus size={15} aria-hidden />
            {strings.company.addFact}
          </Button>
        </div>

        <div id={targetId("missing")} tabIndex={-1} className="gm-co-target">
          <FindFacts
            facts={state.facts}
            factsAskedAt={state.factsAskedAt}
            factsOutcome={state.factsOutcome}
            nowMs={nowMs}
            onAsk={() =>
              runCompanyAction(
                GrantCompany.actions.requestFacts({
                  at: new Date().toISOString(),
                }),
              )
            }
          />
        </div>

        {state.facts.length === 0 ? (
          <Panel>
            <p className="gm-note">{strings.company.noFacts}</p>
          </Panel>
        ) : null}

        {arranged.toConfirm.length > 0 ? (
          <section
            className="gm-co-waiting"
            aria-labelledby={targetId("toConfirm")}
          >
            <div className="gm-stack-sm">
              <h3 id={targetId("toConfirm")} tabIndex={-1}>
                {strings.company.toConfirmHeading}
              </h3>
              <p className="gm-note">{strings.company.toConfirmNote}</p>
            </div>
            <ul className="gm-co-facts">
              {arranged.toConfirm.map(renderFact)}
            </ul>
          </section>
        ) : null}

        {arranged.groups.length > 0 ? (
          <Panel className="gm-co-register">
            {arranged.groups.map(({ group, facts }) => (
              <section
                key={group}
                className="gm-co-group"
                aria-labelledby={targetId(`group-${group}`)}
              >
                <h3 id={targetId(`group-${group}`)}>
                  {strings.company.factGroups[group]}
                </h3>
                <ul className="gm-co-facts">{facts.map(renderFact)}</ul>
              </section>
            ))}
          </Panel>
        ) : null}
      </section>

      {/* Evidence files */}
      <section className="gm-co-section" aria-labelledby={targetId("files")}>
        <div className="gm-between">
          <div className="gm-row gm-wrap-row">
            <h2 id={targetId("files")} tabIndex={-1}>
              {strings.company.evidenceHeading}
            </h2>
            <span className="gm-note">{evidenceCountLabel}</span>
          </div>
          <Button
            disabled={entry.folderId === null}
            onClick={() => setUploadOpen(true)}
          >
            <Upload size={15} aria-hidden />
            {strings.company.uploadFile}
          </Button>
        </div>

        {entry.evidence.length === 0 ? (
          <Panel>
            <p className="gm-note">{strings.company.noEvidence}</p>
          </Panel>
        ) : (
          <div className="gm-co-files">
            {orderedEvidence.map(renderEvidence)}
          </div>
        )}

        {entry.evidence.some((ev) => ev.state.global.personal) ? (
          <p className="gm-note">{strings.company.deletionByJobNote}</p>
        ) : null}
      </section>

      {looseEvidence.length > 0 ? (
        <section className="gm-co-section" aria-labelledby={targetId("loose")}>
          <div className="gm-stack-sm">
            <h2 id={targetId("loose")} tabIndex={-1}>
              {strings.company.looseEvidenceHeading}
            </h2>
            <p className="gm-note">{strings.company.looseEvidenceNote}</p>
          </div>
          <div className="gm-co-files">{looseEvidence.map(renderEvidence)}</div>
        </section>
      ) : null}

      {/* Signers and Past awards */}
      <div className="gm-grid-two">
        <Panel className="gm-stack-sm">
          <div className="gm-between">
            <h2 id={targetId("signers")} tabIndex={-1} className="gm-co-target">
              {strings.company.signersHeading}
            </h2>
            <Button
              onClick={() => {
                setDialogError(undefined);
                setSignerDialog({ mode: "add" });
              }}
            >
              <Plus size={15} aria-hidden />
              {strings.company.addSigner}
            </Button>
          </div>

          {state.signers.length === 0 ? (
            <p className="gm-note">{strings.company.noSigners}</p>
          ) : (
            <ul className="gm-co-mini-list">
              {state.signers.map((sig) => (
                <li key={sig.id} className="gm-co-mini">
                  <div className="gm-co-mini-body">
                    <strong>{sig.name}</strong>
                    {sig.role ? <p className="gm-note">{sig.role}</p> : null}
                  </div>
                  <div className="gm-co-actions">
                    <Button
                      kind="quiet"
                      iconOnly
                      aria-label={fill(strings.company.editNamed, {
                        name: sig.name,
                      })}
                      title={strings.common.edit}
                      onClick={() => {
                        setDialogError(undefined);
                        setSignerDialog({ mode: "edit", signer: sig });
                      }}
                    >
                      <Pencil size={16} aria-hidden />
                    </Button>
                    <Button
                      kind="quiet"
                      iconOnly
                      className="gm-co-remove"
                      aria-label={fill(strings.company.removeNamed, {
                        name: sig.name,
                      })}
                      title={strings.common.remove}
                      onClick={() => setRemovingSigner(sig)}
                    >
                      <Trash2 size={16} aria-hidden />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel className="gm-stack-sm">
          <div className="gm-between">
            <h2 id={targetId("awards")} tabIndex={-1} className="gm-co-target">
              {strings.company.awardsHeading}
            </h2>
            <Button
              onClick={() => {
                setDialogError(undefined);
                setAwardDialog({ mode: "add" });
              }}
            >
              <Plus size={15} aria-hidden />
              {strings.company.addAward}
            </Button>
          </div>

          {state.awards.length === 0 ? (
            <p className="gm-note">{strings.company.noAwards}</p>
          ) : (
            <ul className="gm-co-mini-list">
              {state.awards.map((award) => {
                const amountLabel = formatAwardAmount(award);
                return (
                  <li key={award.id} className="gm-co-mini">
                    <div className="gm-co-mini-body">
                      <div className="gm-between">
                        <strong>{award.project}</strong>
                        {amountLabel ? (
                          <span className="gm-money">{amountLabel}</span>
                        ) : null}
                      </div>
                      <p className="gm-note">
                        {award.programme} · {formatDay(award.awardedOn)} ·{" "}
                        {sourceSummary(award.source, allEvidence)}
                      </p>
                      {award.source.quote ? (
                        <blockquote className="gm-co-quote">
                          “{award.source.quote}”
                        </blockquote>
                      ) : null}
                    </div>
                    <div className="gm-co-actions">
                      <Button
                        kind="quiet"
                        iconOnly
                        aria-label={fill(strings.company.editNamed, {
                          name: award.project,
                        })}
                        title={strings.common.edit}
                        onClick={() => {
                          setDialogError(undefined);
                          setAwardDialog({ mode: "edit", award });
                        }}
                      >
                        <Pencil size={16} aria-hidden />
                      </Button>
                      <Button
                        kind="quiet"
                        iconOnly
                        className="gm-co-remove"
                        aria-label={fill(strings.company.removeNamed, {
                          name: award.project,
                        })}
                        title={strings.common.remove}
                        onClick={() => setRemovingAward(award)}
                      >
                        <Trash2 size={16} aria-hidden />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>

      {/* Deleting the company sits apart from the daily work, behind its own confirmation. */}
      <section className="gm-co-danger" aria-labelledby={targetId("delete")}>
        <div className="gm-stack-sm">
          <h2 id={targetId("delete")}>
            {strings.company.deleteCompanyZoneHeading}
          </h2>
          <p className="gm-note">{strings.company.deleteCompanyZoneNote}</p>
        </div>
        <Button kind="danger" onClick={() => setDeletingCompany(true)}>
          <Trash2 size={16} aria-hidden />
          {strings.company.deleteCompanyAction}
        </Button>
      </section>

      {/* Dialogs */}
      {factDialog && (
        <FactDialog
          existing={factDialog.mode === "edit" ? factDialog.fact : undefined}
          files={citableFiles}
          externalError={dialogError}
          onSave={handleSaveFact}
          onClose={() => setFactDialog(null)}
        />
      )}

      {removingFact && (
        <Dialog
          title={strings.company.removeFactTitle}
          close={() => setRemovingFact(null)}
        >
          <div className="gm-stack">
            <p>
              <strong>{factTitle(removingFact)}</strong>:{" "}
              {formatFactValue(removingFact)}
            </p>
            <p className="gm-note">{strings.company.removeFactBody}</p>
            <div className="gm-actions">
              <Button onClick={() => setRemovingFact(null)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="danger"
                onClick={() =>
                  runCompanyAction(
                    GrantCompany.actions.removeFact({ id: removingFact.id }),
                    () => setRemovingFact(null),
                  )
                }
              >
                {strings.common.remove}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {awardDialog && (
        <AwardDialog
          existing={awardDialog.mode === "edit" ? awardDialog.award : undefined}
          files={citableFiles}
          externalError={dialogError}
          onSave={handleSaveAward}
          onClose={() => setAwardDialog(null)}
        />
      )}

      {removingAward && (
        <Dialog
          title={strings.company.removeAwardTitle}
          close={() => setRemovingAward(null)}
        >
          <div className="gm-stack">
            <p>
              <strong>{removingAward.project}</strong> (
              {removingAward.programme})
            </p>
            <p className="gm-note">{strings.company.removeAwardBody}</p>
            <div className="gm-actions">
              <Button onClick={() => setRemovingAward(null)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="danger"
                onClick={() =>
                  runCompanyAction(
                    GrantCompany.actions.removeAward({ id: removingAward.id }),
                    () => setRemovingAward(null),
                  )
                }
              >
                {strings.common.remove}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {signerDialog && (
        <SignerDialog
          existing={
            signerDialog.mode === "edit" ? signerDialog.signer : undefined
          }
          externalError={dialogError}
          onSave={handleSaveSigner}
          onClose={() => setSignerDialog(null)}
        />
      )}

      {removingSigner && (
        <Dialog
          title={strings.company.removeSignerTitle}
          close={() => setRemovingSigner(null)}
        >
          <div className="gm-stack">
            <p>
              <strong>{removingSigner.name}</strong>
            </p>
            <p className="gm-note">{strings.company.removeSignerBody}</p>
            <div className="gm-actions">
              <Button onClick={() => setRemovingSigner(null)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="danger"
                onClick={() =>
                  runCompanyAction(
                    GrantCompany.actions.removeSigner({
                      id: removingSigner.id,
                    }),
                    () => setRemovingSigner(null),
                  )
                }
              >
                {strings.common.remove}
              </Button>
            </div>
          </div>
        </Dialog>
      )}

      {uploadOpen && entry.folderId !== null && (
        <UploadEvidenceDialog
          driveId={driveId}
          companyFolderId={entry.folderId}
          personalFileNames={personalFileNames}
          existingEvidence={entry.evidence.map((ev) => ({
            ref: ev.state.global.file?.ref ?? null,
            title: evidenceTitle(ev),
          }))}
          onClose={() => setUploadOpen(false)}
        />
      )}

      {seeingPage && (
        <PageDialog
          documentId={seeingPage.documentId}
          title={seeingPage.title}
          page={seeingPage.page}
          quote={seeingPage.quote}
          onClose={() => setSeeingPage(null)}
        />
      )}

      {editingEvidence && (
        <EditEvidenceDialog
          evidenceDoc={editingEvidence}
          personalFileNames={personalFileNames}
          onClose={() => setEditingEvidence(null)}
        />
      )}

      {viewingEvidence?.state.global.file && (
        <FilePreviewDialog
          documentId={viewingEvidence.header.id}
          fileRef={viewingEvidence.state.global.file.ref}
          name={viewingEvidence.state.global.file.name}
          mimeType={viewingEvidence.state.global.file.mimeType}
          onDownload={() => void handleDownloadEvidence(viewingEvidence)}
          onClose={() => setViewingEvidence(null)}
        />
      )}

      {deletingEvidence && (
        <DeleteEvidenceDialog
          doc={deletingEvidence}
          usedBy={usedByNames(deletingEvidence.header.id, applications)}
          settingsId={settingsId}
          onClose={() => setDeletingEvidence(null)}
        />
      )}

      {deletingCompany && (
        <DeleteCompanyDialog
          companyId={entry.company.header.id}
          name={entry.displayName}
          usedBy={applyingAsThis}
          files={entry.evidence.length}
          onClose={() => setDeletingCompany(false)}
        />
      )}
    </div>
  );
}
