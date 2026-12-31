import type { Action, PHDocument } from "document-model";
import { describe, expect, it, vi } from "vitest";
import {
  createLiveDrive,
  rejectedActions,
  type DriveSource,
} from "./live-drive.js";
import { type LiveDrive, type Revisions } from "./live-drive.js";

const [A, B, C, GONE, DRIVE] = ["a", "b", "c", "gone", "drive"];
const [UPDATED, DELETED, CHILD_ADDED] = ["updated", "deleted", "child_added"];
const OFFLINE = new Error("You're offline.");

type Node = {
  id: string;
  name: string;
  kind: string;
  parentFolder?: string | null;
  documentType?: string;
};

const doc = (
  id: string,
  rev: number,
  extra: Partial<{ nodes: Node[]; ops: unknown[] }> = {},
) =>
  ({
    header: {
      id,
      name: id,
      documentType: extra.nodes
        ? "powerhouse/document-drive"
        : "grant-management/settings",
      revision: { global: rev },
    },
    state: { global: extra.nodes ? { nodes: extra.nodes } : { name: id } },
    operations: { global: extra.ops ?? [] },
  }) as unknown as PHDocument;

const file = (id: string, parentFolder: string | null = "f1"): Node => ({
  id,
  name: id,
  kind: "file",
  parentFolder,
  documentType: "grant-management/settings",
});
const FOLDER: Node = {
  id: "f1",
  name: "Companies",
  kind: "folder",
  parentFolder: null,
};

const told = (d: PHDocument) => ({
  id: d.header.id,
  revision: d.header.revision as Revisions,
});

/** A server that counts what it is asked. */
function server(nodes: Node[], records: Record<string, number>) {
  const state = { drive: doc(DRIVE, 1, { nodes }), records: { ...records } };
  const has = (id: string) => id in state.records;
  const source: DriveSource = {
    getDrive: vi.fn(() => Promise.resolve(state.drive)),
    getMany: vi.fn((ids: readonly string[]) =>
      Promise.resolve(ids.filter(has).map((id) => doc(id, state.records[id]))),
    ),
    revisions: vi.fn((ids: readonly string[]) =>
      Promise.resolve(
        new Map<string, Revisions>([
          [DRIVE, told(state.drive).revision],
          ...ids
            .filter(has)
            .map((id) => [id, { global: state.records[id] }] as const),
        ]),
      ),
    ),
    execute: vi.fn((id: string) => Promise.resolve(doc(id, 9))),
  };
  /** The server takes documents in, and announces their ids and revisions. */
  const tell = (live: LiveDrive, type: string, ...documents: PHDocument[]) => {
    for (const d of documents) {
      if (d.header.id === DRIVE) state.drive = d;
      else if (type === DELETED) delete state.records[d.header.id];
      else state.records[d.header.id] = d.header.revision.global;
    }
    return live.change({ type, documents: documents.map(told) });
  };
  /** Whole drives read, whole records read by request, and small questions. */
  const asked = () => ({
    drives: vi.mocked(source.getDrive).mock.calls.length,
    records: vi.mocked(source.getMany).mock.calls.map(([ids]) => ids),
    questions: vi.mocked(source.revisions).mock.calls.length,
  });
  return { state, source, tell, asked };
}

const shown = (live: LiveDrive) =>
  live.getSnapshot().documents?.map((d) => d.header.id);
const revisionOf = (live: LiveDrive, id: string) =>
  live.getSnapshot().byId.get(id)?.header.revision.global;
const nameOf = (live: LiveDrive, id: string) =>
  (live.getSnapshot().byId.get(id)?.state as { global?: { name?: string } })
    ?.global?.name;
/** An answer that comes when the test says so. */
const later = <T>() => Promise.withResolvers<T>();

