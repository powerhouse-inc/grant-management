import { useState } from "react";
import type { FormEvent } from "react";
import { usePHToast } from "@powerhousedao/reactor-browser";
import { generateId } from "document-model";
import { LogIn, ShieldAlert } from "lucide-react";
import type { DriveCompanyEntry } from "../../lib/companies.js";
import {
  APPLICATION_TYPE,
  CALL_TYPE,
  addCall,
  isCallLink,
  type AddCallPerson,
  type AddCallResult,
  type AddCallStep,
} from "../../lib/now/add-call.js";
import { uploadToServer, writeOnServer } from "../../lib/server.js";
import { Button, Callout, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { useDriveCreate, useDriveWrite } from "../data/driveData.js";
import { dispatchTo } from "./dispatch.js";

type AddCallDialogProps = {
  companies: readonly DriveCompanyEntry[];
  /** The company in view, chosen to begin with. */
  companyId: string | null;
  /** The people of the settings who have an address. */
  people: AddCallPerson[];
  signedIn: boolean;
  /** Opens the call once it exists, with its application when there is one. */
  onOpenCall: (callId: string, applicationId: string | null) => void;
  close: () => void;
};

/**
 * Adds a call by link or by file. The steps run in `addCall`; this shows
 * which one is running and, when one fails, what exists already.
 */
export function AddCallDialog({
  companies,
  companyId,
  people,
  signedIn,
  onOpenCall,
  close,
}: AddCallDialogProps) {
  const text = strings.now.addCall;
  const toast = usePHToast();
  const write = useDriveWrite();
  const { createDocument } = useDriveCreate();
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [chosenCompany, setChosenCompany] = useState(
    companyId ?? companies.at(0)?.company.header.id ?? "",
  );
  const [step, setStep] = useState<AddCallStep | null>(null);
  const [error, setError] = useState<string>();
  const [failed, setFailed] = useState<Extract<AddCallResult, { ok: false }>>();

  const working = step !== null;
  const company = companies.find(
    (entry) => entry.company.header.id === chosenCompany,
  );

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    setFailed(undefined);
    const trimmed = link.trim();
    if (!trimmed && !file) {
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
        file,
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
                message: error instanceof Error ? error.message : String(error),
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
      },
    );
    setStep(null);
    if (result.ok) {
      toast?.(text.done, { type: "success" });
      close();
      onOpenCall(result.callId, result.applicationId);
      return;
    }
    setFailed(result);
  }

  return (
    <Dialog title={strings.now.addCallTitle} close={close}>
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
            {failed.problem.message}
          </Callout>
        )}

        {companies.length > 1 && (
          <label>
            {text.companyLabel}
            <select
              value={chosenCompany}
              disabled={working}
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
            placeholder="https://"
            value={link}
            disabled={working}
            onChange={(e) => setLink(e.target.value)}
          />
        </label>

        <label>
          {strings.now.addCallByFile}
          <input
            type="file"
            className="gm-file-input"
            accept=".pdf,.docx,.xlsx,.html,.htm,.txt"
            disabled={working}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <span className="gm-note">{text.fileNote}</span>
        </label>

        {working && (
          <p className="gm-note" role="status">
            {text.steps[step]}
          </p>
        )}

        <div className="gm-actions">
          <Button onClick={close}>{strings.common.cancel}</Button>
          <Button
            type="submit"
            kind="primary"
            disabled={working || !signedIn || companies.length === 0}
          >
            {working ? text.working : strings.now.addCallSubmit}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
