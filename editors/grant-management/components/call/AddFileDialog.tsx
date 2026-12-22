import { generateId } from "document-model";
import { useState } from "react";
import type { FormEvent } from "react";
import {
  addFiles,
  CALL_FILE_TYPES,
  fileStarted,
  nameOfLink,
  NO_FILE_PROGRESS,
} from "../../lib/call/add-file.js";
import type { AddFileResult, AddFileStep } from "../../lib/call/add-file.js";
import { fill } from "../../lib/call/text.js";
import { isCallLink } from "../../lib/now/add-call.js";
import { uploadToServer, writeOnServer } from "../../lib/server.js";
import { Button, Dialog } from "../../ui/components.js";
import { FileDrop } from "../../ui/FileDrop.js";
import { strings } from "../../ui/strings.js";
import { Refused } from "./shared.js";

const text = strings.call;

/**
 * Adds the funder's text to a call that exists: by link, by upload, or
 * pasted from a page only a browser can show. Then the files can be fetched and the call read. A retry after a
 * failure goes on from the failed step, so the file is never added twice.
 */
export function AddFileDialog({
  callId,
  readAfter,
  signedIn,
  dropped = [],
  onAdded,
  onClose,
}: {
  callId: string;
  /** Files dropped on the Call screen, to start with. */
  dropped?: File[];
  /** True to ask for a reading unless a person unticks it: the call has no file yet, or its rules were missing. */
  readAfter: boolean;
  signedIn: boolean;
  onAdded: () => void;
  onClose: () => void;
}) {
  const [link, setLink] = useState("");
  const [files, setFiles] = useState<File[]>(dropped);
  const [pasted, setPasted] = useState("");
  const [progress, setProgress] = useState<Record<string, number>>();
  const [askReading, setAskReading] = useState(readAfter);
  const [step, setStep] = useState<AddFileStep | null>(null);
  const [problem, setProblem] = useState<string>();
  const [failed, setFailed] = useState<Extract<AddFileResult, { ok: false }>>();

  const working = step !== null;
  // Once part of it landed, what it was made from stays as it was.
  const started = failed !== undefined && fileStarted(failed.progress);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(undefined);
    const trimmed = link.trim();
    const words = pasted.trim();
    // Pasted text is a file of the call like any other, so its words can be quoted.
    const chosen = words
      ? [
          ...files,
          new File([words], `${text.addFilePasteName}.txt`, {
            type: "text/plain",
          }),
        ]
      : files;
    if (!trimmed && chosen.length === 0) {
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
        files: chosen,
        askReading,
        now: new Date().toISOString(),
      },
      {
        upload: uploadToServer,
        writeCall: writeOnServer,
        newId: generateId,
        onStep: setStep,
        onProgress: (name, percent) =>
          setProgress((had) => ({ ...had, [name]: percent })),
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
        <div className="gm-field" role="group" aria-label={text.addFileUpload}>
          <span>{text.addFileUpload}</span>
          <FileDrop
            accept={CALL_FILE_TYPES}
            multiple
            files={files}
            onFiles={setFiles}
            disabled={working || started}
            {...(progress ? { progress } : {})}
          />
          <span className="gm-note">{strings.now.addCall.fileNote}</span>
        </div>
        <label>
          {text.addFilePaste}
          <textarea
            rows={5}
            value={pasted}
            disabled={working || started}
            onChange={(event) => setPasted(event.target.value)}
          />
          <span className="gm-note">{text.addFilePasteNote}</span>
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
