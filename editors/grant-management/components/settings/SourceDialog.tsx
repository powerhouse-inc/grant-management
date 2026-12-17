import { useState } from "react";
import type { FormEvent } from "react";
import { ShieldAlert } from "lucide-react";
import { sourceDraftProblem } from "../../lib/sources/presets.js";
import type {
  SourceDraft,
  SourceDraftProblem,
  SourceGives,
  SourceReader,
} from "../../lib/sources/presets.js";
import { Button, Callout, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

const text = strings.settings;

const READERS: readonly {
  value: SourceReader | "";
  label: string;
  note: string;
}[] = [
  { value: "", label: text.sourceReaderNone, note: text.sourceReaderNoneNote },
  {
    value: "WEB_PAGE",
    label: text.sourceReaderWebPage,
    note: text.sourceReaderWebPageNote,
  },
  {
    value: "EU_PORTAL",
    label: text.sourceReaderEuPortal,
    note: text.sourceReaderEuPortalNote,
  },
  {
    value: "CORDIS",
    label: text.sourceReaderCordis,
    note: text.sourceReaderCordisNote,
  },
];

const PROBLEM_TEXT: Record<SourceDraftProblem, string> = {
  TITLE_MISSING: text.sourceTitleRequired,
  URL_INVALID: text.sourceUrlInvalid,
  URL_MISSING: text.sourceUrlRequired,
  READER_GIVES_OTHER: text.sourceReaderGivesOther,
};

/** What each reader gives. Only a source added by hand lets a person choose. */
function givesOf(reader: SourceReader | null, chosen: SourceGives) {
  if (reader === "CORDIS") return "WINNERS";
  return reader === null ? chosen : "CALLS";
}

type SourceDialogProps = {
  existing?: SourceDraft;
  busy: boolean;
  externalError?: string;
  onSave: (draft: SourceDraft) => void;
  onClose: () => void;
};

/** Adds a source of the person's own, or changes one. */
export function SourceDialog({
  existing,
  busy,
  externalError,
  onSave,
  onClose,
}: SourceDialogProps) {
  const [title, setTitle] = useState(existing?.title ?? "");
  const [url, setUrl] = useState(existing?.url ?? "");
  const [reader, setReader] = useState<SourceReader | null>(
    existing ? existing.reader : "WEB_PAGE",
  );
  const [gives, setGives] = useState<SourceGives>(existing?.gives ?? "CALLS");
  const [formError, setFormError] = useState<string>();

  const error = formError ?? externalError;
  const readerNote = READERS.find((each) => each.value === (reader ?? ""));

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(undefined);
    const draft: SourceDraft = {
      title: title.trim(),
      url: url.trim(),
      reader,
      gives: givesOf(reader, gives),
    };
    const problem = sourceDraftProblem(draft);
    if (problem) {
      setFormError(PROBLEM_TEXT[problem]);
      return;
    }
    onSave(draft);
  }

  return (
    <Dialog
      title={existing ? text.editSourceTitle : text.addSourceTitle}
      close={() => {
        if (!busy) onClose();
      }}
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
          {text.sourceTitleLabel}
          <input
            type="text"
            required
            disabled={busy}
            value={title}
            placeholder={text.sourceTitlePlaceholder}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>

        <label>
          {text.sourceUrlLabel}
          <input
            type="url"
            inputMode="url"
            disabled={busy}
            value={url}
            placeholder={text.sourceUrlPlaceholder}
            onChange={(e) => setUrl(e.target.value)}
          />
        </label>

        <label>
          {text.sourceReaderLabel}
          <select
            value={reader ?? ""}
            disabled={busy}
            onChange={(e) =>
              setReader(
                e.target.value === "" ? null : (e.target.value as SourceReader),
              )
            }
          >
            {READERS.map((each) => (
              <option key={each.value} value={each.value}>
                {each.label}
              </option>
            ))}
          </select>
          {readerNote && <span className="gm-note">{readerNote.note}</span>}
        </label>

        {reader === null && (
          <label>
            {text.sourceGivesLabel}
            <select
              value={gives}
              disabled={busy}
              onChange={(e) => setGives(e.target.value as SourceGives)}
            >
              <option value="CALLS">{text.sourceGivesCalls}</option>
              <option value="WINNERS">{text.sourceGivesWinners}</option>
            </select>
          </label>
        )}

        <p className="gm-note">{text.sourcesOnServerNote}</p>

        <div className="gm-actions">
          <Button disabled={busy} onClick={onClose}>
            {strings.common.cancel}
          </Button>
          <Button type="submit" kind="primary" disabled={busy}>
            {busy ? strings.common.saving : strings.common.save}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
