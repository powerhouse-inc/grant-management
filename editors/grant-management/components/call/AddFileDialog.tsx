import { generateId } from "document-model";
import { useState } from "react";
import type { FormEvent } from "react";
import {
  addFiles,
  CALL_FILE_TYPES,
  nameOfLink,
  NO_FILE_PROGRESS,
} from "../../lib/call/add-file.js";
import type { AddFileResult, AddFileStep } from "../../lib/call/add-file.js";
import { fill } from "../../lib/call/text.js";
import { isCallLink } from "../../lib/now/add-call.js";
import { uploadToServer, writeOnServer } from "../../lib/server.js";
import { Button, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { Refused } from "./shared.js";

const text = strings.call;

/**
 * Adds the funder's file to a call that exists: by link, by upload, or
 * both. Then the files can be fetched and the call read. A retry after a
 * failure goes on from the failed step, so the file is never added twice.
 */
export function AddFileDialog({
  callId,
  hasFiles,
  signedIn,
  onAdded,
  onClose,
}: {
  callId: string;
  /** False when the call has no file yet, so a reading is asked for by default. */
  hasFiles: boolean;
  signedIn: boolean;
  onAdded: () => void;
  onClose: () => void;
}) {
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [askReading, setAskReading] = useState(!hasFiles);
  const [step, setStep] = useState<AddFileStep | null>(null);
  const [problem, setProblem] = useState<string>();
  const [failed, setFailed] = useState<Extract<AddFileResult, { ok: false }>>();

  const working = step !== null;
  // Once part of it landed, what it was made from stays as it was.
  const started =
    failed !== undefined &&
    (failed.progress.copy !== null || failed.progress.linkAdded);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(undefined);
    const trimmed = link.trim();
    if (!trimmed && !file) {
      setProblem(text.addFileNeedOne);
      return;
    }
    if (trimmed && !isCallLink(trimmed)) {
      setProblem(strings.now.addCall.linkInvalid);
      return;
    }
    const from = failed?.progress ?? NO_FILE_PROGRESS;
    setFailed(undefined);
    const result = await addFiles(
      callId,
      {
        link: trimmed || null,
        file,
        askReading,
        now: new Date().toISOString(),
      },
      {
        upload: uploadToServer,
        writeCall: writeOnServer,
        newId: generateId,
        onStep: setStep,
      },
      from,
      trimmed ? nameOfLink(trimmed) : undefined,
    );
    setStep(null);
    if (result.ok) {
      onAdded();
      onClose();
      return;
    }
    setFailed(result);
  }

  return (
    <Dialog title={text.addFileTitle} close={onClose}>
      <form className="gm-stack" onSubmit={(event) => void submit(event)}>
        <p className="gm-note">{text.addFileNote}</p>
        {!signedIn && <p className="gm-note">{strings.server.signIn}</p>}
        <Refused message={problem} />
        {failed && (
          <Refused
            message={fill(text.addFileFailedLine, {
              step: text.addFileFailed[failed.step],
              problem: failed.problem.message,
            })}
          />
        )}
        <label>
          {text.addFileLink}
          <input
            type="url"
            inputMode="url"
            placeholder={strings.now.addCall.linkHint}
            value={link}
            disabled={working || started}
            onChange={(event) => setLink(event.target.value)}
          />
        </label>
        <label>
          {text.addFileUpload}
          <input
            type="file"
            className="gm-file-input"
            accept={CALL_FILE_TYPES}
            disabled={working || started}
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
          <span className="gm-note">{strings.now.addCall.fileNote}</span>
        </label>
        <label className="gm-check">
          <input
            type="checkbox"
            checked={askReading}
            disabled={working}
            onChange={(event) => setAskReading(event.target.checked)}
          />
          {text.addFileAskReading}
        </label>
        {working && (
          <p className="gm-note" role="status">
            {text.addFileSteps[step]}
          </p>
        )}
        <div className="gm-actions">
          <Button onClick={onClose} disabled={working}>
            {strings.common.cancel}
          </Button>
          <Button type="submit" kind="primary" disabled={working || !signedIn}>
            {working
              ? strings.common.saving
              : failed
                ? strings.now.addCall.retry
                : text.addFile}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
