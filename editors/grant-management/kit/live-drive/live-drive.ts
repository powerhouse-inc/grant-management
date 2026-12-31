/**
 * A drive's live copy, read from and written to the server that keeps it.
 *
 * Grant Management keeps this instead of reading Connect's synced copy, and
 * never falls back to a browser-local drive. Pure: the server is a port, so
 * the rules here are tested without a network.
 */
import type { Action, PHDocument } from "document-model";
import { asNode } from "../drive/server-drive.js";
import type { NodeLike } from "../drive-plan.js";
import { plainError } from "../plain-words/plain-error.js";
import { inOrder } from "./in-order.js";

/** How far a document has come, by scope. */
export type Revisions = Readonly<Record<string, number | undefined>>;

/** What the live copy needs from the drive's server. */
export interface DriveSource {
  /** The drive document itself. */
  getDrive: () => Promise<PHDocument>;
  /** These records; one the server refuses or no longer has is left out. */
  getMany: (ids: readonly string[]) => Promise<readonly PHDocument[]>;
  /** How far each of these has come on the server; one it does not tell about is left out. */
  revisions: (
    ids: readonly string[],
  ) => Promise<ReadonlyMap<string, Revisions>>;
  /** Applies actions to a document; returns it with the operations they appended. */
  execute: (id: string, actions: readonly Action[]) => Promise<PHDocument>;
}

export interface LiveDriveSnapshot {
  status: "loading" | "ready" | "failed";
  /** Why the last read failed; the data read before it stays. */
  error?: string;
  drive?: PHDocument;
  /** The tree; undefined until first read. */
  nodes?: readonly NodeLike[];
  /** The records, in the tree's order; undefined until first read. */
  documents?: readonly PHDocument[];
  byId: ReadonlyMap<string, PHDocument>;
}

/** A change the server announced: which documents, and how far they have come. */
export interface DriveChange {
  type: string;
  documents: readonly { id: string; revision?: Revisions }[];
  parentId?: string | null;
}

/**
 * What a document becomes with these actions, as far as the page can tell;
 * undefined when it cannot, or when the document would refuse one of them.
 */
export type Predict = (
  document: PHDocument,
  actions: readonly Action[],
) => PHDocument | undefined;

/** An action the document did not apply, as Connect reports one. */
export type Rejected = Error & {
  documentId: string;
  scope: string;
  actionId: string;
  actionType: string;
  index: number;
  kind: "reducer-error" | "denied";
};

/** The actions among `actions` whose operations in `document` carry an error. */
export function rejectedActions(
  document: PHDocument,
  actions: readonly Action[],
): Rejected[] {
  const asked = new Set(actions.map((a) => a.id));
  const out: Rejected[] = [];
  const operationsByScope = document.operations as
    | Record<
        string,
        | readonly {
            error?: string | null;
            action: { id: string; type: string };
            index: number;
          }[]
        | undefined
      >
    | undefined;
  for (const [scope, operations] of Object.entries(operationsByScope ?? {})) {
    for (const op of operations ?? []) {
      if (!op.error || !asked.has(op.action.id)) continue;
      out.push(
        Object.assign(new Error(op.error), {
          name: "OperationRejectedError",
          documentId: document.header.id,
          scope,
          actionId: op.action.id,
          actionType: op.action.type,
          index: op.index,
          kind: "reducer-error" as const,
        }),
      );
    }
  }
  return out;
}

/** How far a document has come: the sum of its scopes' revisions. */
function progress(document: PHDocument): number {
  const revisions = document.header.revision as
    | Record<string, number | undefined>
    | undefined;
  return Object.values(revisions ?? {}).reduce<number>(
    (sum, n) => sum + (n ?? 0),
    0,
  );
}

/** Whether the server has something of a document that the page has not. */
function isNewer(there: Revisions, here: PHDocument | undefined): boolean {
  const held = here?.header.revision as Revisions | undefined;
  return Object.entries(there).some(
    ([scope, n]) => (n ?? 0) > (held?.[scope] ?? 0),
  );
}

function treeOf(drive: PHDocument): NodeLike[] {
  const nodes = (drive.state as { global?: { nodes?: unknown } } | undefined)
    ?.global?.nodes;
  return Array.isArray(nodes)
    ? nodes.map(asNode).filter((n): n is NodeLike => n !== undefined)
    : [];
}

