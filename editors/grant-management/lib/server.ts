/**
 * The one place this app talks to its server.
 *
 * The calls drive (slug `grant-calls`) is kept on the server only, so a
 * screen can't read or change a call through Connect's own copy of a drive.
 * It asks the `grants` subgraph for what to show, and it writes to call and
 * source documents on the server, signed by the person who is signed in.
 *
 * Nothing here throws. Every function answers with a result that says what
 * went wrong in plain words, so a screen never shows an empty list when the
 * real answer is "you are not signed in" or "the server can't be reached".
 */
import {
  DEFAULT_REQUEST_TIMEOUT_MS,
  GraphQLReactorClient,
  ambientRenownSigner,
  ambientRenownTokenProvider,
  baseDocumentModels,
  fetchDriveInfo,
  getAttachmentClient,
  getPHStore,
  resolveSwitchboard,
} from "@powerhousedao/reactor-browser";
import type { Action, PHDocument } from "document-model";
import { documentModels } from "../../../document-models/document-models.js";
import { strings } from "../ui/strings.js";

export type ServerProblem = {
  kind:
    | "NOT_SIGNED_IN"
    | "FORBIDDEN"
    | "OFFLINE"
    | "REJECTED"
    | "NO_CALLS_DRIVE"
    | "OTHER";
  message: string;
};

export type ServerResult<T> =
  | { ok: true; value: T }
  | { ok: false; problem: ServerProblem };

/** The calls drive's address on the server, and its name. */
export const CALLS_DRIVE_SLUG = "grant-calls";
export const CALLS_DRIVE_NAME = "Grant calls";

const DRIVE_TYPE = "powerhouse/document-drive";

/** What a document on the server looks like to this module. */
type ServerDocument = {
  header: { id: string; name: string; slug?: string };
  state: unknown;
  operations?: Record<string, readonly ServerOperation[] | undefined>;
};

type ServerOperation = {
  error?: string | null;
  action?: { id?: string; type?: string } | null;
};

/** The calls of the server's client that this module makes. */
export type ServerClient = {
  request<T>(query: string, variables?: Record<string, unknown>): Promise<T>;
  execute(
    documentId: string,
    branch: string,
    actions: Action[],
  ): Promise<ServerDocument>;
  newDocument(
    documentType: string,
    options?: {
      parentIdentifier?: string;
      name?: string;
      initialState?: Record<string, unknown>;
    },
  ): Promise<ServerDocument>;
  create(document: ServerDocument, parentId?: string): Promise<ServerDocument>;
};

/**
 * Everything outside this module that it reaches for. Tests replace it
 * with stand-ins; the app uses `browserPorts`.
 */
export type ServerPorts = {
  /** The address of the server's GraphQL endpoint, such as `https://host/graphql`. */
  graphqlUrl(): Promise<string>;
  client(graphqlUrl: string): ServerClient;
  /** The id of the drive at `<base>/d/<slug>`. Throws with `statusCode` 404 when there is none. */
  driveId(graphqlUrl: string, slug: string): Promise<string>;
  /** True when a person is signed in and can sign an action. */
  signedIn(): boolean;
  /** Sends a file's bytes to the server and gives its reference. */
  upload(file: File, documentId: string): Promise<string>;
};

const ok = <T>(value: T): ServerResult<T> => ({ ok: true, value });
const fail = (
  kind: ServerProblem["kind"],
  message: string,
): ServerResult<never> => ({ ok: false, problem: { kind, message } });

/** The address of the drive's own page on the server that serves `graphqlUrl`. */
export function driveUrlOf(graphqlUrl: string, slug: string): string {
  return `${graphqlUrl.replace(/\/graphql\/?$/, "")}/d/${slug}`;
}

type Loose = Record<string, unknown>;
const asLoose = (value: unknown): Loose =>
  typeof value === "object" && value !== null ? (value as Loose) : {};

/** The HTTP status an error carries, wherever its library keeps it. */
function statusOf(error: unknown): number | undefined {
  const top = asLoose(error);
  const response = asLoose(top.response);
  for (const value of [top.statusCode, top.status, response.status]) {
    if (typeof value === "number") return value;
  }
  return undefined;
}

/** The GraphQL errors an error carries, with their codes. */
function graphqlErrorsOf(error: unknown): { message: string; code: string }[] {
  const errors = asLoose(asLoose(error).response).errors;
  if (!Array.isArray(errors)) return [];
  return errors.map((entry) => {
    const one = asLoose(entry);
    const code = asLoose(one.extensions).code;
    return {
      message: typeof one.message === "string" ? one.message : "",
      code: typeof code === "string" ? code : "",
    };
  });
}

/**
 * Says what went wrong, in the app's own words. `signedIn` tells a refusal
 * of a stranger ("sign in") from a refusal of a known person ("not allowed").
 */
