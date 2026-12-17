import { useEffect, useMemo, useState } from "react";
import {
  useAttachments,
  usePHToast,
  useRenownAuth,
} from "@powerhousedao/reactor-browser";
import { generateId } from "document-model";
import type { ActionOf } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import { GrantCompany } from "document-models/grant-company";
import {
  Building2,
  CircleCheck,
  FilePenLine,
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
  evidenceTitle,
  factSourceView,
  primaryFactForKey,
} from "../lib/companies.js";
import { formatDay, formatDayHere, todayHere } from "../lib/dates.js";
import { formatDispatchErrors } from "../lib/errors.js";
import type { ApplicationUse } from "../lib/evidence.js";
import type { SettingsPerson } from "../lib/settings.js";
import { displayActor } from "../lib/settings.js";
import {
  Button,
  Callout,
  CompanySizeBadge,
  ConfirmationMarker,
  Dialog,
  Panel,
  Segment,
} from "../ui/components.js";
import { strings } from "../ui/strings.js";
import {
  euros,
  factKeys,
  isCompanySize,
  sourceKinds,
} from "../ui/vocabulary.js";
import { AwardDialog } from "./AwardDialog.js";
import type { AwardFormValues } from "./AwardDialog.js";
import { EvidenceRow } from "./company/EvidenceRow.js";
import { FactSource } from "./company/FactSource.js";
import { FindFacts } from "./company/FindFacts.js";
import { PageDialog } from "./company/PageDialog.js";
import { CreateCompanyDialog } from "./CreateCompanyDialog.js";
import { EditEvidenceDialog } from "./EditEvidenceDialog.js";
import { FactDialog } from "./FactDialog.js";
import type { FactFormValues } from "./FactDialog.js";
import { SignerDialog } from "./SignerDialog.js";
import type { SignerFormValues } from "./SignerDialog.js";
import { UploadEvidenceDialog } from "./UploadEvidenceDialog.js";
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
  allDriveNodeNames: readonly string[];
};

