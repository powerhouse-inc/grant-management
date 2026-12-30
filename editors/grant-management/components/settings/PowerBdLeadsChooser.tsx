import { usePHToast, useRenownAuth } from "@powerhousedao/reactor-browser";
import { GrantCall } from "document-models/grant-call";
import { ChevronRight, CircleCheck, Download, ShieldAlert } from "lucide-react";
import { useMemo, useState } from "react";
import { readCallState } from "../../lib/call/read-call.js";
import { fill } from "../../lib/call/text.js";
import { GRANTS_CALL_QUERY } from "../../lib/grants-types.js";
import type { GrantsCallData } from "../../lib/grants-types.js";
import { CALL_TYPE } from "../../lib/powerbd/convert.js";
import { importPowerBdLead } from "../../lib/powerbd/import.js";
import type {
  HeldCall,
  PowerBdImportProgress,
} from "../../lib/powerbd/import.js";
import { usePowerBdLeads } from "../../lib/powerbd/use-leads.js";
import {
  grantsQuery,
  problemOf,
  relateToPowerBdOnServer,
  writeOnServer,
  type ServerPowerBdLead,
  type ServerResult,
} from "../../lib/server.js";
import type { ServerProblem } from "../../lib/server.js";
import { Button, Callout, CallStatusBadge } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import {
  useDriveBackend,
  useDriveCreate,
  useDriveDocuments,
  useDriveWritable,
  useRefreshDrive,
} from "../data/driveData.js";

const text = strings.settings;

/**
 * The Power BD leads and the calls already made from them in this drive.
 * Until `full`, only how many leads are not imported yet.
 */
export function usePowerBdLeadsData(full: boolean) {
  const [appOrigin] = useState(() => window.location.origin);
  const source = usePowerBdLeads(appOrigin, full);
  const documents = useDriveDocuments();
  const [imported, setImported] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );

  const existing = useMemo(() => {
    const found = new Map<string, string>();
    for (const document of documents ?? []) {
      if (!GrantCall.utils.isDocumentOfType(document)) continue;
      const sourceId = document.state.global.externalId;
      if (typeof sourceId === "string" && sourceId !== "") {
        found.set(sourceId, document.header.id);
      }
    }
    for (const [sourceId, callId] of imported) found.set(sourceId, callId);
    return found;
  }, [documents, imported]);

  const ordered = useMemo(() => {
    if (source.leads === undefined) return undefined;
    return [...source.leads].sort((a, b) => {
      const already =
        Number(existing.has(a.sourceId)) - Number(existing.has(b.sourceId));
      return already !== 0 ? already : a.title.localeCompare(b.title);
    });
  }, [source.leads, existing]);

  const unimported = useMemo(
    () => (ordered ?? []).filter((lead) => !existing.has(lead.sourceId)),
    [ordered, existing],
  );

  const unimportedCount = ordered
    ? unimported.length
    : (source.leadIds ?? []).filter((id) => !existing.has(id)).length;

  const markImported = (sourceId: string, callId: string) =>
    setImported((before) => new Map(before).set(sourceId, callId));

  // Leads whose import stopped after their call was made, by Power BD id.
  // Kept here, so closing the chooser doesn't forget the call to go on with.
  const [unfinished, setUnfinished] = useState<
    ReadonlyMap<string, PowerBdImportProgress>
  >(() => new Map());

  return {
    ...source,
    existing,
    ordered,
    unimported,
    unimportedCount,
    markImported,
    unfinished,
    setUnfinished,
  };
}

export type PowerBdLeadsData = ReturnType<typeof usePowerBdLeadsData>;

/** The ids a call on the server holds, for a retry to skip what landed. */
async function heldBy(
  driveId: string,
  callId: string,
): Promise<ServerResult<HeldCall>> {
  const read = await grantsQuery<GrantsCallData<unknown>>(GRANTS_CALL_QUERY, {
    driveId,
    callId,
  });
  if (!read.ok) return read;
  const call = read.value.grantsCall
    ? readCallState(read.value.grantsCall.state)
    : null;
  return {
    ok: true,
    value: {
      dateIds: call?.dates.map((date) => date.id) ?? [],
      conditionIds: call?.conditions.map((condition) => condition.id) ?? [],
    },
  };
}

