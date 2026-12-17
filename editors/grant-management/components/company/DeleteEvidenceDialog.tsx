import { useState } from "react";
import { usePHToast, useRenownAuth } from "@powerhousedao/reactor-browser";
import { GrantSettings } from "document-models/grant-settings";
import { ShieldAlert, Trash2, TriangleAlert } from "lucide-react";
import { fill } from "../../lib/call/text.js";
import { evidenceTitle } from "../../lib/companies.js";
import type { EvidenceDocument } from "../../lib/companies.js";
import { formatDispatchErrors } from "../../lib/errors.js";
import { Button, Callout, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { useDriveWrite } from "../data/driveData.js";

const text = strings.company;

type DeleteEvidenceDialogProps = {
  doc: EvidenceDocument;
  /** The names of the applications that use the file. */
  usedBy: readonly string[];
  /** The drive's settings, where a deleted personal file is listed for an admin to erase. */
  settingsId: string | null;
  onClose: () => void;
};

/**
 * Deletes one evidence file for everyone, after saying what it is and that it
 * can't be brought back. A personal file is then listed in Settings, because
 * only an admin can have its stored bytes erased.
 */
export function DeleteEvidenceDialog({
  doc,
  usedBy,
  settingsId,
  onClose,
}: DeleteEvidenceDialogProps) {
  const write = useDriveWrite();
  const auth = useRenownAuth();
  const toast = usePHToast();
  const signedIn = Boolean(auth.address);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const personal = doc.state.global.personal;
  const title = evidenceTitle(doc);

  async function handleDelete() {
    setBusy(true);
    setError(undefined);
    try {
      await write.remove(doc.header.id);
    } catch (err) {
      setBusy(false);
      setError(
        formatDispatchErrors(
          [err instanceof Error ? err : new Error(String(err))],
          { signedIn },
        ),
      );
      return;
    }
    let listed = !personal;
    if (personal && settingsId !== null) {
      await write.dispatchTo(
        GrantSettings.actions.recordErasureNeeded({
          documentId: doc.header.id,
          name: doc.header.name,
          deletedAt: new Date().toISOString(),
          why: text.erasureWhyPerson,
        }),
        settingsId,
        undefined,
        (_next, { rejected }) => {
          listed = rejected.length === 0;
        },
      );
    }
    setBusy(false);
    if (listed) {
      toast?.(text.deletedToast, { type: "success" });
    } else {
      toast?.(fill(text.deletePersonalNotListed, { name: doc.header.name }), {
        type: "error",
      });
    }
    onClose();
  }

  return (
    <Dialog
      title={text.deleteEvidenceTitle}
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
        <p>{fill(text.deleteEvidenceBody, { title })}</p>
        {usedBy.length > 0 && (
          <Callout tone="amber" icon={<TriangleAlert size={18} aria-hidden />}>
            {fill(text.deleteEvidenceUsed, {
              applications: usedBy.join(", "),
            })}
          </Callout>
        )}
        {personal && <p className="gm-note">{text.deletePersonalNote}</p>}
        <div className="gm-actions">
          <Button disabled={busy} onClick={onClose}>
            {strings.common.cancel}
          </Button>
          <Button
            kind="danger"
            disabled={busy}
            onClick={() => void handleDelete()}
          >
            <Trash2 size={15} aria-hidden />
            {busy ? strings.common.saving : text.deleteForGood}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
