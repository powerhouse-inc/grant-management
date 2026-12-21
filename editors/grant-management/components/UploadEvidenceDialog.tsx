import { useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  useAttachments,
  useAttachmentUpload,
  usePHToast,
  useRenownAuth,
} from "@powerhousedao/reactor-browser";
import type { ActionOf } from "document-model";
import { GrantEvidence } from "document-models/grant-evidence";
import { LockKeyhole, ShieldAlert, TriangleAlert } from "lucide-react";
import { fill } from "../lib/call/text.js";
import { isDayString, toMidnightUtc } from "../lib/dates.js";
import { formatDispatchErrors, formatUploadTrouble } from "../lib/errors.js";
import {
  isAlwaysPrivateKind,
  isNeutralPersonalFileName,
  nextPersonalFileName,
  normalizeUploadFile,
  sameFileTitles,
  uploadTrouble,
} from "../lib/evidence.js";
import type { KeptFile } from "../lib/evidence.js";
import { Button, Callout, Dialog } from "../ui/components.js";
import { FileDrop } from "../ui/FileDrop.js";
import { useDriveCreate, useDriveWrite } from "./data/driveData.js";
import { strings } from "../ui/strings.js";
import { evidenceKinds } from "../ui/vocabulary.js";
import type { EvidenceKind } from "../ui/vocabulary.js";

const EVIDENCE_KIND_OPTIONS = Object.keys(evidenceKinds) as EvidenceKind[];

type EvidenceAction = ActionOf<typeof GrantEvidence>;

type UploadEvidenceDialogProps = {
  driveId: string;
  /** The company's folder. Evidence outside it would belong to no company. */
  companyFolderId: string;
  /** The names of the personal files in the drive, so a new one gets the next neutral name. */
  personalFileNames: readonly string[];
  /** The company's evidence, so a file already kept is noticed before it is added twice. */
  existingEvidence: readonly KeptFile[];
  /** A file dropped on the Company screen, to start with. */
  dropped?: File | null;
  onClose: () => void;
};

/**
 * Uploads an evidence file in full first, then creates the
 * `grant-management/evidence` document and dispatches `setFile` with its kind,
 * confidential and personal labels in one action, and asks for the file to be
 * read. The reading is asked for last, once the server holds the bytes.
 * A try again after a failure writes to the document the first try made, and
 * cancelling deletes a document that never got its file.
 */
