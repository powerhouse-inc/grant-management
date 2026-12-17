import type { Action } from "document-model";
import { afterEach, describe, expect, it } from "vitest";
import {
  CALLS_DRIVE_NAME,
  CALLS_DRIVE_SLUG,
  createCallsDrive,
  createInCallsDrive,
  driveUrlOf,
  findCallsDrive,
  grantsQuery,
  problemOf,
  setServerPorts,
  uploadToServer,
  writeOnServer,
  type ServerClient,
  type ServerPorts,
} from "../server.js";

const URL = "https://switchboard.example/graphql";

type Doc = Awaited<ReturnType<ServerClient["execute"]>>;

const notFound = () =>
  Object.assign(new Error("Not found"), { statusCode: 404 });

const action = (id: string, type = "CORRECT_DETAILS"): Action => ({
  id,
  type,
  input: {},
  scope: "global",
  timestampUtcMs: "2026-12-17T09:00:00.000Z",
});

/** A document as the server returns it, with the operations it appended. */
const answered = (
  operations: { error?: string; action?: { id?: string } }[] = [],
  id = "doc-1",
): Doc =>
  ({
    header: { id, name: "", slug: "" },
    operations: { global: operations },
  }) as unknown as Doc;

/** Stand-in ports. Nothing here leaves the process. */
function standIn(options: {
  signedIn?: boolean;
  drive?: string | null | Error;
  client?: Partial<ServerClient>;
  upload?: ServerPorts["upload"];
  graphqlUrl?: ServerPorts["graphqlUrl"];
}) {
  const calls: string[] = [];
  const state = {
    drive: options.drive === undefined ? "drive-1" : options.drive,
  };
  const created: { document: Doc; parentId: string | undefined }[] = [];
  const client: ServerClient = {
    request: () => Promise.reject(new Error("no request stand-in")),
    execute: () => Promise.resolve(answered()),
    newDocument: (documentType, given) => {
      calls.push(
        `newDocument:${documentType}:${given?.parentIdentifier ?? ""}`,
      );
      return Promise.resolve(answered([], "new-1"));
    },
    create: (document, parentId) => {
      calls.push(`create:${parentId ?? ""}`);
      created.push({ document, parentId });
      return Promise.resolve(document);
    },
    ...options.client,
  };
  const ports: ServerPorts = {
    graphqlUrl: options.graphqlUrl ?? (() => Promise.resolve(URL)),
    client: () => client,
    driveId: (graphqlUrl, slug) => {
      calls.push(`driveId:${driveUrlOf(graphqlUrl, slug)}`);
      if (state.drive instanceof Error) return Promise.reject(state.drive);
      if (state.drive === null) return Promise.reject(notFound());
      return Promise.resolve(state.drive);
    },
    signedIn: () => options.signedIn ?? true,
    upload:
      options.upload ??
      ((file, documentId) => {
        calls.push(`upload:${file.name}:${file.type}:${documentId}`);
        return Promise.resolve("attachment://v1:abc");
      }),
  };
  restore = setServerPorts(ports);
  return { calls, created, state };
}

let restore: (() => void) | undefined;
afterEach(() => {
  restore?.();
  restore = undefined;
});

describe("driveUrlOf", () => {
  it("finds the drive's page beside the GraphQL endpoint", () => {
    expect(driveUrlOf(URL, "grant-calls")).toBe(
      "https://switchboard.example/d/grant-calls",
    );
    expect(driveUrlOf(`${URL}/`, "grant-calls")).toBe(
      "https://switchboard.example/d/grant-calls",
    );
  });
});