export function problemOf(error: unknown, signedIn: boolean): ServerProblem {
  const text = strings.server;
  const status = statusOf(error);
  const errors = graphqlErrorsOf(error);
  const codes = errors.map((entry) => entry.code);
  const named = asLoose(error).name;
  const name = typeof named === "string" ? named : "";
  const message = error instanceof Error ? error.message : String(error);

  const refused =
    status === 401 ||
    status === 403 ||
    codes.includes("UNAUTHENTICATED") ||
    codes.includes("FORBIDDEN") ||
    name === "AuthorizationDeniedError" ||
    /\b(forbidden|unauthori[sz]ed|unauthenticated)\b/i.test(message);
  if (refused) {
    const stranger =
      !signedIn || status === 401 || codes.includes("UNAUTHENTICATED");
    return stranger
      ? { kind: "NOT_SIGNED_IN", message: text.notSignedIn }
      : { kind: "FORBIDDEN", message: text.forbidden };
  }

  const rejected = errors.find((entry) => entry.code === "OPERATION_REJECTED");
  if (rejected) {
    return { kind: "REJECTED", message: rejected.message || text.rejected };
  }

  const unreachable =
    name === "TimeoutError" ||
    name === "AbortError" ||
    name === "SwitchboardUnreachableError" ||
    (name === "TypeError" && status === undefined) ||
    (status !== undefined && status >= 502 && status <= 504) ||
    /failed to fetch|networkerror|load failed|econnrefused/i.test(message);
  if (unreachable) return { kind: "OFFLINE", message: text.offline };

  if (name === "SwitchboardLookupError") {
    return { kind: "OTHER", message: text.noServer };
  }

  const first = errors.find((entry) => entry.message)?.message;
  return { kind: "OTHER", message: first ?? (message || text.other) };
}

const clients = new Map<string, GraphQLReactorClient>();

/** One client per server, signed with the person's Renown identity. */
function browserClient(graphqlUrl: string): GraphQLReactorClient {
  let client = clients.get(graphqlUrl);
  if (!client) {
    client = new GraphQLReactorClient({
      url: graphqlUrl,
      tokenProvider: ambientRenownTokenProvider,
      signer: ambientRenownSigner,
      // Signing two or more actions at once needs the document's own reducer.
      documentModels: [...baseDocumentModels, ...documentModels],
      // The screens ask again when they need to. No socket is kept open.
      realtime: false,
      requestTimeoutMs: DEFAULT_REQUEST_TIMEOUT_MS,
    });
    clients.set(graphqlUrl, client);
  }
  return client;
}

/** The ports of the running app: Connect's own directory, sign-in and attachments. */
export const browserPorts: ServerPorts = {
  graphqlUrl: async () => {
    const store = getPHStore();
    try {
      // The server that holds the open company drive also holds the calls drive.
      const found = await resolveSwitchboard(store?.switchboards, {
        documentId: store?.selectedDriveId,
      });
      return found.graphqlUrl;
    } catch (error) {
      // A host from before the directory sets one address for the whole app.
      const configured = store?.switchboardUrl;
      if (configured) {
        return /\/graphql\/?$/.test(configured)
          ? configured.replace(/\/$/, "")
          : `${configured.replace(/\/$/, "")}/graphql`;
      }
      throw error;
    }
  },
  client: (graphqlUrl) => {
    const client = browserClient(graphqlUrl);
    return {
      request: (query, variables) => client.request(query, variables),
      execute: (documentId, branch, actions) =>
        client.execute<PHDocument>(documentId, branch, actions),
      newDocument: (documentType, options) =>
        client.newDocument<PHDocument>(documentType, options),
      create: (document, parentId) =>
        client.create<PHDocument>(document as PHDocument, parentId),
    };
  },
  driveId: async (graphqlUrl, slug) =>
    (
      await fetchDriveInfo(
        driveUrlOf(graphqlUrl, slug),
        ambientRenownTokenProvider,
      )
    ).id,
  signedIn: () => ambientRenownSigner() !== undefined,
  upload: async (file, documentId) => {
    const attachments = getAttachmentClient();
    if (!attachments) throw new Error(strings.server.noFileStore);
    const uploaded = await attachments.upload({
      file,
      fileName: file.name,
      mimeType: file.type,
      documentId,
    });
    return uploaded.ref;
  },
};

let ports: ServerPorts = browserPorts;
let callsDrive: { graphqlUrl: string; id: string } | undefined;

/** Swaps the ports, for tests. Returns a function that puts the old ones back. */
export function setServerPorts(next: ServerPorts): () => void {
  const before = ports;
  ports = next;
  callsDrive = undefined;
  return () => {
    ports = before;
    callsDrive = undefined;
  };
}

/** Runs `work`, and turns whatever it throws into a problem. */
async function attempt<T>(work: () => Promise<T>): Promise<ServerResult<T>> {
  try {
    return ok(await work());
  } catch (error) {
    return { ok: false, problem: problemOf(error, ports.signedIn()) };
  }
}

/**
 * The id of the calls drive on the server. A found drive is remembered,
 * a missing one is asked for again, so creating it shows at once.
 */
