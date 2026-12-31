import { useState, useRef, useEffect } from "react";
import type { FormEvent } from "react";
import { usePHToast } from "@powerhousedao/reactor-browser";
import { generateId } from "document-model";
import { LogIn, ShieldAlert } from "lucide-react";
import { CALL_FILE_TYPES } from "../../lib/call/add-file.js";
import type { DriveCompanyEntry } from "../../lib/companies.js";
import {
  APPLICATION_TYPE,
  CALL_TYPE,
  addCall,
  isCallLink,
  existingCall,
  type LinkedCall,
  NO_PROGRESS,
  type AddCallPerson,
  type AddCallResult,
  type AddCallStep,
} from "../../lib/now/add-call.js";
import { uploadToServer, writeOnServer } from "../../lib/server.js";
import { Button, Callout, Dialog } from "../../ui/components.js";
import { FileDrop } from "../../ui/FileDrop.js";
import { strings } from "../../ui/strings.js";
import { plainError } from "../../kit/plain-words/plain-error.js";
import { useDriveCreate, useDriveWrite } from "../data/driveData.js";
import { dispatchTo } from "./dispatch.js";

type AddCallDialogProps = {
  calls: readonly LinkedCall[];
  companies: readonly DriveCompanyEntry[];
  /** The company in view, chosen to begin with. */
  companyId: string | null;
  /** The people of the settings who have an address. */
  people: AddCallPerson[];
  signedIn: boolean;
  /** Something stops readings, so the call won't be read soon. */
  readingBlocked: boolean;
  /** Opens the call once it exists, with its application when there is one. */
  onOpenCall: (callId: string, applicationId: string | null) => void;
  close: () => void;
};

/**
 * Adds a call by link or by file. The steps run in `addCall`; this shows
 * which one is running and, when one fails, what exists already. Trying
 * again goes on with what exists, so no second call is made; the link and
 * the file stay as they were once the call exists.
 */
export function AddCallDialog({
  calls,
  companies,
  companyId,
  people,
  signedIn,
  readingBlocked,
  onOpenCall,
  close,
}: AddCallDialogProps) {
  const text = strings.now.addCall;
  const toast = usePHToast();
  const write = useDriveWrite();
  const { createDocument } = useDriveCreate();
  const [link, setLink] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<Record<string, number>>();
  const [chosenCompany, setChosenCompany] = useState(
    companyId ?? companies.at(0)?.company.header.id ?? "",
  );
  const [step, setStep] = useState<AddCallStep | null>(null);
  const [error, setError] = useState<string>();
  const [failed, setFailed] = useState<Extract<AddCallResult, { ok: false }>>();

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const working = step !== null;
  // Once a call exists, a retry goes on with it, so what it was made from stays.
  const callMade = failed !== undefined && failed.callId !== null;
  const duplicate = callMade ? undefined : existingCall(calls, link);
  const company = companies.find(
    (entry) => entry.company.header.id === chosenCompany,
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (working) return;
    setError(undefined);
    const from = failed?.progress ?? NO_PROGRESS;
    setFailed(undefined);
    const trimmed = link.trim();
    if (!trimmed && files.length === 0) {
      setError(text.needOne);
      return;
    }
    if (trimmed && !isCallLink(trimmed)) {
      setError(text.linkInvalid);
      return;
    }
    if (!company) {
      setError(text.noCompany);
      return;
    }

    const result = await addCall(
      {
        link: trimmed || null,
        files,
        companyId: company.company.header.id,
        // The application is kept with its company: in the company's folder.
        folderId: company.folderId,
        people,
        now: new Date().toISOString(),
      },
      {
        createCall: async (name) => {
          try {
            const id = await createDocument(name, CALL_TYPE);
            return { ok: true, value: { id } };
          } catch (error) {
            return {
              ok: false,
              problem: {
                kind: "OTHER",
                message: plainError(error, "add the call"),
              },
            };
          }
        },
        upload: uploadToServer,
        writeCall: writeOnServer,
        createApplication: (name, folderId) =>
          createDocument(name, APPLICATION_TYPE, folderId),
        writeApplication: (applicationId, actions) =>
          dispatchTo(write, applicationId, actions, signedIn),
        newId: generateId,
        onStep: setStep,
        onProgress: (name, percent) =>
          setProgress((had) => ({ ...had, [name]: percent })),
      },
      from,
    );
    if (!mounted.current) return;
    setStep(null);
    if (result.ok) {
      toast?.(readingBlocked ? text.doneNotRead : text.done, {
        type: "success",
      });
      close();
      onOpenCall(result.callId, result.applicationId);
      return;
    }
    setFailed(result);
  }

  return (
    <Dialog title={strings.now.addCallTitle} close={close} busy={working}>
      <form className="gm-stack" onSubmit={(e) => void submit(e)}>
        <p className="gm-note">{text.intro}</p>

        {!signedIn && (
          <Callout tone="amber" icon={<LogIn size={18} aria-hidden />}>
            {strings.server.signIn}
          </Callout>
        )}
        {companies.length === 0 && (
          <Callout tone="amber">{text.noCompany}</Callout>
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
        {failed && (
          <Callout
            tone="red"
            role="alert"
            icon={<ShieldAlert size={18} aria-hidden />}
            title={text.failed[failed.step]}
            action={
              failed.callId !== null ? (
                <Button
                  onClick={() => {
                    const { callId, applicationId } = failed;
                    close();
                    if (callId !== null) onOpenCall(callId, applicationId);
                  }}
                >
                  {text.openCallAnyway}
                </Button>
              ) : undefined
            }
          >
            <p>{failed.problem.message}</p>
            {failed.callId !== null && (
              <p className="gm-note">{text.retryNote}</p>
            )}
          </Callout>
        )}

        {companies.length > 1 && (
          <label>
            {text.companyLabel}
            <select
              value={chosenCompany}
              disabled={working || failed?.applicationId != null}
              onChange={(e) => setChosenCompany(e.target.value)}
            >
              {companies.map((entry) => (
                <option
                  key={entry.company.header.id}
                  value={entry.company.header.id}
                >
                  {entry.displayName}
                </option>
              ))}
            </select>
          </label>
        )}

        <label>
          {strings.now.addCallByLink}
          <input
            type="url"
            inputMode="url"
            placeholder={text.linkHint}
            value={link}
            disabled={working || callMade}
            onChange={(e) => setLink(e.target.value)}
          />
        </label>

        {duplicate && (
          <Callout
            tone="amber"
            role="status"
            action={
              <Button
                disabled={working}
                onClick={() => {
                  close();
                  onOpenCall(duplicate.id, null);
                }}
              >
                {text.openExisting}
              </Button>
            }
          >
            {text.duplicate}
          </Callout>
        )}
        <div
          className="gm-field"
          role="group"
          aria-label={strings.now.addCallByFile}
        >
          <span>{strings.now.addCallByFile}</span>
          <FileDrop
            accept={CALL_FILE_TYPES}
            multiple
            files={files}
            onFiles={setFiles}
            disabled={working || callMade}
            {...(progress ? { progress } : {})}
          />
          <span className="gm-note">{text.fileNote}</span>
        </div>

        {working && (
          <p className="gm-note" role="status">
            {text.steps[step]} {text.keepOpen}
          </p>
        )}

        <div className="gm-actions">
          <Button disabled={working} onClick={close}>
            {strings.common.cancel}
          </Button>
          <Button
            type="submit"
            kind="primary"
            disabled={working || !signedIn || companies.length === 0}
          >
            {working
              ? text.working
              : callMade
                ? text.retry
                : duplicate
                  ? text.anyway
                  : strings.now.addCallSubmit}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