describe("problemOf", () => {
  const http = (status: number) =>
    Object.assign(new Error(`HTTP ${status}`), { response: { status } });
  const graphql = (code: string, message = "No.") =>
    Object.assign(new Error("GraphQL Error"), {
      response: { status: 200, errors: [{ message, extensions: { code } }] },
    });
  const named = (name: string, message = "x") =>
    Object.assign(new Error(message), { name });

  it("asks a stranger to sign in", () => {
    expect(problemOf(http(401), true).kind).toBe("NOT_SIGNED_IN");
    expect(problemOf(http(403), false).kind).toBe("NOT_SIGNED_IN");
    expect(problemOf(graphql("UNAUTHENTICATED"), true).kind).toBe(
      "NOT_SIGNED_IN",
    );
    expect(problemOf(new Error("Forbidden"), false).kind).toBe("NOT_SIGNED_IN");
  });

  it("tells a signed-in person they are not allowed", () => {
    expect(problemOf(http(403), true).kind).toBe("FORBIDDEN");
    expect(problemOf(graphql("FORBIDDEN"), true).kind).toBe("FORBIDDEN");
    expect(problemOf(named("AuthorizationDeniedError"), true).kind).toBe(
      "FORBIDDEN",
    );
    expect(problemOf(new Error("Unauthorized"), true).kind).toBe("FORBIDDEN");
  });

  it("gives a refused change with the reducer's reason", () => {
    expect(
      problemOf(
        graphql("OPERATION_REJECTED", "Only a decider may do this."),
        true,
      ),
    ).toEqual({ kind: "REJECTED", message: "Only a decider may do this." });
    expect(problemOf(graphql("OPERATION_REJECTED", ""), true)).toEqual({
      kind: "REJECTED",
      message: "The change was refused.",
    });
  });

  it("says the server can't be reached", () => {
    expect(problemOf(new TypeError("Failed to fetch"), true).kind).toBe(
      "OFFLINE",
    );
    expect(problemOf(named("TimeoutError"), true).kind).toBe("OFFLINE");
    expect(problemOf(named("AbortError"), true).kind).toBe("OFFLINE");
    expect(problemOf(http(503), true).kind).toBe("OFFLINE");
    expect(problemOf(new Error("connect ECONNREFUSED"), true).kind).toBe(
      "OFFLINE",
    );
  });

  it("says when it can't tell which server holds the calls", () => {
    expect(problemOf(named("SwitchboardLookupError"), true)).toEqual({
      kind: "OTHER",
      message:
        "This app can't tell which server holds the calls. Open the drive from its server, then try again.",
    });
  });

  it("passes on any other error in its own words", () => {
    expect(
      problemOf(graphql("BAD_USER_INPUT", "Unknown field."), true),
    ).toEqual({ kind: "OTHER", message: "Unknown field." });
    expect(problemOf(new Error("Broken."), true)).toEqual({
      kind: "OTHER",
      message: "Broken.",
    });
    expect(problemOf("plain text", true)).toEqual({
      kind: "OTHER",
      message: "plain text",
    });
    expect(problemOf(new Error(""), true)).toEqual({
      kind: "OTHER",
      message: "Something went wrong on the server.",
    });
  });
});

describe("findCallsDrive", () => {
  it("finds the drive by its slug", async () => {
    const { calls } = standIn({});
    expect(await findCallsDrive()).toEqual({
      ok: true,
      value: { id: "drive-1" },
    });
    expect(calls).toEqual([
      `driveId:https://switchboard.example/d/${CALLS_DRIVE_SLUG}`,
    ]);
  });

  it("remembers a found drive and asks again for a missing one", async () => {
    const { calls, state } = standIn({ drive: null });
    expect((await findCallsDrive()).ok).toBe(false);
    expect((await findCallsDrive()).ok).toBe(false);
    expect(calls).toHaveLength(2);
    state.drive = "drive-1";
    expect((await findCallsDrive()).ok).toBe(true);
    expect((await findCallsDrive()).ok).toBe(true);
    expect(calls).toHaveLength(3);
  });

  it("says there is no calls drive, and asks a stranger to sign in", async () => {
    standIn({ drive: null });
    expect(await findCallsDrive()).toEqual({
      ok: false,
      problem: {
        kind: "NO_CALLS_DRIVE",
        message: "The server has no Grant calls drive yet.",
      },
    });
    restore?.();
    standIn({ drive: null, signedIn: false });
    expect(await findCallsDrive()).toMatchObject({
      problem: {
        kind: "NO_CALLS_DRIVE",
        message:
          "The server shows no Grant calls drive. Sign in: it may be there for people who are signed in.",
      },
    });
  });

  it("says the server can't be reached, not that the drive is missing", async () => {
    standIn({ drive: new TypeError("Failed to fetch") });
    expect(await findCallsDrive()).toMatchObject({
      ok: false,
      problem: { kind: "OFFLINE" },
    });
  });

  it("says when the server's address can't be found", async () => {
    standIn({
      graphqlUrl: () =>
        Promise.reject(
          Object.assign(new Error("no route"), {
            name: "SwitchboardLookupError",
          }),
        ),
    });
    expect(await findCallsDrive()).toMatchObject({
      ok: false,
      problem: { kind: "OTHER" },
    });
  });
});

