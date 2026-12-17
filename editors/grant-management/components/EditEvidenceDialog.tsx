import { useState } from "react";
import type { FormEvent } from "react";
import { usePHToast, useRenownAuth } from "@powerhousedao/reactor-browser";
import { GrantEvidence } from "document-models/grant-evidence";
import { LockKeyhole, ShieldAlert, TriangleAlert } from "lucide-react";
import type { ActionOf } from "document-model";
import type { EvidenceDocument } from "../lib/companies.js";
import { dayPart, isDayString, toMidnightUtc } from "../lib/dates.js";
import {
  isAlwaysPrivateKind,
  needsPersonalFileName,
  nextPersonalFileName,
  privacyLabelsChanged,
  privacyLabelsForKind,
  privacyLabelsForPersonal,
} from "../lib/evidence.js";
import { formatDispatchErrors } from "../lib/errors.js";
import { Button, Callout, Dialog } from "../ui/components.js";
import { useDriveWrite, useEditorRecord } from "./data/driveData.js";
import { strings } from "../ui/strings.js";
import { evidenceKinds, isEvidenceKind } from "../ui/vocabulary.js";
import type { EvidenceKind } from "../ui/vocabulary.js";

const EVIDENCE_KIND_OPTIONS = Object.keys(evidenceKinds) as EvidenceKind[];
type EvidenceAction = ActionOf<typeof GrantEvidence>;

type EditEvidenceDialogProps = {
  evidenceDoc: EvidenceDocument;
  /** The names of the personal files in the drive, so a newly personal file gets the next neutral name. */
  personalFileNames: readonly string[];
  onClose: () => void;
};

/**
 * Edits one evidence document's kind, privacy labels and details. Kind and
 * privacy follow the upload dialog's rules: a CV or employment form is locked
 * always private, a personal file is always confidential, and marking a file
 * not confidential, or no longer personal, asks for explicit confirmation
 * first. A file that isn't personal goes by its title in the drive too.
 */
