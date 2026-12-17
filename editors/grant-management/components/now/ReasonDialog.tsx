import { useId, useState } from "react";
import type { FormEvent } from "react";
import { Lock, ShieldAlert } from "lucide-react";
import { Button, Callout, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

type ReasonDialogProps = {
  title: string;
  /** What the reason is about: the call's title. */
  about: string;
  prompt: string;
  note: string;
  action: string;
  /** Why this person can't do it, when they can't. The form is then locked. */
  locked?: string;
  /** Saves the reason. Gives the refusal in plain words, or null when saved. */
  save: (reason: string) => Promise<string | null>;
  close: () => void;
};

/**
 * Asks for a reason before a record that stays: turning down a suggestion
 * or explaining a missed grant. It says there is no undo, and shows a
 * refusal instead of closing on it.
 */
export function ReasonDialog({
  title,
  about,
  prompt,
  note,
  action,
  locked,
  save,
  close,
}: ReasonDialogProps) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = reason.trim();
    if (!trimmed) {
      setError(strings.common.reasonRequired);
      return;
    }
    setError(undefined);
    setSaving(true);
    const refusal = await save(trimmed);
    setSaving(false);
    if (refusal === null) close();
    else setError(refusal);
  }

  return (
    <Dialog title={title} close={close}>
      <form className="gm-stack" onSubmit={(e) => void submit(e)}>
        <p>
          <strong>{about}</strong>
        </p>
        <p className="gm-note">{note}</p>
        {locked && (
          <Callout tone="amber" icon={<Lock size={18} aria-hidden />}>
            {locked}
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
        <label htmlFor={id}>{prompt}</label>
        <textarea
          id={id}
          rows={4}
          required
          value={reason}
          disabled={Boolean(locked)}
          onChange={(e) => setReason(e.target.value)}
        />
        <p className="gm-note">{strings.common.noUndoNotice}</p>
        <div className="gm-actions">
          <Button onClick={close}>{strings.common.cancel}</Button>
          <Button
            type="submit"
            kind="primary"
            disabled={saving || Boolean(locked)}
          >
            {saving ? strings.common.saving : action}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
