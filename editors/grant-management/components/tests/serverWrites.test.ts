import type { GraphQLReactorClient } from "@powerhousedao/reactor-browser";
import type { Action, PHDocument } from "document-model";
import { describe, expect, it, vi } from "vitest";
import {
  addFolderOnServer,
  addFoldersOnServer,
  createOnServer,
  deleteOnServer,
  renameOnServer,
  serverDriveSource,
  setIconOnServer,
} from "../serverWrites.js";

const BASE = "https://switchboard.example";
const DRIVE = "drive-1";

function callOf(raw: { execute: { mock: { calls: unknown[][] } } }, index = 0) {
  return raw.execute.mock.calls[index] as [string, string, Action[]];
}

const documentOf = (id: string, name = "") =>
  ({
    header: { id, name },
    state: { global: {} },
    operations: { global: [] },
  }) as unknown as PHDocument;

function fakeClient(overrides: Record<string, unknown> = {}) {
  const calls: { method: string; args: unknown[] }[] = [];
  const created = documentOf("new-1");
  const client = {
    newDocument: vi.fn(async (type: string, options?: unknown) => {
      calls.push({ method: "newDocument", args: [type, options] });
      return created;
    }),
    create: vi.fn(async (document: PHDocument, parentId?: string) => {
      calls.push({ method: "create", args: [document, parentId] });
      return document;
    }),
    execute: vi.fn(
      async (
        id: string,
        branch: string,
        actions: Action[],
      ): Promise<PHDocument> => {
        calls.push({ method: "execute", args: [id, branch, actions] });
        return documentOf(id);
      },
    ),
    deleteDocument: vi.fn(async (id: string) => {
      calls.push({ method: "deleteDocument", args: [id] });
    }),
    get: vi.fn(async (id: string) => {
      calls.push({ method: "get", args: [id] });
      return documentOf(id);
    }),
    getMany: vi.fn(async (ids: string[]) => {
      calls.push({ method: "getMany", args: [ids] });
      return ids.map((id) => documentOf(id));
    }),
    ...overrides,
  };
  return {
    client: client as unknown as GraphQLReactorClient,
    calls,
    raw: client,
  };
}

describe("server writes", () => {
  it("creates a record directly in the drive on the server", async () => {
    const { client, calls, raw } = fakeClient();
    const id = await createOnServer(
      BASE,
      DRIVE,
      "Acme",
      "grant-management/company",
      undefined,
      client,
    );
    expect(id).toBe("new-1");
    expect(raw.newDocument).toHaveBeenCalledWith("grant-management/company", {
      parentIdentifier: DRIVE,
    });
    expect(raw.create.mock.calls[0]?.[0]?.header.name).toBe("Acme");
    expect(raw.create.mock.calls[0]?.[1]).toBe(DRIVE);
    expect(raw.execute).not.toHaveBeenCalled();
    expect(calls.map((c) => c.method)).toEqual(["newDocument", "create"]);
  });

  it("moves a new record into its company folder", async () => {
    const { client, raw } = fakeClient();
    const id = await createOnServer(
      BASE,
      DRIVE,
      "Acme",
      "grant-management/company",
      "folder-1",
      client,
    );
    expect(id).toBe("new-1");
    const [driveId, branch, actions] = callOf(raw);
    expect(driveId).toBe(DRIVE);
    expect(branch).toBe("main");
    expect(actions[0]).toMatchObject({
      type: "MOVE_NODE",
      scope: "global",
      input: { srcFolder: "new-1", targetParentFolder: "folder-1" },
    });
  });

  it("adds one folder and returns its id", async () => {
    const { client, raw } = createOnServerClient();
    const id = await addFolderOnServer(BASE, DRIVE, "Acme", client);
    expect(id).toBeTruthy();
    const [driveId, branch, actions] = callOf(raw);
    expect(driveId).toBe(DRIVE);
    expect(branch).toBe("main");
    expect(actions[0]).toMatchObject({
      type: "ADD_FOLDER",
      input: { id, name: "Acme", parentFolder: null },
    });
  });

  it("adds several folders in one change", async () => {
    const { client, raw } = createOnServerClient();
    await addFoldersOnServer(BASE, DRIVE, ["A", "B"], client);
    const [, , actions] = callOf(raw);
    expect(actions.map((a) => a.input)).toEqual([
      expect.objectContaining({ name: "A", parentFolder: null }),
      expect.objectContaining({ name: "B", parentFolder: null }),
    ]);
  });

  it("sets the drive icon on the server", async () => {
    const { client, raw } = createOnServerClient();
    await setIconOnServer(BASE, DRIVE, "data:image/svg+xml,x", client);
    expect(callOf(raw)[2][0]).toMatchObject({
      type: "SET_DRIVE_ICON",
      input: { icon: "data:image/svg+xml,x" },
    });
  });

  it("renames the record and its drive entry", async () => {
    const { client, raw } = createOnServerClient();
    await renameOnServer(BASE, DRIVE, "doc-1", "New name", client);
    const first = callOf(raw, 0);
    const second = callOf(raw, 1);
    expect(first[0]).toBe("doc-1");
    expect(first[2][0]).toMatchObject({
      type: "SET_NAME",
      input: { name: "New name" },
    });
    expect(second[0]).toBe(DRIVE);
    expect(second[2][0]).toMatchObject({
      type: "UPDATE_NODE",
      input: { id: "doc-1", name: "New name" },
    });
  });

  it("deletes a record on the server", async () => {
    const { client, raw } = createOnServerClient();
    await deleteOnServer(BASE, "doc-1", client);
    expect(raw.deleteDocument).toHaveBeenCalledWith("doc-1");
  });
});

function createOnServerClient() {
  const created = documentOf("new-1");
  const calls: unknown[] = [];
  const raw = {
    execute: vi.fn(async () => documentOf("drive-1")),
    deleteDocument: vi.fn(async (id: string) => {
      calls.push(id);
    }),
    get: vi.fn(async (id: string) => documentOf(id)),
    getMany: vi.fn(async (ids: string[]) => ids.map((id) => documentOf(id))),
    newDocument: vi.fn(async () => created),
    create: vi.fn(async (document: PHDocument) => document),
  };
  return {
    client: raw as unknown as GraphQLReactorClient,
    raw,
    calls,
  };
}

describe("serverDriveSource", () => {
  it("reads the drive, the records and applies actions on main", async () => {
    const { client, raw } = createOnServerClient();
    const source = serverDriveSource(BASE, DRIVE, client);
    expect((await source.getDrive()).header.id).toBe(DRIVE);
    expect((await source.getMany(["a", "b"])).map((d) => d.header.id)).toEqual([
      "a",
      "b",
    ]);
    await source.execute("a", []);
    const signal: unknown = expect.any(AbortSignal);
    expect(raw.execute).toHaveBeenCalledWith("a", "main", [], signal);
  });

  it("reads the records it may when a batch fails, one by one as a last resort", async () => {
    const document = { revisionsList: [] };
    const raw = {
      getMany: vi.fn(() => Promise.reject(new Error(BASE))),
      get: vi.fn((id: string) => Promise.resolve(documentOf(id))),
      request: vi.fn(() => Promise.resolve({ d0: { document }, d1: null })),
    };
    const client = raw as unknown as GraphQLReactorClient;
    const source = serverDriveSource(BASE, DRIVE, client);
    const read = await source.getMany([DRIVE, BASE]);
    expect(read.map((d) => d.header.id)).toEqual([DRIVE]);
    expect(raw.get).toHaveBeenCalledTimes(1);
  });
});