const fileIds = (nodes: readonly NodeLike[]) =>
  nodes.filter((n) => n.kind.toLowerCase() === "file").map((n) => n.id);
const say = (e: unknown) => plainError(e, "load this drive");

/** Between two loads of what changed: a job writes many changes in a row. */
export const LOAD_AGAIN_MS = 400;

export function createLiveDrive(
  driveId: string,
  source: DriveSource,
  predict: Predict = () => undefined,
) {
  let snapshot: LiveDriveSnapshot = {
    status: "loading",
    byId: new Map(),
  };
  const listeners = new Set<() => void>();
  let reading: Promise<void> | undefined;
  let again = false;
  /** The records as the server gave them. The snapshot shows the writes on their way on top. */
  let held: ReadonlyMap<string, PHDocument> = new Map();
  let sending: readonly { id: string; actions: readonly Action[] }[] = [];
  /** Listed records that the server kept back: asked for again once it tells of them. */
  const withheld = new Set<string>();
  /** What changed on the server and is not loaded yet, and how far it has come there. */
  const wanted = new Map<string, Revisions>();
  let treeWanted = false;
  let loading: Promise<void> | undefined;

  const ordered = (
    nodes: readonly NodeLike[],
    byId: ReadonlyMap<string, PHDocument>,
  ) =>
    fileIds(nodes).flatMap((id) => {
      const d = byId.get(id);
      return d ? [d] : [];
    });
  const publish = (next: Partial<LiveDriveSnapshot> = {}) => {
    const nodes = next.nodes ?? snapshot.nodes;
    const byId = new Map(held);
    for (const { id, actions } of sending) {
      const document = byId.get(id);
      const shown = document && predict(document, actions);
      if (shown) byId.set(id, shown);
    }
    const documents = nodes && ordered(nodes, byId);
    snapshot = { ...snapshot, ...next, byId, documents };
    for (const listener of listeners) listener();
  };

  /** Reads records, and remembers which of them the server kept back. */
  async function read(ids: readonly string[]) {
    if (ids.length === 0) return [];
    const documents = await source.getMany(ids);
    for (const id of ids) withheld.add(id);
    for (const d of documents) withheld.delete(d.header.id);
    return documents;
  }

  /** Takes a tree in, and reads the records it lists that are not held. */
  async function takeTree(drive: PHDocument) {
    if (snapshot.drive && progress(drive) < progress(snapshot.drive)) return;
    const nodes = treeOf(drive);
    const ids = fileIds(nodes);
    const fetched = await read(
      ids.filter((id) => !held.has(id) && !withheld.has(id)),
    );
    if (snapshot.drive && progress(drive) < progress(snapshot.drive)) {
      // A newer tree came in while this one was read.
      takeRecords(fetched);
      return;
    }
    const byId = new Map<string, PHDocument>();
    for (const id of ids) {
      const d = held.get(id);
      if (d) byId.set(id, d);
    }
    for (const d of fetched) {
      const before = byId.get(d.header.id);
      if (!before || progress(d) >= progress(before)) byId.set(d.header.id, d);
    }
    held = byId;
    publish({
      status: "ready",
      error: undefined,
      drive,
      nodes,
    });
  }

  /** Asks how far the server is, and loads only what has moved on. */
  async function catchUp(nodes: readonly NodeLike[]) {
    const ids = fileIds(nodes);
    const there = await source.revisions([driveId, ...ids]);
    const tree = there.get(driveId);
    // A drive it tells nothing about is read, which says why.
    if (!tree || isNewer(tree, snapshot.drive))
      await takeTree(await source.getDrive());
    // One it tells nothing about any more is gone, or kept back from this person.
    const lost = new Set(ids.filter((id) => held.has(id) && !there.has(id)));
    if (lost.size > 0) {
      for (const id of lost) withheld.add(id);
      held = new Map([...held].filter(([id]) => !lost.has(id)));
      publish();
    }
    // The tree may have changed just now: what it no longer lists is not loaded.
    for (const id of fileIds(snapshot.nodes ?? [])) {
      const revision = there.get(id);
      if (revision) wanted.set(id, revision);
    }
    if (snapshot.error !== undefined) publish({ error: undefined });
    await load();
  }

  /**
   * Brings the copy up to date: the first time it reads the whole drive, later
   * only what changed. One at a time; a call during one runs after it.
   */
  function refresh(): Promise<void> {
    if (reading) {
      again = true;
      return reading;
    }
    const { nodes } = snapshot;
    reading = (nodes ? catchUp(nodes) : source.getDrive().then(takeTree))
      .catch((e: unknown) =>
        publish({
          status: snapshot.nodes ? "ready" : "failed",
          error: say(e),
        }),
      )
      .finally(() => {
        reading = undefined;
        if (again) {
          again = false;
          void refresh();
        }
      });
    return reading;
  }

  /** Re-reads the tree only, and the records it lists that are not held yet. */
  async function syncTree(): Promise<void> {
    await takeTree(await source.getDrive());
  }

  /** Takes records in, newer than held; ignores documents not in this drive. */
  function takeRecords(documents: readonly PHDocument[]) {
    const listed = new Set(fileIds(snapshot.nodes ?? []));
    const byId = new Map(held);
    let taken = false;
    for (const d of documents) {
      const id = d.header.id;
      const before = byId.get(id);
      if (!listed.has(id) || (before && progress(d) < progress(before)))
        continue;
      withheld.delete(id);
      byId.set(id, d);
      taken = true;
    }
    held = byId;
    if (taken) publish();
    return taken;
  }

  /** What may be loaded now. A write on its way brings its document itself. */
  const due = () =>
    [...wanted.keys()].filter(
      (id) =>
        isNewer(wanted.get(id) ?? {}, held.get(id)) &&
        !sending.some((each) => each.id === id),
    );

  /** Loads what changed: the first at once, and what comes meanwhile together. */
  function load(): Promise<void> {
    loading ??= (async () => {
      for (let first = true; treeWanted || due().length > 0; first = false) {
        if (!first)
          await new Promise((done) => setTimeout(done, LOAD_AGAIN_MS));
        const ids = due();
        for (const id of ids) wanted.delete(id);
        const tree = treeWanted;
        treeWanted = false;
        try {
          if (tree) await syncTree();
          takeRecords(await read(ids));
        } catch (e) {
          // The next comparison finds them again.
          publish({ error: say(e) });
        }
      }
    })().finally(() => {
      loading = undefined;
    });
    return loading;
  }

  /** Hears of a change the server announced, and loads what the page has not got. */
  function change(event: DriveChange): Promise<void> {
    const { documents, parentId } = event;
    if (!snapshot.nodes) {
      // The read under way may have passed it already.
      if (reading) again = true;
      return Promise.resolve();
    }
    const listed = new Set(fileIds(snapshot.nodes));
    const records = documents.filter((d) => listed.has(d.id));
    const onlyUpdated = event.type === "updated";
    if (event.type === "deleted") {
      const gone = new Set(records.map((d) => d.id));
      if (records.some((d) => held.has(d.id))) {
        held = new Map([...held].filter(([id]) => !gone.has(id)));
        publish();
      }
    } else {
      for (const d of records) if (d.revision) wanted.set(d.id, d.revision);
    }
    const tree = documents.find((d) => d.id === driveId);
    if (
      (tree && isNewer(tree.revision ?? {}, snapshot.drive)) ||
      (parentId === driveId &&
        (!onlyUpdated || records.length < documents.length))
    )
      treeWanted = true;
    return load();
  }

  /**
   * Writes to a document on the server. What the page can tell shows at once;
   * the answer of the server takes its place, and a failure takes it back.
   */
  async function write(id: string, actions: readonly Action[]) {
    // Keep the order of the caller: the server sorts one write by time.
    const sent = { id, actions: inOrder(actions) };
    const settle = () => {
      sending = sending.filter((each) => each !== sent);
    };
    let shown = held.has(id);
    sending = [...sending, sent];
    if (shown) publish();
    try {
      const document = await source.execute(id, sent.actions);
      settle();
      if (id === driveId) await takeTree(document);
      else if (takeRecords([document])) shown = false;
      return { document, rejected: rejectedActions(document, actions) };
    } finally {
      settle();
      if (shown) publish();
      void load();
    }
  }

  return {
    refresh,
    syncTree,
    change,
    write,
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type LiveDrive = ReturnType<typeof createLiveDrive>;