export function CompanyScreen({
  driveId,
  companies,
  selectedCompanyId,
  onSelectCompany,
  people,
  allDriveNodeNames,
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
        allDriveNodeNames={allDriveNodeNames}
      />

      {createOpen && (
        <CreateCompanyDialog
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
  allDriveNodeNames: readonly string[];
};

function factTitle(fact: CompanyFact): string {
  if (fact.key === "OTHER" && fact.label?.trim()) {
    return fact.label.trim();
  }
  return factKeys[fact.key];
}

function sourceSummary(source: CompanyFact["source"]): string {
  const parts: string[] = [sourceKinds[source.kind]];
  if (source.page != null)
    parts.push(`${strings.common.pageLabel} ${source.page}`);
  if (source.url) parts.push(source.url);
  if (source.documentId) parts.push(source.documentId);
  const seenDay = formatDayHere(source.seenAt);
  if (seenDay) parts.push(seenDay);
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
  allDriveNodeNames,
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
  const applications = useMemo<ApplicationUse[]>(
    () =>
      (driveDocuments ?? [])
        .filter(GrantApplication.utils.isDocumentOfType)
        .map((doc) => ({
          id: doc.header.id,
          name: doc.header.name.trim() || strings.company.untitledApplication,
          closedOn: doc.state.global.closedOn,
          keepFilesUntil: doc.state.global.keepFilesUntil,
          result: doc.state.global.result,
          rows: doc.state.global.rows,
        })),
    [driveDocuments],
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

  const [seeingPage, setSeeingPage] = useState<{
    documentId: string;
    title: string;
    page: number;
    quote: string | null;
  } | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [editingEvidence, setEditingEvidence] =
    useState<EvidenceDocument | null>(null);

  function runCompanyAction(
    actionOrActions: CompanyAction | CompanyAction[],
    onApplied?: () => void,
    onRejected?: (message: string) => void,
  ) {
    setError(undefined);
    setDialogError(undefined);
    dispatch(
      actionOrActions,
      (errors) => {
        const message = formatDispatchErrors(errors, { signedIn });
        setError(message);
        onRejected?.(message);
        toast?.(message, { type: "error" });
      },
      (_nextDoc, { rejected }) => {
        if (rejected.length === 0) {
          toast?.(strings.settings.savedToast, { type: "success" });
          onApplied?.();
        }
      },
    );
  }

  function handleSaveFact(values: FactFormValues) {
    const now = new Date().toISOString();
    const source = {
      kind: "PERSON" as const,
      quote: values.quote,
      seenAt: now,
    };

    if (factDialog?.mode === "edit") {
      const existing = factDialog.fact;
      if (existing.confirmedBy != null) {
        // Per ADR 0013, a confirmed fact does not change in place: remove it
        // first and set a new fact with a fresh id. Value shape is validated in
        // FactDialog before this batch is dispatched.
        runCompanyAction(
          [
            GrantCompany.actions.removeFact({ id: existing.id }),
            GrantCompany.actions.setFact({
              id: generateId(),
              key: values.key,
              label: values.label,
              year: values.year,
              value: values.value,
              source,
            }),
          ],
          () => setFactDialog(null),
          (message) => setDialogError(message),
        );
        return;
      }

      runCompanyAction(
        GrantCompany.actions.setFact({
          id: existing.id,
          key: values.key,
          label: values.label,
          year: values.year,
          value: values.value,
          source,
        }),
        () => setFactDialog(null),
        (message) => setDialogError(message),
      );
      return;
    }

    runCompanyAction(
      GrantCompany.actions.setFact({
        id: generateId(),
        key: values.key,
        label: values.label,
        year: values.year,
        value: values.value,
        source,
      }),
      () => setFactDialog(null),
      (message) => setDialogError(message),
    );
  }

  function handleSaveAward(values: AwardFormValues) {
    const id =
      awardDialog?.mode === "edit" ? awardDialog.award.id : generateId();
    runCompanyAction(
      GrantCompany.actions.setAward({
        id,
        programme: values.programme,
        project: values.project,
        awardedOn: values.awardedOn,
        amount: values.amount,
        currency: values.currency,
        source: {
          kind: "PERSON",
          quote: values.quote,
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

  return (
    <div className="gm-stack">
      <div className="gm-between ds-title">
        <div>
          <h1 tabIndex={-1}>{entry.displayName}</h1>
          {subtitleParts.length > 0 && (
            <p className="gm-note">{subtitleParts.join(" · ")}</p>
          )}
        </div>
        <div className="gm-row gm-wrap-row">
          {sizeFact && isCompanySize(sizeFact.value) && (
            <CompanySizeBadge value={sizeFact.value} />
          )}
          <Button onClick={onOpenCreateCompany}>
            <Plus size={16} aria-hidden />
            {strings.company.createCompany}
          </Button>
          <Button kind="primary" onClick={() => setUploadOpen(true)}>
            <Upload size={16} aria-hidden />
            {strings.company.uploadFile}
          </Button>
        </div>
      </div>

      {companies.length > 1 && (
        <Segment
          label={strings.company.selectCompany}
          items={companies.map((c) => c.displayName)}
          value={entry.displayName}
          change={(name) => {
            const match = companies.find((c) => c.displayName === name);
            if (match) onSelectCompany(match.company.header.id);
          }}
        />
      )}

      {!signedIn && (
        <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
          {strings.common.signInNotice}
        </Callout>
      )}

      {error && (
        <Callout
          tone="red"
          role="alert"
          icon={<ShieldAlert size={18} aria-hidden />}
        >
          {error}
        </Callout>
      )}

      {/* Company facts */}
      <section className="gm-stack-sm">
        <div className="gm-between">
          <h2>{strings.company.factsHeading}</h2>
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

        <FindFacts
          facts={state.facts}
          factsAskedAt={state.factsAskedAt}
          nowMs={nowMs}
          onAsk={() =>
            runCompanyAction(
              GrantCompany.actions.requestFacts({
                at: new Date().toISOString(),
              }),
            )
          }
        />

        {state.facts.length === 0 ? (
          <Panel>
            <p className="gm-note">{strings.company.noFacts}</p>
          </Panel>
        ) : (
          state.facts.map((fact) => {
            const confirmed = fact.confirmedBy != null;
            const source = factSourceView(fact, entry.evidence);
            const pageOf = source.pageOf;
            const page = source.page;
            return (
              <Panel
                key={fact.id}
                unconfirmed={!confirmed}
                className="gm-stack-sm"
              >
                <div className="gm-between">
                  <div className="gm-row gm-wrap-row">
                    <h3>{factTitle(fact)}</h3>
                    {fact.year != null && (
                      <span className="gm-note">
                        {strings.company.yearLabel} {fact.year}
                      </span>
                    )}
                  </div>
                  <ConfirmationMarker
                    confirmed={confirmed}
                    confirmedBy={
                      confirmed
                        ? displayActor(people, fact.confirmedBy)
                        : undefined
                    }
                    maker={source.foundByModel ? "MODEL" : undefined}
                  />
                </div>

                <p className="gm-fact-val">{fact.value}</p>

                <FactSource
                  view={source}
                  onSeePage={
                    pageOf !== null && page !== null
                      ? () =>
                          setSeeingPage({
                            documentId: pageOf,
                            title:
                              source.documentTitle ??
                              strings.company.evidenceHeading,
                            page,
                            quote: source.quote,
                          })
                      : undefined
                  }
                />

                {source.foundByModel && !confirmed && (
                  <p className="gm-note">{strings.company.foundByAiNote}</p>
                )}

                <div className="gm-actions">
                  <Button kind="danger" onClick={() => setRemovingFact(fact)}>
                    <Trash2 size={15} aria-hidden />
                    {strings.company.removeFact}
                  </Button>
                  <Button
                    onClick={() => {
                      setDialogError(undefined);
                      setFactDialog({ mode: "edit", fact });
                    }}
                  >
                    <FilePenLine size={15} aria-hidden />
                    {strings.company.correctFact}
                  </Button>
                  {!confirmed && (
                    <Button
                      kind="primary"
                      onClick={() =>
                        runCompanyAction(
                          GrantCompany.actions.confirmFact({ id: fact.id }),
                        )
                      }
                    >
                      <CircleCheck size={15} aria-hidden />
                      {strings.company.confirmFact}
                    </Button>
                  )}
                </div>
              </Panel>
            );
          })
        )}
      </section>

      {/* Evidence files */}
      <Panel className="gm-stack">
        <div className="gm-between">
          <h2>{strings.company.evidenceHeading}</h2>
          <div className="gm-row gm-wrap-row">
            <span className="gm-note">{evidenceCountLabel}</span>
            <Button onClick={() => setUploadOpen(true)}>
              <Upload size={15} aria-hidden />
              {strings.company.uploadFile}
            </Button>
          </div>
        </div>

        {entry.evidence.length === 0 ? (
          <p className="gm-note">{strings.company.noEvidence}</p>
        ) : (
          <div className="gm-stack-sm">
            {entry.evidence.map((ev) => (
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
                onError={(message) => {
                  setError(message);
                  toast?.(message, { type: "error" });
                }}
                onSaved={(message) => toast?.(message, { type: "success" })}
              />
            ))}
          </div>
        )}

        {entry.evidence.some((ev) => ev.state.global.personal) && (
          <p className="gm-note">{strings.company.deletionByJobNote}</p>
        )}
      </Panel>

      {/* Signers and Past awards */}
      <div className="gm-grid-two">
        <Panel className="gm-stack-sm">
          <div className="gm-between">
            <h2>{strings.company.signersHeading}</h2>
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
            state.signers.map((sig) => (
              <div key={sig.id} className="gm-list-item gm-stack-sm">
                <div className="gm-between">
                  <div>
                    <strong>{sig.name}</strong>
                    {sig.role && <p className="gm-note">{sig.role}</p>}
                  </div>
                  <div className="gm-row">
                    <Button
                      onClick={() => {
                        setDialogError(undefined);
                        setSignerDialog({ mode: "edit", signer: sig });
                      }}
                    >
                      <Pencil size={15} aria-hidden />
                      {strings.common.edit}
                    </Button>
                    <Button
                      kind="danger"
                      onClick={() => setRemovingSigner(sig)}
                    >
                      <Trash2 size={15} aria-hidden />
                      {strings.common.remove}
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </Panel>

        <Panel className="gm-stack-sm">
          <div className="gm-between">
            <h2>{strings.company.awardsHeading}</h2>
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
            state.awards.map((award) => {
              const amountLabel = formatAwardAmount(award);
              return (
                <div key={award.id} className="gm-list-item gm-stack-sm">
                  <div className="gm-between">
                    <strong>{award.project}</strong>
                    {amountLabel && (
                      <span className="gm-money">{amountLabel}</span>
                    )}
                  </div>
                  <p className="gm-note">
                    {award.programme} · {formatDay(award.awardedOn)} ·{" "}
                    {sourceSummary(award.source)}
                  </p>
                  {award.source.quote && (
                    <p className="gm-note">“{award.source.quote}”</p>
                  )}
                  <div className="gm-actions">
                    <Button
                      onClick={() => {
                        setDialogError(undefined);
                        setAwardDialog({ mode: "edit", award });
                      }}
                    >
                      <Pencil size={15} aria-hidden />
                      {strings.common.edit}
                    </Button>
                    <Button
                      kind="danger"
                      onClick={() => setRemovingAward(award)}
                    >
                      <Trash2 size={15} aria-hidden />
                      {strings.common.remove}
                    </Button>
                  </div>
                </div>
              );
            })
          )}
        </Panel>
      </div>

      {/* Dialogs */}
      {factDialog && (
        <FactDialog
          existing={factDialog.mode === "edit" ? factDialog.fact : undefined}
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
              <strong>{factTitle(removingFact)}</strong>: {removingFact.value}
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

      {uploadOpen && (
        <UploadEvidenceDialog
          driveId={driveId}
          companyFolderId={entry.folderId}
          existingDocumentNames={allDriveNodeNames}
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
          existingDocumentNames={allDriveNodeNames}
          onClose={() => setEditingEvidence(null)}
        />
      )}
    </div>
  );
}