describe("grantsQuery", () => {
  it("answers with the server's data", async () => {
    const asked: unknown[] = [];
    standIn({
      client: {
        request: <T>(query: string, variables?: object) => {
          asked.push([query, variables]);
          return Promise.resolve({ grantsNow: { now: "x", items: [] } } as T);
        },
      },
    });
    expect(await grantsQuery("query Q", { driveId: "company-drive" })).toEqual({
      ok: true,
      value: { grantsNow: { now: "x", items: [] } },
    });
    expect(asked).toEqual([["query Q", { driveId: "company-drive" }]]);
  });

  it("says there is no calls drive instead of giving an empty list", async () => {
    let requested = false;
    standIn({
      drive: null,
      client: {
        request: <T>() => {
          requested = true;
          return Promise.resolve({} as T);
        },
      },
    });
    expect(await grantsQuery("query Q")).toMatchObject({
      ok: false,
      problem: { kind: "NO_CALLS_DRIVE" },
    });
    expect(requested).toBe(false);
  });

  it("says a stranger must sign in when the server refuses", async () => {
    standIn({
      signedIn: false,
      client: {
        request: () =>
          Promise.reject(
            Object.assign(new Error("HTTP 401"), {
              response: { status: 401 },
            }),
          ),
      },
    });
    expect(await grantsQuery("query Q")).toMatchObject({
      ok: false,
      problem: { kind: "NOT_SIGNED_IN" },
    });
  });
});

describe("writeOnServer", () => {
  it("never sends a change that nobody signed", async () => {
    let sent = false;
    standIn({
      signedIn: false,
      client: {
        execute: () => {
          sent = true;
          return Promise.resolve(answered());
        },
      },
    });
    expect(await writeOnServer("call-1", [action("a-1")])).toEqual({
      ok: false,
      problem: { kind: "NOT_SIGNED_IN", message: "Sign in to do this." },
    });
    expect(sent).toBe(false);
  });

  it("sends the actions to the document's main branch", async () => {
    const sent: unknown[] = [];
    standIn({
      client: {
        execute: (documentId, branch, actions) => {
          sent.push([documentId, branch, actions.map((each) => each.id)]);
          return Promise.resolve(answered([{ action: { id: "a-1" } }]));
        },
      },
    });
    expect(await writeOnServer("call-1", [action("a-1")])).toEqual({
      ok: true,
      value: undefined,
    });
    expect(sent).toEqual([["call-1", "main", ["a-1"]]]);
  });

  it("gives the reducer's reason when an action is refused", async () => {
    standIn({
      client: {
        execute: () =>
          Promise.resolve(
            answered([
              { action: { id: "older" }, error: "An older refusal." },
              { action: { id: "a-1" }, error: "Only a decider may do this." },
              { action: { id: "a-2" } },
            ]),
          ),
      },
    });
    expect(
      await writeOnServer("call-1", [action("a-1"), action("a-2")]),
    ).toEqual({
      ok: false,
      problem: { kind: "REJECTED", message: "Only a decider may do this." },
    });
  });

  it("counts a refusal it can't tie to an action", async () => {
    standIn({
      client: {
        execute: () => Promise.resolve(answered([{ error: "Refused." }])),
      },
    });
    expect(await writeOnServer("call-1", [action("a-1")])).toMatchObject({
      ok: false,
      problem: { kind: "REJECTED", message: "Refused." },
    });
  });

  it("says when the server didn't let the write through", async () => {
    standIn({
      client: {
        execute: () =>
          Promise.reject(
            Object.assign(new Error("HTTP 403"), {
              response: { status: 403 },
            }),
          ),
      },
    });
    expect(await writeOnServer("call-1", [action("a-1")])).toMatchObject({
      ok: false,
      problem: { kind: "FORBIDDEN" },
    });
  });

  it("has nothing to send for no actions", async () => {
    standIn({ signedIn: false });
    expect(await writeOnServer("call-1", [])).toEqual({
      ok: true,
      value: undefined,
    });
  });
});