export function EditEvidenceDialog({
  evidenceDoc,
  personalFileNames,
  onClose,
}: EditEvidenceDialogProps) {
  const [liveDoc] = useEditorRecord<
    EvidenceDocument,
    ActionOf<typeof GrantEvidence>
  >(evidenceDoc);
  const write = useDriveWrite();
  const auth = useRenownAuth();
  const toast = usePHToast();
  const signedIn = Boolean(auth.address);

  const state = liveDoc.state.global;
  const savedKind = state.kind && isEvidenceKind(state.kind) ? state.kind : "";
  const saved = {
    kind: savedKind,
    confidential: state.confidential,
    personal: state.personal,
  };
  const kindLocked = isAlwaysPrivateKind(savedKind);

  const [title, setTitle] = useState(state.title ?? "");
  const [issuer, setIssuer] = useState(state.issuer ?? "");
  const [signedBy, setSignedBy] = useState(state.signedBy ?? "");
  const [issuedDay, setIssuedDay] = useState(dayPart(state.issuedOn));
  const [expiryDay, setExpiryDay] = useState(dayPart(state.validUntil));
  const [kind, setKind] = useState<EvidenceKind | "">(savedKind);
  const [confidential, setConfidential] = useState(state.confidential);
  const [personal, setPersonal] = useState(state.personal);
  const [confirmNotConfStep, setConfirmNotConfStep] = useState(false);
  const [confirmNotPersonalStep, setConfirmNotPersonalStep] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const alwaysPrivate = isAlwaysPrivateKind(kind);
  const effectivePersonal = alwaysPrivate || personal;
  const effectiveConfidential = effectivePersonal || confidential;

  function handleKindChange(nextKind: EvidenceKind | "") {
    if (kindLocked) return;
    setKind(nextKind);
    if (isAlwaysPrivateKind(nextKind)) {
      setConfidential(true);
      setPersonal(true);
      setConfirmNotConfStep(false);
    }
  }

  function handlePersonalChange(nextPersonal: boolean) {
    // Un-ticking Personal cancels the file's deletion, so a person says so first.
    if (!nextPersonal && saved.personal) {
      setConfirmNotPersonalStep(true);
      return;
    }
    setPersonal(nextPersonal);
    const labels = privacyLabelsForPersonal(nextPersonal, confidential);
    setConfidential(labels.confidential);
    if (nextPersonal) setConfirmNotConfStep(false);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);

    if (
      (issuedDay && !isDayString(issuedDay)) ||
      (expiryDay && !isDayString(expiryDay))
    ) {
      setError(strings.company.dayInvalid);
      return;
    }
    if (issuedDay && expiryDay && expiryDay < issuedDay) {
      setError(strings.company.dateOrderError);
      return;
    }

    const privacyDraft = privacyLabelsForKind(kind, {
      confidential: effectiveConfidential,
      personal: effectivePersonal,
    });
    const privacyChanged = privacyLabelsChanged(saved, privacyDraft);
    if (privacyChanged && kind === "") {
      setError(strings.company.chooseKindRequired);
      return;
    }

    const detailChanges: Partial<
      Record<
        "title" | "issuer" | "signedBy" | "issuedOn" | "validUntil",
        string | null
      >
    > = {};
    const nextTitle = title.trim() || null;
    if ((state.title ?? null) !== nextTitle) detailChanges.title = nextTitle;
    const nextIssuer = issuer.trim() || null;
    if ((state.issuer ?? null) !== nextIssuer)
      detailChanges.issuer = nextIssuer;
    const nextSignedBy = signedBy.trim() || null;
    if ((state.signedBy ?? null) !== nextSignedBy) {
      detailChanges.signedBy = nextSignedBy;
    }
    const savedIssuedDay = dayPart(state.issuedOn);
    if (issuedDay !== savedIssuedDay) {
      detailChanges.issuedOn = issuedDay ? toMidnightUtc(issuedDay) : null;
    }
    const savedExpiryDay = dayPart(state.validUntil);
    if (expiryDay !== savedExpiryDay) {
      detailChanges.validUntil = expiryDay ? toMidnightUtc(expiryDay) : null;
    }

    const actions: EvidenceAction[] = [];
    if (Object.keys(detailChanges).length > 0) {
      actions.push(GrantEvidence.actions.setDetails(detailChanges));
    }
    if (privacyChanged) {
      actions.push(
        GrantEvidence.actions.setPrivacy({
          kind: kind as EvidenceKind,
          confidential: effectiveConfidential,
          personal: effectivePersonal,
        }),
      );
    }

    // A personal file keeps a neutral name. Any other goes by its title, or its file's name.
    const fileName = state.file?.name ?? liveDoc.header.name;
    const newName = needsPersonalFileName(
      effectivePersonal,
      liveDoc.header.name,
    )
      ? nextPersonalFileName(personalFileNames)
      : !effectivePersonal &&
          "title" in detailChanges &&
          (nextTitle ?? fileName) !== liveDoc.header.name
        ? (nextTitle ?? fileName)
        : null;
    const needsRename = newName !== null;
    if (actions.length === 0 && !needsRename) {
      onClose();
      return;
    }

    setSaving(true);
    let failure: string | undefined;
    try {
      // A personal file's drive entry gets a neutral name before the privacy
      // mark is accepted, so the real filename never stays in the drive header.
      if (newName !== null && effectivePersonal) {
        await write.rename(liveDoc.header.id, newName);
      }
      if (actions.length > 0) {
        await write.dispatchTo(
          actions,
          liveDoc.header.id,
          (errors) => {
            failure = formatDispatchErrors(errors, { signedIn });
          },
          (_nextDoc, { rejected }) => {
            if (rejected.length > 0) {
              failure = formatDispatchErrors(rejected, { signedIn });
            }
          },
        );
      }
      // A title is renamed once it is saved; a personal file's real name never reaches the drive.
      if (newName !== null && !effectivePersonal && failure === undefined) {
        await write.rename(liveDoc.header.id, newName);
      }
    } catch (err) {
      failure = formatDispatchErrors(
        [err instanceof Error ? err : new Error(String(err))],
        { signedIn },
      );
    }
    setSaving(false);
    if (failure !== undefined) {
      setError(failure);
      toast?.(failure, { type: "error" });
      return;
    }
    toast?.(strings.settings.savedToast, { type: "success" });
    onClose();
  }

  const fileName = liveDoc.state.global.file?.name ?? liveDoc.header.name;

  return (
    <Dialog
      title={
        confirmNotPersonalStep
          ? strings.company.unmarkPersonalTitle
          : confirmNotConfStep
            ? strings.company.notConfidentialConfirmTitle
            : strings.company.editEvidenceTitle
      }
      close={() => {
        if (!saving) onClose();
      }}
    >
      {confirmNotPersonalStep ? (
        <div className="gm-stack">
          <Callout
            tone="amber"
            icon={<TriangleAlert size={18} aria-hidden />}
            title={strings.company.unmarkPersonalTitle}
          >
            {strings.company.unmarkPersonalBody}
          </Callout>
          <div className="gm-actions">
            <Button onClick={() => setConfirmNotPersonalStep(false)}>
              {strings.company.unmarkPersonalKeep}
            </Button>
            <Button
              kind="primary"
              onClick={() => {
                setPersonal(false);
                setConfirmNotPersonalStep(false);
              }}
            >
              {strings.company.unmarkPersonalAccept}
            </Button>
          </div>
        </div>
      ) : confirmNotConfStep ? (
        <div className="gm-stack">
          <Callout
            tone="amber"
            icon={<TriangleAlert size={18} aria-hidden />}
            title={strings.company.notConfidentialConfirmTitle}
          >
            {strings.company.notConfidentialConfirmBody}
          </Callout>
          <p className="gm-note">
            {strings.company.fileNameLabel}: <strong>{fileName}</strong>
          </p>
          <div className="gm-actions">
            <Button
              onClick={() => {
                setConfidential(true);
                setConfirmNotConfStep(false);
              }}
            >
              {strings.company.notConfidentialKeep}
            </Button>
            <Button
              kind="primary"
              onClick={() => {
                setConfidential(false);
                setConfirmNotConfStep(false);
              }}
            >
              {strings.company.notConfidentialAccept}
            </Button>
          </div>
        </div>
      ) : (
        <form className="gm-stack" onSubmit={(e) => void handleSubmit(e)}>
          {error && (
            <Callout
              tone="red"
              role="alert"
              icon={<ShieldAlert size={18} aria-hidden />}
            >
              {error}
            </Callout>
          )}

          <div className="gm-stack-sm">
            <h3>{strings.company.privacyHeading}</h3>
            <p className="gm-note">{strings.company.privacyHelp}</p>

            <label>
              {strings.company.evidenceKindLabel}
              <select
                value={kind}
                disabled={saving || kindLocked}
                onChange={(e) =>
                  handleKindChange(e.target.value as EvidenceKind | "")
                }
              >
                <option value="">{strings.company.chooseKind}</option>
                {EVIDENCE_KIND_OPTIONS.map((k) => (
                  <option key={k} value={k}>
                    {evidenceKinds[k][0]}
                  </option>
                ))}
              </select>
            </label>

            <fieldset className="gm-fieldset">
              <legend>{strings.company.confidentialityLabel}</legend>
              <label className="gm-check">
                <input
                  type="radio"
                  name="gm-edit-confidentiality"
                  checked={effectiveConfidential}
                  disabled={saving || kindLocked}
                  onChange={() => setConfidential(true)}
                />
                {strings.company.confidentialOption}
              </label>
              <label className="gm-check">
                <input
                  type="radio"
                  name="gm-edit-confidentiality"
                  checked={!effectiveConfidential}
                  disabled={saving || kindLocked || effectivePersonal}
                  onChange={() => setConfirmNotConfStep(true)}
                />
                {strings.company.notConfidentialOption}
              </label>
            </fieldset>

            <label className="gm-check">
              <input
                type="checkbox"
                checked={effectivePersonal}
                disabled={saving || kindLocked || alwaysPrivate}
                onChange={(e) => handlePersonalChange(e.target.checked)}
              />
              {strings.company.personalCheckLabel}
            </label>

            {alwaysPrivate ? (
              <Callout tone="blue" icon={<LockKeyhole size={16} aria-hidden />}>
                {kindLocked && `${strings.company.alwaysPrivateKindLocked} `}
                {strings.company.alwaysPrivateNote}{" "}
                {strings.company.personalConfidentialNote}
              </Callout>
            ) : effectivePersonal ? (
              <Callout tone="blue" icon={<LockKeyhole size={16} aria-hidden />}>
                {strings.company.personalConfidentialNote}
              </Callout>
            ) : !effectiveConfidential ? (
              <Callout
                tone="amber"
                icon={<TriangleAlert size={16} aria-hidden />}
              >
                {strings.company.notConfidentialWarning}
              </Callout>
            ) : null}
          </div>

          <div className="gm-stack-sm">
            <h3>{strings.company.detailsHeading}</h3>

            <label>
              {strings.company.fileTitleLabel}
              <input
                type="text"
                value={title}
                disabled={saving}
                placeholder={strings.company.fileTitlePlaceholder}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>

            <div className="gm-grid-two">
              <label>
                {strings.company.issuerLabel}
                <input
                  type="text"
                  value={issuer}
                  disabled={saving}
                  placeholder={strings.company.issuerPlaceholder}
                  onChange={(e) => setIssuer(e.target.value)}
                />
              </label>

              <label>
                {strings.company.signedByLabel}
                <input
                  type="text"
                  value={signedBy}
                  disabled={saving}
                  placeholder={strings.company.signedByPlaceholder}
                  onChange={(e) => setSignedBy(e.target.value)}
                />
              </label>
            </div>

            <div className="gm-grid-two">
              <label>
                {strings.company.issueDateLabel}
                <input
                  type="date"
                  value={issuedDay}
                  disabled={saving}
                  onChange={(e) => setIssuedDay(e.target.value)}
                />
              </label>

              <label>
                {strings.company.expiryDateLabel}
                <input
                  type="date"
                  value={expiryDay}
                  disabled={saving}
                  onChange={(e) => setExpiryDay(e.target.value)}
                />
              </label>
            </div>
          </div>

          <div className="gm-actions">
            <Button disabled={saving} onClick={onClose}>
              {strings.common.cancel}
            </Button>
            <Button type="submit" kind="primary" disabled={saving}>
              {saving ? strings.common.saving : strings.common.save}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