export async function findCallsDrive(): Promise<ServerResult<{ id: string }>> {
  const url = await attempt(() => ports.graphqlUrl());
  if (!url.ok) return url;
  if (callsDrive?.graphqlUrl === url.value) return ok({ id: callsDrive.id });
  try {
    const id = await ports.driveId(url.value, CALLS_DRIVE_SLUG);
    callsDrive = { graphqlUrl: url.value, id };
    return ok({ id });
  } catch (error) {
    // The server gives the same 404 for "no such drive" and "you may not see it".
    if (statusOf(error) === 404) {
      return fail(
        "NO_CALLS_DRIVE",
        ports.signedIn()
          ? strings.server.noCallsDrive
          : strings.server.noCallsDriveSignedOut,
      );
    }
    return { ok: false, problem: problemOf(error, ports.signedIn()) };
  }
}

/**
 * Creates the calls drive on the server, with its slug. Only a signed-in
 * person may: the server would otherwise sign the creation as itself.
 */
export async function createCallsDrive(): Promise<
  ServerResult<{ id: string }>
> {
  if (!ports.signedIn()) return fail("NOT_SIGNED_IN", strings.server.signIn);
  const existing = await findCallsDrive();
  if (existing.ok) return existing;
  if (existing.problem.kind !== "NO_CALLS_DRIVE") return existing;
  return attempt(async () => {
    const graphqlUrl = await ports.graphqlUrl();
    const client = ports.client(graphqlUrl);
    const drive = await client.newDocument(DRIVE_TYPE, {
      name: CALLS_DRIVE_NAME,
      initialState: {
        global: { name: CALLS_DRIVE_NAME, icon: null, nodes: [] },
      },
    });
    drive.header.name = CALLS_DRIVE_NAME;
    drive.header.slug = CALLS_DRIVE_SLUG;
    const created = await client.create(drive);
    callsDrive = { graphqlUrl, id: created.header.id };
    return { id: created.header.id };
  });
}

/** Runs a query of the `grants` subgraph (or any Switchboard query) as the signed-in person. */
export async function grantsQuery<T>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<ServerResult<T>> {
  // Without the calls drive the subgraph answers with empty lists, which would read as "no calls".
  const drive = await findCallsDrive();
  if (!drive.ok) return drive;
  return attempt(async () => {
    const client = ports.client(await ports.graphqlUrl());
    return client.request<T>(query, variables);
  });
}

/** The reasons the reducers gave for refusing any of `actions`. */
function refusalsOf(
  document: ServerDocument,
  actions: readonly Action[],
): string[] {
  const sent = new Set(actions.map((action) => action.id));
  const reasons: string[] = [];
  for (const operations of Object.values(document.operations ?? {})) {
    for (const operation of operations ?? []) {
      if (!operation.error) continue;
      const id = operation.action?.id;
      // An operation without an action id can't be told apart, so it counts.
      if (id !== undefined && !sent.has(id)) continue;
      reasons.push(operation.error);
    }
  }
  return [...new Set(reasons)];
}

/** Applies actions to a document on the server, signed by the person. */
export async function writeOnServer(
  documentId: string,
  actions: readonly Action[],
): Promise<ServerResult<void>> {
  if (actions.length === 0) return ok(undefined);
  // The server signs an action that arrives unsigned, and a reducer would then
  // take a person's change for a job's. So an unsigned change never leaves.
  if (!ports.signedIn()) return fail("NOT_SIGNED_IN", strings.server.signIn);
  const written = await attempt(async () => {
    const client = ports.client(await ports.graphqlUrl());
    return client.execute(documentId, "main", [...actions]);
  });
  if (!written.ok) return written;
  const reasons = refusalsOf(written.value, actions);
  if (reasons.length > 0) return fail("REJECTED", reasons.join(" "));
  return ok(undefined);
}

/** Creates a document in the calls drive on the server and returns its id. */
export async function createInCallsDrive(input: {
  documentType: string;
  name: string;
}): Promise<ServerResult<{ id: string }>> {
  if (!ports.signedIn()) return fail("NOT_SIGNED_IN", strings.server.signIn);
  const drive = await findCallsDrive();
  if (!drive.ok) return drive;
  return attempt(async () => {
    const client = ports.client(await ports.graphqlUrl());
    const document = await client.newDocument(input.documentType, {
      parentIdentifier: drive.value.id,
      name: input.name,
    });
    document.header.name = input.name;
    const created = await client.create(document, drive.value.id);
    return { id: created.header.id };
  });
}

/** Uploads a file to the server so a call document can point at it; returns the attachment ref. */
export async function uploadToServer(
  file: File,
  forDocumentId: string,
): Promise<ServerResult<{ ref: string; mimeType: string }>> {
  if (!ports.signedIn()) return fail("NOT_SIGNED_IN", strings.server.signIn);
  // The server refuses a file without a type, which is what an unknown extension gives.
  const typed = file.type
    ? file
    : new File([file], file.name, { type: "application/octet-stream" });
  return attempt(async () => ({
    ref: await ports.upload(typed, forDocumentId),
    mimeType: typed.type,
  }));
}