export function UploadEvidenceDialog({
  driveId,
  companyFolderId,
  personalFileNames,
  existingEvidence,
  dropped = null,
  onClose,
}: UploadEvidenceDialogProps) {
  const attachments = useAttachments();
  const { preprocess, upload, stage, progress, reset } = useAttachmentUpload();
  const auth = useRenownAuth();
  const toast = usePHToast();
  const signedIn = Boolean(auth.address);
  const write = useDriveWrite();
  const { createDocument } = useDriveCreate();

  const [selectedFile, setSelectedFile] = useState<File | null>(dropped);
  const [kind, setKind] = useState<EvidenceKind | "">("");
  const [title, setTitle] = useState("");
  const [issuer, setIssuer] = useState("");
  const [issuedDay, setIssuedDay] = useState("");
  const [expiryDay, setExpiryDay] = useState("");
  const [signedBy, setSignedBy] = useState("");
  const [confidential, setConfidential] = useState(true);
  const [personal, setPersonal] = useState(false);
  const [confirmNotConfStep, setConfirmNotConfStep] = useState(false);
  const [savingDocument, setSavingDocument] = useState(false);
  const [error, setError] = useState<string>();
  // The names of the evidence that already holds the chosen file, once that is known.
  const [sameFile, setSameFile] = useState<string[] | null>(null);
  // The document an earlier try made but couldn't finish, and the name it was given.
  const unfinished = useRef<{ id: string; name: string } | null>(null);

  const alwaysPrivate = isAlwaysPrivateKind(kind);
  const effectivePersonal = alwaysPrivate || personal;
  const effectiveConfidential = effectivePersonal || confidential;
  /** Closes, deleting a document an earlier try made but couldn't finish. */
  function cancel() {
    const left = unfinished.current;
    unfinished.current = null;
    reset();
    onClose();
    if (left !== null) void write.remove(left.id).catch(() => undefined);
  }

  const busy =
    savingDocument ||
    stage === "hashing" ||
    stage === "reserving" ||
    stage === "uploading";

  function handleKindChange(nextKind: EvidenceKind | "") {
    setKind(nextKind);
    if (isAlwaysPrivateKind(nextKind)) {
      setConfidential(true);
      setPersonal(true);
      setConfirmNotConfStep(false);
    }
  }

  function handlePersonalChange(nextPersonal: boolean) {
    setPersonal(nextPersonal);
    if (nextPersonal) {
      setConfidential(true);
      setConfirmNotConfStep(false);
    }
  }

  function stageMessage(): string {
    if (savingDocument) return strings.company.uploadingStageSaving;
    if (stage === "hashing") return strings.company.uploadingStageHashing;
    if (stage === "reserving") return strings.company.uploadingStageReserving;
    if (stage === "uploading") {
      return `${strings.company.uploadingStageUploading} ${progress.percent}%`;
    }
    return "";
  }

  /** Says in plain words why the file did not reach the server. Nothing was created yet. */
  function showUploadTrouble(problem: unknown) {
    const message =
      formatUploadTrouble(uploadTrouble(problem)) || strings.errors.notSaved;
    setError(message);
    toast?.(message, { type: "error" });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);

    if (!attachments) {
      setError(strings.company.attachmentsUnavailable);
      return;
    }
    if (!selectedFile) {
      setError(strings.company.chooseFileRequired);
      return;
    }
    // A person names the kind: a guessed kind could leave a personal file unprotected.
    if (kind === "") {
      setError(strings.company.chooseKindRequired);
      return;
    }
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

    try {
      // 1. Upload the file fully first before creating the evidence document.
      const typedFile = normalizeUploadFile(selectedFile);
      let prepared: Awaited<ReturnType<typeof preprocess>>;
      try {
        prepared = await preprocess(typedFile, { documentId: driveId });
      } catch (hashError) {
        showUploadTrouble(hashError);
        return;
      }

      // The same file twice is allowed, since a wrong label can only be fixed
      // by uploading again. But a person says so first.
      if (sameFile === null) {
        const titles = sameFileTitles(existingEvidence, prepared.ref);
        if (titles.length > 0) {
          setSameFile(titles);
          // Hashing left the upload marked as under way. Nothing is, until the person agrees.
          reset();
          return;
        }
      }

      let fileRef = prepared.ref;
      try {
        // When the server already holds these bytes it answers the reservation
        // with 409 and their reference. The client takes that as done and sends
        // nothing, so this resolves; the browser still logs the 409 answer.
        await upload(prepared);
      } catch (uploadError) {
        const trouble = uploadTrouble(uploadError);
        if (trouble.kind !== "ALREADY_STORED") {
          showUploadTrouble(uploadError);
          return;
        }
        // Already stored is not a failure: the reference is good.
        fileRef = (trouble.ref as typeof fileRef | null) ?? fileRef;
      }

      // 2. Create the evidence document in the company folder with a neutral
      //    name for personal files so the real filename stays inside the document.
      setSavingDocument(true);
      const earlier = unfinished.current;
      const docName = effectivePersonal
        ? earlier !== null && isNeutralPersonalFileName(earlier.name)
          ? earlier.name
          : nextPersonalFileName(personalFileNames)
        : title.trim() || selectedFile.name;

      let createdId: string;
      if (earlier === null) {
        createdId = await createDocument(
          docName,
          GrantEvidence.documentModel.global.id,
          companyFolderId,
        );
        unfinished.current = { id: createdId, name: docName };
      } else {
        // A try again goes on with the document the first try made.
        createdId = earlier.id;
        if (earlier.name !== docName) {
          await write.rename(createdId, docName);
          unfinished.current = { id: createdId, name: docName };
        }
      }

      // 3. Dispatch setFile with kind, confidential and personal in one action.
      const actions: EvidenceAction[] = [
        GrantEvidence.actions.setFile({
          file: {
            ref: fileRef,
            name: selectedFile.name,
            mimeType: prepared.options.mimeType,
          },
          kind,
          confidential: effectiveConfidential,
          personal: effectivePersonal,
          at: new Date().toISOString(),
        }),
      ];

      const trimmedTitle = title.trim();
      const trimmedIssuer = issuer.trim();
      const trimmedSignedBy = signedBy.trim();
      if (
        trimmedTitle ||
        trimmedIssuer ||
        issuedDay ||
        expiryDay ||
        trimmedSignedBy
      ) {
        actions.push(
          GrantEvidence.actions.setDetails({
            ...(trimmedTitle ? { title: trimmedTitle } : {}),
            ...(trimmedIssuer ? { issuer: trimmedIssuer } : {}),
            ...(issuedDay ? { issuedOn: toMidnightUtc(issuedDay) } : {}),
            ...(expiryDay ? { validUntil: toMidnightUtc(expiryDay) } : {}),
            ...(trimmedSignedBy ? { signedBy: trimmedSignedBy } : {}),
          }),
        );
      }

      // 4. Ask the files processor to split the file into pages of text.
      actions.push(
        GrantEvidence.actions.requestFileReading({
          at: new Date().toISOString(),
        }),
      );

      let rejectedMessage: string | undefined;
      await write.dispatchTo(
        actions,
        createdId,
        (errors) => {
          rejectedMessage = formatDispatchErrors(errors, { signedIn });
          setError(rejectedMessage);
          toast?.(rejectedMessage, { type: "error" });
        },
        (_doc, { rejected }) => {
          if (rejected.length === 0) {
            toast?.(strings.settings.savedToast, { type: "success" });
          }
        },
      );

      if (!rejectedMessage) {
        unfinished.current = null;
        reset();
        onClose();
      }
    } catch (err) {
      const message = formatDispatchErrors(
        [err instanceof Error ? err : new Error(String(err))],
        { signedIn },
      );
      setError(message);
      toast?.(message, { type: "error" });
    } finally {
      setSavingDocument(false);
    }
  }

  return (
    <Dialog
      title={
        confirmNotConfStep
          ? strings.company.notConfidentialConfirmTitle
          : strings.company.uploadDialogTitle
      }
      close={() => {
        if (!busy) cancel();
      }}
    >
      {confirmNotConfStep ? (
        <div className="gm-stack">
          <Callout
            tone="amber"
            icon={<TriangleAlert size={18} aria-hidden />}
            title={strings.company.notConfidentialConfirmTitle}
          >
            {strings.company.notConfidentialConfirmBody}
          </Callout>
          {selectedFile && (
            <p className="gm-note">
              {strings.company.fileNameLabel}:{" "}
              <strong>{selectedFile.name}</strong>
            </p>
          )}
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
          {!attachments && (
            <Callout
              tone="amber"
              icon={<TriangleAlert size={18} aria-hidden />}
            >
              {strings.company.attachmentsUnavailable}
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

          <div
            className="gm-field"
            role="group"
            aria-label={strings.company.chooseFileLabel}
          >
            <span>{strings.company.chooseFileLabel}</span>
            <FileDrop
              accept=""
              files={selectedFile ? [selectedFile] : []}
              disabled={busy}
              onFiles={(files) => {
                setSelectedFile(files[0] ?? null);
                setSameFile(null);
              }}
            />
          </div>

          <label>
            {strings.company.evidenceKindLabel}
            <select
              value={kind}
              disabled={busy}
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
                name="gm-confidentiality"
                checked={effectiveConfidential}
                disabled={busy}
                onChange={() => setConfidential(true)}
              />
              {strings.company.confidentialOption}
            </label>
            <label className="gm-check">
              <input
                type="radio"
                name="gm-confidentiality"
                checked={!effectiveConfidential}
                disabled={busy || effectivePersonal}
                onChange={() => setConfirmNotConfStep(true)}
              />
              {strings.company.notConfidentialOption}
            </label>
          </fieldset>

          <label className="gm-check">
            <input
              type="checkbox"
              checked={effectivePersonal}
              disabled={busy || alwaysPrivate}
              onChange={(e) => handlePersonalChange(e.target.checked)}
            />
            {strings.company.personalCheckLabel}
          </label>

          {alwaysPrivate ? (
            <Callout tone="blue" icon={<LockKeyhole size={16} aria-hidden />}>
              {strings.company.alwaysPrivateNote}{" "}
              {strings.company.personalConfidentialNote}
            </Callout>
          ) : effectivePersonal ? (
            <Callout tone="blue" icon={<LockKeyhole size={16} aria-hidden />}>
              {strings.company.personalConfidentialNote}
            </Callout>
          ) : null}

          <label>
            {strings.company.fileTitleLabel}
            <input
              type="text"
              disabled={busy}
              value={title}
              placeholder={strings.company.fileTitlePlaceholder}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>

          <div className="gm-grid-two">
            <label>
              {strings.company.issuerLabel}
              <input
                type="text"
                disabled={busy}
                value={issuer}
                placeholder={strings.company.issuerPlaceholder}
                onChange={(e) => setIssuer(e.target.value)}
              />
            </label>

            <label>
              {strings.company.signedByLabel}
              <input
                type="text"
                disabled={busy}
                value={signedBy}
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
                disabled={busy}
                value={issuedDay}
                onChange={(e) => setIssuedDay(e.target.value)}
              />
            </label>

            <label>
              {strings.company.expiryDateLabel}
              <input
                type="date"
                disabled={busy}
                value={expiryDay}
                onChange={(e) => setExpiryDay(e.target.value)}
              />
            </label>
          </div>

          {sameFile !== null && (
            <Callout
              tone="amber"
              role="status"
              icon={<TriangleAlert size={18} aria-hidden />}
              title={strings.company.sameFileTitle}
            >
              {fill(strings.company.sameFileBody, {
                titles: sameFile.join(", "),
              })}
            </Callout>
          )}

          {busy && (
            <div className="gm-stack-sm" role="status">
              <p className="gm-note">{stageMessage()}</p>
              <progress
                className="gm-progress"
                max={100}
                value={
                  stage === "uploading"
                    ? progress.percent
                    : savingDocument
                      ? 100
                      : undefined
                }
              />
            </div>
          )}

          <div className="gm-actions">
            <Button disabled={busy} onClick={cancel}>
              {strings.common.cancel}
            </Button>
            <Button
              type="submit"
              kind="primary"
              disabled={busy || !selectedFile || !attachments}
            >
              {busy
                ? strings.common.saving
                : sameFile !== null
                  ? strings.company.sameFileUploadAnyway
                  : strings.company.uploadFile}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