/**
 * Choose Power BD leads and import them into this drive. Shared by Settings
 * and the card on Now, so both show the same selection and imported state.
 * A lead whose import stopped half way is imported again into the call it
 * already has, never into a second one.
 */
export function PowerBdLeadsChooser({
  data,
  onImported,
  onOpenCall,
}: {
  data: PowerBdLeadsData;
  /** Called after the chosen leads imported without a refusal. */
  onImported?: () => void;
  /** Opens the call an imported lead became. Without it, no link is shown. */
  onOpenCall?: (callId: string) => void;
}) {
  const toast = usePHToast();
  const auth = useRenownAuth();
  const writable = useDriveWritable();
  const backend = useDriveBackend();
  const refreshDrive = useRefreshDrive();
  const { createDocument } = useDriveCreate();
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ServerProblem | undefined>();
  const { unfinished, setUnfinished } = data;

  const leads = data.ordered;
  const selectable = data.unimported;

  function toggle(sourceId: string, checked: boolean) {
    setSelected((before) => {
      const next = new Set(before);
      if (checked) next.add(sourceId);
      else next.delete(sourceId);
      return next;
    });
  }

  async function importSelected() {
    const chosen = selectable.filter((lead) => selected.has(lead.sourceId));
    if (chosen.length === 0) return;
    setProblem(undefined);
    setBusy(true);
    const done: ServerPowerBdLead[] = [];
    let failed = false;
    const stopped = new Map(unfinished);
    for (const lead of chosen) {
      const result = await importPowerBdLead(
        lead,
        {
          createCall: async (name) => {
            try {
              const id = await createDocument(name, CALL_TYPE);
              return { ok: true, value: { id } };
            } catch (error) {
              return {
                ok: false,
                problem: problemOf(error, Boolean(auth.address)),
              };
            }
          },
          writeCall: (callId, actions) => writeOnServer(callId, actions),
          readCall: (callId) =>
            backend
              ? heldBy(backend.driveId, callId)
              : Promise.resolve({
                  ok: false,
                  problem: { kind: "OTHER", message: strings.drive.noServer },
                }),
          relate: (callId, sourceId, url) =>
            relateToPowerBdOnServer(callId, sourceId, url),
        },
        unfinished.get(lead.sourceId),
      );
      if (!result.ok) {
        failed = true;
        if (result.callId !== null) stopped.set(lead.sourceId, result.progress);
        setProblem(result.problem);
        toast?.(result.problem.message, { type: "error" });
        break;
      }
      stopped.delete(lead.sourceId);
      data.markImported(lead.sourceId, result.callId);
      done.push(lead);
    }
    setUnfinished(stopped);
    setBusy(false);
    if (done.length === 0) return;
    refreshDrive();
    setSelected((before) => {
      const next = new Set(before);
      for (const lead of done) next.delete(lead.sourceId);
      return next;
    });
    toast?.(
      done.length === 1
        ? fill(text.powerBdImportedToastOne, { title: done[0]?.title ?? "" })
        : fill(text.powerBdImportedToastMany, {
            count: String(done.length),
          }),
      { type: "success" },
    );
    if (!failed) onImported?.();
  }

  return (
    <div className="gm-stack">
      {writable === false && <p className="gm-note">{text.powerBdReadOnly}</p>}

      {data.problem !== undefined && (
        <Callout
          tone="red"
          role="alert"
          icon={<ShieldAlert size={18} aria-hidden />}
          action={
            <Button onClick={data.reload}>{strings.common.tryAgain}</Button>
          }
        >
          {data.problem.message}
        </Callout>
      )}

      {data.loading && (
        <p className="gm-note" role="status">
          {text.powerBdLoading}
        </p>
      )}

      {problem !== undefined && (
        <Callout
          tone="red"
          role="alert"
          icon={<ShieldAlert size={18} aria-hidden />}
          title={text.powerBdImportErrorTitle}
        >
          <p>{problem.message}</p>
          {unfinished.size > 0 && (
            <p className="gm-note">{text.powerBdRetryNote}</p>
          )}
        </Callout>
      )}

      {data.leads !== undefined && data.leads.length === 0 && (
        <p className="gm-note">{text.powerBdEmpty}</p>
      )}

      {leads !== undefined && leads.length > 0 && selectable.length === 0 && (
        <p className="gm-note">{text.powerBdAllImported}</p>
      )}

      {selectable.length > 1 && (
        <div className="gm-actions">
          <Button
            kind="quiet"
            disabled={busy}
            onClick={() =>
              setSelected(new Set(selectable.map((lead) => lead.sourceId)))
            }
          >
            {text.powerBdSelectAll}
          </Button>
          <Button
            kind="quiet"
            disabled={busy || selected.size === 0}
            onClick={() => setSelected(new Set())}
          >
            {text.powerBdClearSelection}
          </Button>
        </div>
      )}

      {leads !== undefined && leads.length > 0 && (
        <div className="gm-stack-sm">
          {leads.map((lead) => {
            const already = data.existing.has(lead.sourceId);
            return (
              <LeadRow
                key={lead.sourceId}
                lead={lead}
                imported={already}
                onOpen={
                  already && onOpenCall
                    ? () => {
                        const callId = data.existing.get(lead.sourceId);
                        if (callId) onOpenCall(callId);
                      }
                    : undefined
                }
                checked={selected.has(lead.sourceId)}
                busy={busy}
                disabled={writable === false}
                onCheck={(checked) => toggle(lead.sourceId, checked)}
              />
            );
          })}
        </div>
      )}

      {selectable.length > 0 && (
        <div className="gm-actions">
          <Button
            kind="primary"
            disabled={busy || selected.size === 0 || writable === false}
            onClick={() => void importSelected()}
          >
            <Download size={15} aria-hidden />
            {busy
              ? text.powerBdImporting
              : selected.size > 0
                ? fill(text.powerBdImportSelectedCount, {
                    count: String(selected.size),
                  })
                : text.powerBdImportSelected}
          </Button>
        </div>
      )}
    </div>
  );
}

