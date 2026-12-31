import { useRef, useState } from "react";
import { usePHToast, useRenownAuth } from "@powerhousedao/reactor-browser";
import { GrantSource } from "document-models/grant-source";
import {
  CircleCheck,
  CircleMinus,
  Clock3,
  Hand,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  SearchX,
  ShieldAlert,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { fill } from "../../lib/call/text.js";
import { formatDayTime } from "../../lib/dates.js";
import { GRANTS_SOURCES_QUERY } from "../../lib/grants-types.js";
import type { GrantsSourcesData } from "../../lib/grants-types.js";
import { writeOnServer } from "../../lib/server.js";
import type { ServerProblem } from "../../lib/server.js";
import {
  SOURCE_PRESETS,
  presetOf,
  presetsNotAdded,
} from "../../lib/sources/presets.js";
import type {
  SourceDraft,
  SourceGives,
  SourcePreset,
  SourcePresetId,
  SourceReader,
} from "../../lib/sources/presets.js";
import {
  editsNotShown,
  sortSources,
  sourceStatus,
  withEdits,
} from "../../lib/sources/status.js";
import type {
  SourceEdit,
  SourceRow,
  SourceStatus,
} from "../../lib/sources/status.js";
import { useGrantsQuery } from "../../lib/use-grants.js";
import {
  GATHER_LIST_MS,
  useReloadOnChange,
} from "../../lib/use-reload-on-change.js";
import {
  Button,
  Callout,
  Dialog,
  Panel,
  SourceProblemBadge,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { plainError } from "../../kit/plain-words/plain-error.js";
import {
  useDriveCreate,
  useDriveWrite,
  useRecordsProgress,
} from "../data/driveData.js";
import { SourceDialog } from "./SourceDialog.js";

const text = strings.settings;

const SOURCE_TYPE = GrantSource.documentModel.global.id;

/** While a write waits to show in the index, ask this often. */
const CATCH_UP_MS = 3000;

const TRAPS: Record<SourcePresetId, string> = {
  EU_PORTAL: text.sourceTrapEuPortal,
  NLNET: text.sourceTrapNlnet,
  ARIS: text.sourceTrapAris,
  INNOSUISSE_CALLS: text.sourceTrapInnosuisseCalls,
  INNOSUISSE_START_UP: text.sourceTrapInnosuisseStartUp,
  MOZILLA: text.sourceTrapMozilla,
  HORIZON_WINNERS: text.sourceTrapHorizonWinners,
};

const READER_LABELS: Record<SourceReader, string> = {
  EU_PORTAL: text.sourceReaderEuPortal,
  WEB_PAGE: text.sourceReaderWebPage,
  CORDIS: text.sourceReaderCordis,
};

function isReader(value: string | null): value is SourceReader {
  return value === "EU_PORTAL" || value === "WEB_PAGE" || value === "CORDIS";
}

function found(count: number | null): string {
  if (count === null) return "";
  return count === 1
    ? text.sourceFoundOne
    : fill(text.sourceFoundMany, { n: count });
}

/** The sentence under a source's name: when it was last checked, or when it last worked. */
function statusNote(status: SourceStatus): string {
  switch (status.kind) {
    case "OFF":
      return text.sourceOffNote;
    case "BY_HAND":
      return text.sourceReaderNoneNote;
    case "NOT_CHECKED":
      return text.sourceNotCheckedNote;
    case "FOUND_NOTHING":
      return fill(text.sourceFoundNothingNote, {
        when: formatDayTime(status.lastCheckAt),
      });
    case "FAILED": {
      if (status.lastGoodAt === null) {
        return status.neverWorked
          ? text.sourceNeverWorked
          : text.sourceLastWorkedUnknown;
      }
      const worked = fill(text.sourceLastWorked, {
        when: formatDayTime(status.lastGoodAt),
      });
      const count = found(status.lastGoodCount);
      return count ? `${worked} · ${count}` : worked;
    }
    default: {
      const checked = fill(text.sourceLastCheck, {
        when: formatDayTime(status.lastCheckAt),
      });
      const count = found(status.count);
      return count ? `${checked} · ${count}` : checked;
    }
  }
}

function StatusBadge({ status }: { status: SourceStatus }) {
  switch (status.kind) {
    case "FAILED":
      return status.problem ? (
        <SourceProblemBadge value={status.problem} />
      ) : (
        <span className="gm-badge" data-tone="red">
          <TriangleAlert size={14} aria-hidden />
          {text.sourceFailed}
        </span>
      );
    case "OFF":
      return (
        <span className="gm-badge" data-tone="slate">
          <CircleMinus size={14} aria-hidden />
          {text.sourceOff}
        </span>
      );
    case "BY_HAND":
      return (
        <span className="gm-badge" data-tone="slate">
          <Hand size={14} aria-hidden />
          {text.sourceByHand}
        </span>
      );
    case "NOT_CHECKED":
      return (
        <span className="gm-badge" data-tone="slate">
          <Clock3 size={14} aria-hidden />
          {text.sourceNotChecked}
        </span>
      );
    case "FOUND_NOTHING":
      return (
        <span className="gm-badge" data-tone="amber">
          <SearchX size={14} aria-hidden />
          {text.sourceFoundNothing}
        </span>
      );
    case "LATE":
      return (
        <span className="gm-badge" data-tone="amber">
          <Clock3 size={14} aria-hidden />
          {text.sourceLate}
        </span>
      );
    default:
      return (
        <span className="gm-badge" data-tone="green">
          <CircleCheck size={14} aria-hidden />
          {text.sourceWorking}
        </span>
      );
  }
}

type SourcesPanelProps = {
  /** The Grant Management drive the sources live in. */
  driveId: string;
  active: boolean;
  onOpen: () => void;
};

/**
 * The sources we watch. They live in this drive on the server, so the list
 * comes from the subgraph and every change is written on the server.
 */
export function SourcesPanel({ driveId, active, onOpen }: SourcesPanelProps) {
  const { createDocument } = useDriveCreate();
  const write = useDriveWrite();
  const toast = usePHToast();
  // Every change is signed on the server: signed out, nothing is offered.
  const signedOut = !useRenownAuth().address;
  // A source created whose details did not save yet, by what added it, so a
  // second try fills that one in instead of leaving an empty one behind.
  const created = useRef(new Map<string, string>());
  const [deleting, setDeleting] = useState<SourceRow | null>(null);
  const [deleteError, setDeleteError] = useState<string>();
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [edits, setEdits] = useState<SourceEdit[]>([]);
  const sources = useGrantsQuery<GrantsSourcesData>(
    GRANTS_SOURCES_QUERY,
    { driveId },
    { refreshMs: edits.length > 0 ? CATCH_UP_MS : undefined },
  );
  const progress = useRecordsProgress(SOURCE_TYPE);
  useReloadOnChange(progress, sources.reload, GATHER_LIST_MS);
  const [dialog, setDialog] = useState<
    { mode: "add" } | { mode: "edit"; row: SourceRow } | null
  >(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [dialogError, setDialogError] = useState<string>();
  const [nowMs] = useState(() => Date.now());

  // Forget a write once the index shows it, so a later change by someone else isn't hidden.
  const listed = sources.data?.grantsSources;
  const [seen, setSeen] = useState(listed);
  if (listed !== seen) {
    setSeen(listed);
    if (listed) setEdits(editsNotShown(listed, edits));
  }

  const rows = sortSources(withEdits(listed ?? [], edits), nowMs).filter(
    (row) => !gone.has(row.id),
  );
  const offered = presetsNotAdded(SOURCE_PRESETS, rows);
  const problem: ServerProblem | undefined = sources.problem;

  function remember(edit: SourceEdit) {
    setEdits((before) => [...before, edit]);
    sources.reload();
  }

  async function toggle(row: SourceRow, active: boolean) {
    setError(undefined);
    setBusy(row.id);
    const written = await writeOnServer(row.id, [
      GrantSource.actions.setActive({ active }),
    ]);
    setBusy(null);
    if (!written.ok) {
      setError(written.problem.message);
      return;
    }
    remember({ id: row.id, active });
  }

  async function add(
    draft: SourceDraft,
    key: string,
    fail: (message: string) => void,
  ): Promise<boolean> {
    setBusy(key);
    let id = created.current.get(key);
    if (id === undefined) {
      try {
        id = await createDocument(draft.title, SOURCE_TYPE);
      } catch (error) {
        setBusy(null);
        fail(plainError(error, "add this source"));
        return false;
      }
      created.current.set(key, id);
    }
    const written = await writeOnServer(id, [
      GrantSource.actions.setSource({
        title: draft.title,
        url: draft.url || null,
        reader: draft.reader,
        gives: draft.gives,
      }),
    ]);
    setBusy(null);
    if (!written.ok) {
      fail(written.problem.message);
      return false;
    }
    created.current.delete(key);
    remember({
      id,
      title: draft.title,
      url: draft.url || null,
      reader: draft.reader,
      gives: draft.gives,
      active: true,
    });
    return true;
  }

  async function addPreset(preset: SourcePreset) {
    setError(undefined);
    await add(
      {
        title: preset.title,
        url: preset.url ?? "",
        reader: preset.reader,
        gives: preset.gives,
      },
      preset.id,
      setError,
    );
  }

  async function save(draft: SourceDraft) {
    setDialogError(undefined);
    if (dialog?.mode !== "edit") {
      if (await add(draft, "dialog", setDialogError)) setDialog(null);
      return;
    }
    const { row } = dialog;
    setBusy("dialog");
    const written = await writeOnServer(row.id, [
      GrantSource.actions.setSource({
        title: draft.title,
        url: draft.url || null,
        reader: draft.reader,
        gives: draft.gives,
      }),
    ]);
    setBusy(null);
    if (!written.ok) {
      setDialogError(written.problem.message);
      return;
    }
    remember({
      id: row.id,
      title: draft.title,
      url: draft.url || null,
      reader: draft.reader,
      gives: draft.gives,
    });
    setDialog(null);
  }

  async function remove() {
    if (!deleting) return;
    setDeleteError(undefined);
    setBusy(deleting.id);
    try {
      await write.remove(deleting.id);
    } catch (error) {
      setBusy(null);
      setDeleteError(plainError(error, "delete this source"));
      return;
    }
    setBusy(null);
    const id = deleting.id;
    setGone((before) => new Set([...before, id]));
    setEdits((before) => before.filter((edit) => edit.id !== id));
    for (const [key, made] of created.current) {
      if (made === id) created.current.delete(key);
    }
    setDeleting(null);
    toast?.(text.sourceDeleted, { type: "success" });
    sources.reload();
  }

  if (!active) {
    // Failed, late and empty checks sort first. Keep a shortcut visible from every section.
    const row = rows.at(0);
    const first = row && sourceStatus(row, nowMs);
    if (
      !problem &&
      !error &&
      first?.kind !== "FAILED" &&
      first?.kind !== "LATE" &&
      first?.kind !== "FOUND_NOTHING"
    )
      return null;
    return (
      <Button className="gm-settings-alert" onClick={onOpen}>
        <TriangleAlert aria-hidden />
        {text.checkSources}
      </Button>
    );
  }

  return (
    <Panel className="gm-stack">
      <div className="gm-between gm-settings-head">
        <div>
          <h2>{text.sourcesHeading}</h2>
          <p className="gm-note">{text.sourcesNote}</p>
        </div>
        <Button
          kind="primary"
          disabled={signedOut}
          title={signedOut ? text.sourcesSignIn : undefined}
          onClick={() => {
            setDialogError(undefined);
            setDialog({ mode: "add" });
          }}
        >
          <Plus size={16} aria-hidden />
          {text.addSource}
        </Button>
      </div>

      {signedOut && <p className="gm-note">{text.sourcesSignIn}</p>}

      {error && (
        <Callout
          tone="red"
          role="alert"
          icon={<ShieldAlert size={18} aria-hidden />}
        >
          {error}
        </Callout>
      )}

      {problem && (
        <Callout
          tone="amber"
          role="status"
          icon={<TriangleAlert size={18} aria-hidden />}
          action={
            <Button onClick={sources.reload}>
              <RefreshCw size={15} aria-hidden />
              {strings.common.tryAgain}
            </Button>
          }
        >
          {problem.message}
        </Callout>
      )}

      {sources.loading && listed === undefined && !problem && (
        <p className="gm-note" role="status">
          {text.sourcesLoading}
        </p>
      )}

      {listed !== undefined && rows.length === 0 && (
        <p className="gm-note">{text.sourcesEmpty}</p>
      )}

      {rows.length > 0 && (
        <div className="gm-settings-rows">
          {rows.map((row) => {
            const status = sourceStatus(row, nowMs);
            const preset = presetOf(row);
            const failed = status.kind === "FAILED";
            return (
              <article
                key={row.id}
                className={
                  "gm-list-item gm-stack-sm" + (failed ? " gm-expired" : "")
                }
              >
                <div className="gm-between">
                  <div className="gm-row gm-wrap-row">
                    <strong>{row.title ?? row.url ?? row.id}</strong>
                    <StatusBadge status={status} />
                  </div>
                  <div className="gm-row gm-wrap-row gm-settings-actions">
                    <label className="gm-check">
                      <input
                        type="checkbox"
                        checked={row.active}
                        disabled={busy !== null || signedOut}
                        onChange={(e) => void toggle(row, e.target.checked)}
                      />
                      {text.sourceWatchLabel}
                    </label>
                    <Button
                      disabled={busy !== null || signedOut}
                      onClick={() => {
                        setDialogError(undefined);
                        setDialog({ mode: "edit", row });
                      }}
                    >
                      <Pencil size={15} aria-hidden />
                      {strings.common.edit}
                    </Button>
                    <Button
                      kind="danger"
                      disabled={busy !== null || signedOut}
                      onClick={() => {
                        setDeleteError(undefined);
                        setDeleting(row);
                      }}
                    >
                      <Trash2 size={15} aria-hidden />
                      {text.sourceDelete}
                    </Button>
                  </div>
                </div>
                <p className="gm-note">
                  {statusNote(status)}
                  {isReader(row.reader)
                    ? ` · ${READER_LABELS[row.reader]}`
                    : ""}
                  {row.gives === "WINNERS"
                    ? ` · ${text.sourceGivesWinners}`
                    : ""}
                </p>
                {row.url && <p className="gm-note gm-source-url">{row.url}</p>}
                {preset && (
                  <p className="gm-note gm-row gm-source-trap">
                    <Info size={14} aria-hidden />
                    <span>{TRAPS[preset.id]}</span>
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {offered.length > 0 && (
        <section className="gm-stack-sm" aria-label={text.sourcePresetsHeading}>
          <div>
            <h3>{text.sourcePresetsHeading}</h3>
            <p className="gm-note">{text.sourcePresetsNote}</p>
          </div>
          {offered.map((preset) => (
            <div key={preset.id} className="gm-between gm-list-item">
              <div className="gm-stack-sm gm-source-preset">
                <strong>{preset.title}</strong>
                <p className="gm-note">
                  {preset.reader
                    ? READER_LABELS[preset.reader]
                    : text.sourceByHand}
                  {preset.url ? ` · ${preset.url}` : ""}
                </p>
                <p className="gm-note gm-row gm-source-trap">
                  <Info size={14} aria-hidden />
                  <span>{TRAPS[preset.id]}</span>
                </p>
              </div>
              <Button
                disabled={busy !== null || signedOut}
                aria-label={`${text.sourcePresetAdd}: ${preset.title}`}
                onClick={() => void addPreset(preset)}
              >
                <Plus size={15} aria-hidden />
                {busy === preset.id
                  ? strings.common.saving
                  : text.sourcePresetAdd}
              </Button>
            </div>
          ))}
        </section>
      )}

      <p className="gm-note">{text.sourcesOnServerNote}</p>

      {dialog && (
        <SourceDialog
          existing={
            dialog.mode === "edit"
              ? {
                  title: dialog.row.title ?? "",
                  url: dialog.row.url ?? "",
                  reader: isReader(dialog.row.reader)
                    ? dialog.row.reader
                    : null,
                  gives: (dialog.row.gives === "WINNERS"
                    ? "WINNERS"
                    : "CALLS") satisfies SourceGives,
                }
              : undefined
          }
          busy={busy === "dialog"}
          externalError={dialogError}
          onSave={(draft) => void save(draft)}
          onClose={() => setDialog(null)}
        />
      )}

      {deleting && (
        <Dialog
          title={text.sourceDeleteTitle}
          close={() => {
            if (busy === null) setDeleting(null);
          }}
        >
          <div className="gm-stack">
            {deleteError && (
              <Callout
                tone="red"
                role="alert"
                icon={<ShieldAlert size={18} aria-hidden />}
              >
                {deleteError}
              </Callout>
            )}
            <p>
              {fill(text.sourceDeleteBody, {
                name: deleting.title ?? deleting.url ?? deleting.id,
              })}
            </p>
            <div className="gm-actions">
              <Button
                disabled={busy !== null}
                onClick={() => setDeleting(null)}
              >
                {strings.common.cancel}
              </Button>
              <Button
                kind="danger"
                disabled={busy !== null}
                onClick={() => void remove()}
              >
                <Trash2 size={15} aria-hidden />
                {busy === deleting.id
                  ? strings.common.saving
                  : text.sourceDelete}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </Panel>
  );
}
