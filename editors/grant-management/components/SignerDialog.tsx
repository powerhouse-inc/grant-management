import { useState } from "react";
import type { FormEvent } from "react";
import { ShieldAlert } from "lucide-react";
import type { CompanySigner } from "../lib/companies.js";
import { Button, Callout, Dialog } from "../ui/components.js";
import { strings } from "../ui/strings.js";

export type SignerFormValues = {
  name: string;
  role?: string;
};

type SignerDialogProps = {
  existing?: CompanySigner;
  externalError?: string;
  onSave: (values: SignerFormValues) => void;
  onClose: () => void;
};

/** Add or edit a person who may sign documents for the company. */
export function SignerDialog({
  existing,
  externalError,
  onSave,
  onClose,
}: SignerDialogProps) {
  const [name, setName] = useState(existing?.name ?? "");
  const [role, setRole] = useState(existing?.role ?? "");
  const [formError, setFormError] = useState<string>();

  const error = formError ?? externalError;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(undefined);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError(strings.company.signerNameRequired);
      return;
    }
    onSave({
      name: trimmedName,
      role: role.trim() || undefined,
    });
  }

  return (
    <Dialog
      title={
        existing
          ? strings.company.editSignerTitle
          : strings.company.addSignerTitle
      }
      close={onClose}
    >
      <form className="gm-stack" onSubmit={handleSubmit}>
        {error && (
          <Callout
            tone="red"
            role="alert"
            icon={<ShieldAlert size={18} aria-hidden />}
          >
            {error}
          </Callout>
        )}

        <label>
          {strings.company.signerNameLabel}
          <input
            type="text"
            required
            value={name}
            placeholder={strings.company.signerNamePlaceholder}
            onChange={(e) => setName(e.target.value)}
          />
        </label>

        <label>
          {strings.company.signerRoleLabel}
          <input
            type="text"
            value={role}
            placeholder={strings.company.signerRolePlaceholder}
            onChange={(e) => setRole(e.target.value)}
          />
        </label>

        <div className="gm-actions">
          <Button onClick={onClose}>{strings.common.cancel}</Button>
          <Button type="submit" kind="primary">
            {strings.common.save}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