describe("createCallsDrive", () => {
  it("creates the drive with its name and slug", async () => {
    const { calls, created } = standIn({ drive: null });
    expect(await createCallsDrive()).toEqual({
      ok: true,
      value: { id: "new-1" },
    });
    expect(calls).toContain("newDocument:powerhouse/document-drive:");
    expect(created[0]?.document.header).toMatchObject({
      name: CALLS_DRIVE_NAME,
      slug: CALLS_DRIVE_SLUG,
    });
    expect(created[0]?.parentId).toBeUndefined();
    // The new drive is remembered, so the next query doesn't look it up again.
    const before = calls.length;
    expect(await findCallsDrive()).toEqual({
      ok: true,
      value: { id: "new-1" },
    });
    expect(calls).toHaveLength(before);
  });

  it("gives the drive that is already there", async () => {
    const { calls } = standIn({});
    expect(await createCallsDrive()).toEqual({
      ok: true,
      value: { id: "drive-1" },
    });
    expect(calls.some((line) => line.startsWith("newDocument"))).toBe(false);
  });

  it("asks a stranger to sign in", async () => {
    const { calls } = standIn({ drive: null, signedIn: false });
    expect(await createCallsDrive()).toMatchObject({
      ok: false,
      problem: { kind: "NOT_SIGNED_IN" },
    });
    expect(calls).toEqual([]);
  });

  it("doesn't create a drive when the server can't be reached", async () => {
    const { calls } = standIn({ drive: new TypeError("Failed to fetch") });
    expect(await createCallsDrive()).toMatchObject({
      ok: false,
      problem: { kind: "OFFLINE" },
    });
    expect(calls.some((line) => line.startsWith("newDocument"))).toBe(false);
  });
});

describe("createInCallsDrive", () => {
  it("creates the document in the calls drive, with its name", async () => {
    const { calls, created } = standIn({});
    expect(
      await createInCallsDrive({
        documentType: "grant-management/call",
        name: "Green Pilots 2027",
      }),
    ).toEqual({ ok: true, value: { id: "new-1" } });
    expect(calls).toContain("newDocument:grant-management/call:drive-1");
    expect(calls).toContain("create:drive-1");
    expect(created[0]?.document.header.name).toBe("Green Pilots 2027");
  });

  it("creates nothing without the drive or without a signature", async () => {
    const missing = standIn({ drive: null });
    expect(
      await createInCallsDrive({ documentType: "t", name: "n" }),
    ).toMatchObject({ ok: false, problem: { kind: "NO_CALLS_DRIVE" } });
    expect(missing.created).toEqual([]);
    restore?.();
    const stranger = standIn({ signedIn: false });
    expect(
      await createInCallsDrive({ documentType: "t", name: "n" }),
    ).toMatchObject({ ok: false, problem: { kind: "NOT_SIGNED_IN" } });
    expect(stranger.calls).toEqual([]);
  });
});

describe("uploadToServer", () => {
  it("sends the file and gives its reference", async () => {
    const { calls } = standIn({});
    const file = new File(["x"], "guide.pdf", { type: "application/pdf" });
    expect(await uploadToServer(file, "call-1")).toEqual({
      ok: true,
      value: { ref: "attachment://v1:abc", mimeType: "application/pdf" },
    });
    expect(calls).toEqual(["upload:guide.pdf:application/pdf:call-1"]);
  });

  it("gives a file without a type the type the server accepts", async () => {
    const { calls } = standIn({});
    const file = new File(["x"], "guide.unknown");
    expect(await uploadToServer(file, "call-1")).toMatchObject({
      value: { mimeType: "application/octet-stream" },
    });
    expect(calls).toEqual([
      "upload:guide.unknown:application/octet-stream:call-1",
    ]);
  });

  it("sends nothing unsigned, and says why a file wasn't stored", async () => {
    const stranger = standIn({ signedIn: false });
    const file = new File(["x"], "guide.pdf", { type: "application/pdf" });
    expect(await uploadToServer(file, "call-1")).toMatchObject({
      ok: false,
      problem: { kind: "NOT_SIGNED_IN" },
    });
    expect(stranger.calls).toEqual([]);
    restore?.();
    standIn({
      upload: () => Promise.reject(new Error("The file is too large.")),
    });
    expect(await uploadToServer(file, "call-1")).toEqual({
      ok: false,
      problem: { kind: "OTHER", message: "The file is too large." },
    });
  });
});