describe("a drive's live copy", () => {
  it("reads the tree and every record, in the tree's order", async () => {
    const { source } = server([FOLDER, file("b"), file("a")], { a: 1, b: 1 });
    const live = createLiveDrive("drive", source);
    expect(live.getSnapshot().status).toBe("loading");
    await live.refresh();
    const s = live.getSnapshot();
    expect(s.status).toBe("ready");
    expect(s.nodes?.map((n) => n.id)).toEqual(["f1", "b", "a"]);
    expect(s.documents?.map((d) => d.header.id)).toEqual(["b", "a"]);
  });

  it("leaves out a record the server will not hand over", async () => {
    const { source } = server([file("a"), file("gone")], { a: 1 });
    const live = createLiveDrive("drive", source);
    await live.refresh();
    expect(live.getSnapshot().documents?.map((d) => d.header.id)).toEqual([
      "a",
    ]);
  });

  it("says why the first read failed", async () => {
    const { source } = server([], {});
    (source.getDrive as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
      new Error("Forbidden"),
    );
    const live = createLiveDrive("drive", source);
    await live.refresh();
    expect(live.getSnapshot()).toMatchObject({
      status: "failed",
      error: "We couldn't load this drive. You don't have access to it.",
    });
  });

  it("keeps what it showed when a later read fails", async () => {
    const { source } = server([file(A)], { a: 1 });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    vi.mocked(source.revisions).mockRejectedValueOnce(OFFLINE);
    await live.refresh();
    expect(live.getSnapshot().error).toBe(OFFLINE.message);
    expect(shown(live)).toEqual([A]);
    // The next time that works, nothing is wrong any more.
    await live.refresh();
    expect(live.getSnapshot().error).toBeUndefined();
  });

  it("runs a refresh asked for during one after it, once", async () => {
    const { source, asked } = server([file(A)], { a: 1 });
    const live = createLiveDrive(DRIVE, source);
    const first = live.refresh();
    void live.refresh();
    void live.refresh();
    await first;
    await vi.waitFor(() => expect(asked().questions).toBe(1));
    expect(asked()).toEqual({ drives: 1, records: [[A]], questions: 1 });
  });

  it("asks one small question to catch up when nothing changed", async () => {
    const { source, asked } = server([file(A), file(B)], { a: 1, b: 1 });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    expect(asked()).toEqual({ drives: 1, records: [[A, B]], questions: 0 });
    await live.refresh();
    expect(asked()).toEqual({ drives: 1, records: [[A, B]], questions: 1 });
    expect(source.revisions).toHaveBeenCalledWith([DRIVE, A, B]);
  });

  it("loads only what moved on while nobody listened", async () => {
    const { state, source, asked } = server([file(A), file(B)], {
      a: 1,
      b: 1,
      c: 1,
    });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    state.records.b = 4;
    await live.refresh();
    expect(asked().drives).toBe(1);
    expect(asked().records).toEqual([[A, B], [B]]);
    expect(revisionOf(live, B)).toBe(4);

    state.drive = doc(DRIVE, 2, { nodes: [file(A), file(C)] });
    await live.refresh();
    expect(asked().drives).toBe(2);
    expect(asked().records).toEqual([[A, B], [B], [C]]);
    expect(shown(live)).toEqual([A, C]);
  });

  it("loads a newer record the server announced, and no older or foreign one", async () => {
    const { source, tell, asked } = server([file(A)], { a: 2 });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    const listener = vi.fn();
    live.subscribe(listener);
    await tell(live, UPDATED, doc(A, 3));
    expect(revisionOf(live, A)).toBe(3);
    await tell(live, UPDATED, doc(A, 1), doc(C, 5));
    await live.change({ type: UPDATED, documents: [{ id: A }] });
    expect(revisionOf(live, A)).toBe(3);
    expect(shown(live)).toEqual([A]);
    expect(asked().records).toEqual([[A], [A]]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("loads many changes in a row together", async () => {
    const { source, tell, asked } = server([file(A), file(B)], { a: 1, b: 1 });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    await Promise.all([
      tell(live, UPDATED, doc(A, 2)),
      tell(live, UPDATED, doc(A, 3)),
      tell(live, UPDATED, doc(B, 2)),
      tell(live, UPDATED, doc(B, 3)),
    ]);
    expect(asked().records.length).toBeLessThanOrEqual(3);
    expect(revisionOf(live, A)).toBe(3);
    expect(revisionOf(live, B)).toBe(3);
  });

  it("reads only the new record when the tree gains one, and drops a removed one", async () => {
    const { source, tell, asked } = server([file(A), file(B)], {
      a: 1,
      b: 1,
      c: 1,
    });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    await tell(live, UPDATED, doc(DRIVE, 2, { nodes: [file(A), file(C)] }));
    expect(asked().records).toEqual([[A, B], [C]]);
    expect(shown(live)).toEqual([A, C]);
  });

  /* next */
  it("ignores a tree older than the one it holds", async () => {
    const { state, source, asked } = server([file(A)], { a: 1 });
    state.drive = doc(DRIVE, 5, { nodes: [file(A)] });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    const documents = [told(doc(DRIVE, 4, { nodes: [] }))];
    await live.change({ type: UPDATED, documents });
    expect(asked().drives).toBe(1);
    state.drive = doc(DRIVE, 4, { nodes: [] });
    await live.syncTree();
    expect(live.getSnapshot().nodes).toHaveLength(1);
  });

  it("drops a deleted record", async () => {
    const { source, tell } = server([file(A), file(B)], { a: 1, b: 1 });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    await tell(live, DELETED, doc(B, 2), doc(C, 1));
    expect(shown(live)).toEqual([A]);
    const listener = vi.fn();
    live.subscribe(listener);
    await tell(live, DELETED, doc(C, 1));
    expect(shown(live)).toEqual([A]);
    expect(listener).not.toHaveBeenCalled();
  });

  it("reads the tree again on a structural change that did not carry it", async () => {
    const { source, asked } = server([file(A)], { a: 1 });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    const change = { type: CHILD_ADDED, documents: [] };
    await live.change({ ...change, parentId: DRIVE });
    expect(asked().drives).toBe(2);
    await live.change({ ...change, parentId: C });
    expect(asked().drives).toBe(2);
  });

  it("says when the records of a new tree cannot be read, and finds them later", async () => {
    const { state, source, tell } = server([file(A)], { a: 1, c: 1 });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    vi.mocked(source.getMany).mockRejectedValueOnce(OFFLINE);
    await tell(live, UPDATED, doc(DRIVE, 2, { nodes: [file(A), file(C)] }));
    expect(live.getSnapshot().error).toBe(OFFLINE.message);
    expect(shown(live)).toEqual([A]);
    await live.refresh();
    expect(shown(live)).toEqual([A, C]);
    expect(state.records).toEqual({ a: 1, c: 1 });
  });

  it("drops a record that the server no longer shows this person", async () => {
    const { state, source } = server([file(A), file(B)], { a: 1, b: 1 });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    delete state.records.b;
    await live.refresh();
    expect(shown(live)).toEqual([A]);
    expect(live.getSnapshot().byId.has(B)).toBe(false);
    state.records.b = 1;
    await live.refresh();
    expect(shown(live)).toEqual([A, B]);
  });

  it("asks for a record the server kept back only once it tells of it", async () => {
    const { state, source, asked } = server([file(A), file(GONE)], { a: 1 });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    await live.syncTree();
    await live.refresh();
    expect(asked().records).toEqual([[A, GONE]]);
    state.records[GONE] = 1;
    await live.refresh();
    expect(asked().records).toEqual([[A, GONE], [GONE]]);
    expect(shown(live)).toEqual([A, GONE]);
  });

  it("shows a write at once, and then what the server made of it", async () => {
    const { source } = server([file(A)], { a: 1 });
    const live = createLiveDrive(DRIVE, source, (d) => ({
      ...d,
      state: { ...d.state, global: { name: B } },
    }));
    await live.refresh();
    const answer = later<PHDocument>();
    vi.mocked(source.execute).mockReturnValueOnce(answer.promise);
    const written = live.write(A, []);
    expect(nameOf(live, A)).toBe(B);
    // Only the server counts the revision.
    expect(revisionOf(live, A)).toBe(1);
    answer.resolve(doc(A, 2));
    await written;
    expect(nameOf(live, A)).toBe(A);
    expect(revisionOf(live, A)).toBe(2);
  });

  it("puts back what was there when a write fails", async () => {
    const { source } = server([file(A)], { a: 1 });
    const live = createLiveDrive(DRIVE, source, (d) => ({
      ...d,
      state: { ...d.state, global: { name: B } },
    }));
    await live.refresh();
    vi.mocked(source.execute).mockRejectedValueOnce(OFFLINE);
    const written = live.write(A, []);
    expect(nameOf(live, A)).toBe(B);
    await expect(written).rejects.toBe(OFFLINE);
    expect(nameOf(live, A)).toBe(A);
  });

  it("does not load its own write again when the server announces it", async () => {
    const { source, asked } = server([file(A)], { a: 1 });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    const answer = later<PHDocument>();
    vi.mocked(source.execute).mockReturnValueOnce(answer.promise);
    const written = live.write(A, []);
    const echo = { type: UPDATED, documents: [told(doc(A, 2))] };
    // It may come before the answer, and after it.
    await live.change(echo);
    answer.resolve(doc(A, 2));
    await written;
    await live.change(echo);
    expect(asked()).toEqual({ drives: 1, records: [[A]], questions: 0 });
  });

  it("waits for the first read, and looks again for what changed during it", async () => {
    const { source, asked } = server([file(A)], { a: 1 });
    const live = createLiveDrive(DRIVE, source);
    const change = { type: UPDATED, documents: [told(doc(A, 2))] };
    await live.change(change);
    expect(asked()).toEqual({ drives: 0, records: [], questions: 0 });
    const first = live.refresh();
    await live.change(change);
    await first;
    await vi.waitFor(() => expect(asked().questions).toBe(1));
  });

  it("keeps a newer record that arrived while an older copy was being fetched", async () => {
    const { source, tell } = server([file(A)], { a: 1 });
    const live = createLiveDrive(DRIVE, source);
    await live.refresh();
    const older = later<PHDocument[]>();
    vi.mocked(source.getMany).mockReturnValueOnce(older.promise);
    const taking = tell(live, UPDATED, doc(A, 2));
    vi.mocked(source.execute).mockResolvedValueOnce(doc(A, 5));
    await live.write(A, []);
    older.resolve([doc(A, 2)]);
    await taking;
    expect(revisionOf(live, A)).toBe(5);
  });

  it("takes a write's result in at once and reports what was rejected", async () => {
    const { source } = server([file("a")], { a: 1 });
    const live = createLiveDrive("drive", source);
    await live.refresh();
    const action = {
      id: "act-1",
      type: "SET_NAME",
      input: {},
      scope: "global",
    } as unknown as Action;
    (source.execute as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      doc("a", 2, {
        ops: [
          {
            index: 1,
            error: "Name required",
            action: { id: "act-1", type: "SET_NAME" },
          },
        ],
      }),
    );
    const { rejected } = await live.write("a", [action]);
    expect(rejected[0]).toMatchObject({
      name: "OperationRejectedError",
      message: "Name required",
      documentId: "a",
      actionId: "act-1",
      scope: "global",
      kind: "reducer-error",
    });
    expect(live.getSnapshot().byId.get("a")?.header.revision).toEqual({
      global: 2,
    });
  });

  it("takes a write to the drive in as the new tree", async () => {
    const { source } = server([file("a")], { a: 1 });
    const live = createLiveDrive("drive", source);
    await live.refresh();
    (source.execute as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      doc("drive", 2, { nodes: [FOLDER, file("a")] }),
    );
    await live.write("drive", []);
    expect(live.getSnapshot().nodes?.map((n) => n.id)).toEqual(["f1", "a"]);
  });

  it("re-reads only the tree and the records it newly lists", async () => {
    const { state, source } = server([file("a")], { a: 1, b: 1 });
    const live = createLiveDrive("drive", source);
    await live.refresh();
    (source.getMany as ReturnType<typeof vi.fn>).mockClear();
    state.drive = doc("drive", 2, { nodes: [file("a"), file("b")] });
    await live.syncTree();
    expect(source.getMany).toHaveBeenCalledWith(["b"]);
    expect(live.getSnapshot().documents?.map((d) => d.header.id)).toEqual([
      "a",
      "b",
    ]);
  });

  it("reads a drive whose state has no tree as empty", async () => {
    const { state, source } = server([], {});
    state.drive = {
      header: { id: "drive", revision: { global: 1 } },
      state: { global: {} },
    } as unknown as PHDocument;
    const live = createLiveDrive("drive", source);
    await live.refresh();
    expect(live.getSnapshot()).toMatchObject({
      status: "ready",
      nodes: [],
      documents: [],
    });
  });

  it("keeps a held record when a non-fresh tree omits no update", async () => {
    const { state, source } = server([file("a")], { a: 1 });
    const live = createLiveDrive("drive", source);
    await live.refresh();
    state.records.a = 0;
    state.drive = doc("drive", 2, { nodes: [file("a"), file("b")] });
    await live.syncTree();
    expect(live.getSnapshot().byId.get("a")?.header.revision).toEqual({
      global: 1,
    });
  });

  it("stops telling a listener that unsubscribed", async () => {
    const { source } = server([file("a")], { a: 1 });
    const live = createLiveDrive("drive", source);
    const listener = vi.fn();
    const stop = live.subscribe(listener);
    stop();
    await live.refresh();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("rejectedActions", () => {
  it("names only the asked actions that carry an error", () => {
    const d = doc("a", 3, {
      ops: [
        { index: 0, action: { id: "mine-ok", type: "A" } },
        { index: 1, error: "nope", action: { id: "mine-bad", type: "B" } },
        { index: 2, error: "other", action: { id: "not-mine", type: "C" } },
      ],
    });
    const asked = [
      { id: "mine-ok" },
      { id: "mine-bad" },
    ] as unknown as Action[];
    expect(rejectedActions(d, asked).map((e) => e.actionId)).toEqual([
      "mine-bad",
    ]);
  });

  it("skips a scope whose operations are missing", () => {
    const d = {
      header: { id: "a" },
      operations: {
        global: null,
        local: [
          { index: 0, error: "x", action: { id: "q", type: "Q" } },
          { index: 1, error: null, action: { id: "r", type: "R" } },
        ],
      },
    } as unknown as PHDocument;
    expect(
      rejectedActions(d, [{ id: "q" }] as unknown as Action[]).map(
        (e) => e.scope,
      ),
    ).toEqual(["local"]);
  });

  it("reads a document without operations as nothing rejected", () => {
    const d = { header: { id: "a" } } as unknown as PHDocument;
    expect(rejectedActions(d, [])).toEqual([]);
  });

  it("ignores a scope whose operations list is undefined", () => {
    const d = {
      header: { id: "a" },
      operations: { global: undefined },
    } as unknown as PHDocument;
    expect(rejectedActions(d, [])).toEqual([]);
  });
});
