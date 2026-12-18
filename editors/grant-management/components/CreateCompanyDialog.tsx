import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { usePHToast, useRenownAuth } from "@powerhousedao/reactor-browser";
import { generateId } from "document-model";
import { GrantCompany } from "document-models/grant-company";
import { ShieldAlert } from "lucide-react";
import { companyNameTaken } from "../lib/companies.js";
import type { DriveCompanyEntry } from "../lib/companies.js";
import { formatDispatchErrors } from "../lib/errors.js";
import { Button, Callout, Dialog } from "../ui/components.js";
import { useDriveCreate, useDriveWrite } from "./data/driveData.js";
import { strings } from "../ui/strings.js";

type CreateCompanyDialogProps = {
  /** The companies there are, so a second one can't take a name already used. */
  companies: readonly Pick<DriveCompanyEntry, "displayName">[];
  onCreated: (companyDocumentId: string) => void;
  onClose: () => void;
};

/**
 * Creates a company folder, a `grant-management/company` document inside it,
 * and sets the company's initial NAME fact. A try again after a failure goes
 * on with the folder and the document already made, so none is made twice.
 */
export function CreateCompanyDialog({
  companies,
  onCreated,
  onClose,
}: CreateCompanyDialogProps) {
  const auth = useRenownAuth();
  const toast = usePHToast();
  const signedIn = Boolean(auth.address);
  const write = useDriveWrite();
  const { createFolder, createDocument } = useDriveCreate();

  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  // What an earlier try already made, so a retry resumes instead of making it again.
  const made = useRef<{
    folderId?: string;
    companyId?: string;
    factId?: string;
  }>({});

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(undefined);
    const trimmed = name.trim();
    if (!trimmed) {
      setError(strings.company.companyNameRequired);
      return;
    }
    if (
      made.current.companyId === undefined &&
      companyNameTaken(trimmed, companies)
    ) {
      setError(strings.company.companyNameTaken);
      return;
    }

    setSaving(true);
    try {
      const folderId = (made.current.folderId ??= await createFolder(trimmed));
      const companyId = (made.current.companyId ??= await createDocument(
        trimmed,
        GrantCompany.documentModel.global.id,
        folderId,
      ));

      let rejectedError: string | undefined;
      const factId = (made.current.factId ??= generateId());
      // The person typed the name, so it is theirs and confirmed at once.
      await write.dispatchTo(
        [
          GrantCompany.actions.setFact({
            id: factId,
            key: "NAME",
            value: trimmed,
            source: {
              kind: "PERSON",
              seenAt: new Date().toISOString(),
            },
            madeBy: "PERSON",
          }),
          GrantCompany.actions.confirmFact({ id: factId }),
        ],
        companyId,
        (errors) => {
          rejectedError = formatDispatchErrors(errors, { signedIn });
          setError(rejectedError);
          toast?.(rejectedError, { type: "error" });
        },
        (_doc, { rejected }) => {
          if (rejected.length === 0) {
            toast?.(strings.settings.savedToast, { type: "success" });
          }
        },
      );

      if (!rejectedError) {
        onCreated(companyId);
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
      setSaving(false);
    }
  }

  return (
    <Dialog title={strings.company.createCompanyTitle} close={onClose}>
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

        <p className="gm-note">{strings.company.createCompanyNote}</p>

        <label>
          {strings.company.companyNameLabel}
          <input
            type="text"
            required
            value={name}
            placeholder={strings.company.companyNamePlaceholder}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <div className="gm-actions">
          <Button onClick={onClose} disabled={saving}>
            {strings.common.cancel}
          </Button>
          <Button type="submit" kind="primary" disabled={saving}>
            {saving ? strings.common.saving : strings.company.createCompany}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