function LeadRow({
  lead,
  imported,
  checked,
  busy,
  disabled,
  onCheck,
  onOpen,
}: {
  lead: ServerPowerBdLead;
  imported: boolean;
  checked: boolean;
  busy: boolean;
  disabled: boolean;
  onCheck: (checked: boolean) => void;
  /** Opens the call the lead became, when it is imported. */
  onOpen: (() => void) | undefined;
}) {
  const meta = [lead.details.funder, lead.details.programme, lead.driveName]
    .filter(Boolean)
    .join(" · ");
  const body = (
    <div className="gm-stack-sm" style={{ gap: "2px" }}>
      <div className="gm-row gm-wrap-row">
        <strong>{lead.title}</strong>
        <CallStatusBadge value={lead.status} />
      </div>
      <p className="gm-note">{meta || text.powerBdNoFunder}</p>
    </div>
  );
  return (
    <article className="gm-list-item gm-between">
      {imported ? (
        body
      ) : (
        <label
          className="gm-check"
          style={{ alignItems: "flex-start", flex: 1 }}
        >
          <input
            type="checkbox"
            aria-label={fill(text.powerBdSelectLead, { title: lead.title })}
            checked={checked}
            disabled={busy || disabled}
            onChange={(event) => onCheck(event.target.checked)}
          />
          {body}
        </label>
      )}
      {imported && (
        <span className="gm-row gm-wrap-row">
          <span className="gm-badge" data-tone="green">
            <CircleCheck size={14} aria-hidden />
            {text.powerBdImportedBadge}
          </span>
          {onOpen && (
            <Button
              kind="quiet"
              aria-label={fill(text.powerBdOpenCallOf, { title: lead.title })}
              onClick={onOpen}
            >
              {text.powerBdOpenCall}
              <ChevronRight size={16} aria-hidden />
            </Button>
          )}
        </span>
      )}
    </article>
  );
}
