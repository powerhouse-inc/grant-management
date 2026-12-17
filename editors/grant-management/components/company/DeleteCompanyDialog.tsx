import { useState } from "react";
import { usePHToast, useRenownAuth } from "@powerhousedao/reactor-browser";
import { ShieldAlert, Trash2, TriangleAlert } from "lucide-react";
import { fill } from "../../lib/call/text.js";
import { formatDispatchErrors } from "../../lib/errors.js";
import { Button, Callout, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { useDriveWrite } from "../data/driveData.js";

const text = strings.company;

type DeleteCompanyDialogProps = {
  companyId: string;
  name: string;
  /** The names of the applications that apply as this company. */
  usedBy: readonly string[];
  /** How many evidence files still belong to it. */
  files: number;
  onClose: () => void;
};

/**
 * Deletes a company for everyone, only once no application applies as it and
 * none of its evidence files is left, after saying it can't be brought back.
 */
export function DeleteCompanyDialog({
  companyId,
  name,
  usedBy,
  files,
  onClose,
}: DeleteCompanyDialogProps) {
  const write = useDriveWrite();
  const auth = useRenownAuth();
  const toast = usePHToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const blocked = usedBy.length > 0 || files > 0;

  async function handleDelete() {
    setBusy(true);
    setError(undefined);
    try {
      await write.remove(companyId);
      toast?.(text.deletedToast, { type: "success" });
      onClose();
    } catch (err) {
      setError(
        formatDispatchErrors(
          [err instanceof Error ? err : new Error(String(err))],
          { signedIn: Boolean(auth.address) },
        ),
      );
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={text.deleteCompanyTitle}
      close={() => {
        if (!busy) onClose();
      }}
    >
      <div className="gm-stack">
        {error && (
          <Callout
            tone="red"
            role="alert"
            icon={<ShieldAlert size={18} aria-hidden />}
          >
            {error}
          </Callout>
        )}
        {usedBy.length > 0 && (
          <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
            {fill(text.deleteCompanyUsed, { applications: usedBy.join(", ") })}
          </Callout>
        )}
        {files > 0 && (
          <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
            {fill(text.deleteCompanyHasFiles, { n: files })}
          </Callout>
        )}
        {!blocked && <p>{fill(text.deleteCompanyBody, { name })}</p>}
        <div className="gm-actions">
          <Button disabled={busy} onClick={onClose}>
            {strings.common.cancel}
          </Button>
          {!blocked && (
            <Button
              kind="danger"
              disabled={busy}
              onClick={() => void handleDelete()}
            >
              <Trash2 size={15} aria-hidden />
              {busy ? strings.common.saving : text.deleteForGood}
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}
