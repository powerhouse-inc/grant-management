/**
 * The one place this app talks to its server.
 *
 * Everything lives in the Grant Management drive on the server: calls,
 * sources, settings, companies, evidence and applications. The screens ask
 * the `grants` subgraph for what to show, and write to call and source
 * documents on the server, signed by the person who is signed in.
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
  getAttachmentClient,
  getPHStore,
  resolveSwitchboard,
  subgraphUrlFromGraphqlUrl,
} from "@powerhousedao/reactor-browser";
import type { Action, PHDocument } from "document-model";
import { documentModels } from "../../../document-models/document-models.js";
import {
  POWERBD_CONTACT_TYPE,
  POWERBD_OPPORTUNITY_TYPE,
  POWERBD_RELATIONSHIP,
  convertPowerBdOpportunity,
  type ConvertedPowerBdLead,
} from "./powerbd/convert.js";
import { strings } from "../ui/strings.js";
import { plainError as inPlainWords } from "../kit/plain-words/plain-error.js";
import { inOrder } from "../kit/live-drive/in-order.js";
import { fill } from "./application/text.js";
import { formatRefusals, refusalSentence } from "./errors.js";
import { switchboardsNow } from "./switchboards.js";

export type ServerProblem = {
  kind: "NOT_SIGNED_IN" | "FORBIDDEN" | "OFFLINE" | "REJECTED" | "OTHER";
  /** What a person reads. */
  message: string;
  /** What the server said, for code that decides by it. Never shown. */
  said?: string;
};

export type ServerResult<T> =
  | { ok: true; value: T }
  | { ok: false; problem: ServerProblem };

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
  /** True when a person is signed in and can sign an action. */
  signedIn(): boolean;
  /** Sends a file's bytes to the server and gives its reference. */
  upload(
    file: File,
    documentId: string,
    onProgress?: (percent: number) => void,
  ): Promise<string>;
  /** The address of the knowledge vault's graph route on the server that holds the drive. */
  vaultGraphqlUrl(driveId: string, route: string): Promise<string>;
};

/**
 * Where a vault's knowledge-graph subgraph is served. The current route is
 * kebab-case; servers running a vault before the `Subgraph` conversion serve
 * the camel-case one. A 404 on one tries the other, and the route that
 * answered is remembered.
 */
const VAULT_ROUTES = ["knowledge-graph", "knowledgeGraph"] as const;
/** What a person couldn't do when the vault doesn't answer. */
const READ_VAULT = "load this from the knowledge vault";

const ok = <T>(value: T): ServerResult<T> => ({ ok: true, value });
const fail = (
  kind: ServerProblem["kind"],
  message: string,
): ServerResult<never> => ({ ok: false, problem: { kind, message } });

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
 * `what` is what we couldn't do, such as "load this".
 */
export function problemOf(
  error: unknown,
  signedIn: boolean,
  what = "complete your request",
): ServerProblem {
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
    return {
      kind: "REJECTED",
      message: rejected.message
        ? formatRefusals([rejected.message], { signedIn })
        : text.rejected,
    };
  }

  const busy = status !== undefined && status >= 502 && status <= 504;
  const unreachable =
    busy ||
    name === "TimeoutError" ||
    name === "AbortError" ||
    name === "SwitchboardUnreachableError" ||
    (name === "TypeError" && status === undefined) ||
    /failed to fetch|networkerror|load failed|econnrefused/i.test(message);
  if (unreachable) {
    return {
      kind: "OFFLINE",
      message: fill(busy ? text.busy : text.offline, { what }),
    };
  }

  if (name === "SwitchboardLookupError") {
    return { kind: "OTHER", message: text.noServer };
  }

  const first = errors.find((entry) => entry.message)?.message;
  const said = first ?? message;
  // A reducer's refusal that came without its code is still said in plain words.
  const refusal = said ? refusalSentence(said, { signedIn }) : undefined;
  if (refusal !== undefined) return { kind: "REJECTED", message: refusal };
  return {
    kind: "OTHER",
    message: inPlainWords(
      first === undefined ? error : { message: first, status },
      what,
    ),
    said,
  };
}

/**
 * The error of a write that did not get through, in the words of the app when
 * the server could not be reached or did not let the person in. Any other
 * error stays as it is.
 */
export function plainError(error: unknown, what = "save this change"): Error {
  const { kind, message } = problemOf(error, ports.signedIn(), what);
  if (kind !== "OTHER" && kind !== "REJECTED")
    return new Error(message, { cause: error });
  return error instanceof Error ? error : new Error(String(error));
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

/** A server's GraphQL address from its base address, such as `https://host` or `https://host/graphql`. */
export function graphqlUrlOf(base: string): string {
  const trimmed = base.trim().replace(/\/+$/, "");
  return /\/graphql$/.test(trimmed) ? trimmed : `${trimmed}/graphql`;
}

/** The base address of the server that holds the open drive, as the drive's data found it. */
let openDriveServer: string | undefined;

/**
 * Says which server holds the drive the app has open. The drive's data finds
 * it through Connect's directory by the drive's own id; queries and writes
 * here then go to that same server, so a call is never written to another.
 */
export function setOpenDriveServer(base: string | undefined): void {
  openDriveServer = base;
}

/** The ports of the running app: Connect's own directory, sign-in and attachments. */
export const browserPorts: ServerPorts = {
  graphqlUrl: async () => {
    if (openDriveServer) return graphqlUrlOf(openDriveServer);
    const store = getPHStore();
    try {
      // Before the drive is placed: the server that holds the selected drive.
      const found = await resolveSwitchboard(switchboardsNow(), {
        documentId: store?.selectedDriveId,
      });
      return found.graphqlUrl;
    } catch (error) {
      // A host from before the directory sets one address for the whole app.
      const configured = store?.switchboardUrl;
      if (configured) return graphqlUrlOf(configured);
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
  signedIn: () => ambientRenownSigner() !== undefined,
  upload: async (file, documentId, onProgress) => {
    const attachments = getAttachmentClient();
    if (!attachments) throw new Error(strings.server.noFileStore);
    const uploaded = await attachments.upload(
      { file, fileName: file.name, mimeType: file.type, documentId },
      onProgress && {
        // Hashing comes first and sending second: each is half the bar.
        onProgress: ({ stage, loaded, total }) => {
          if (!total) return;
          const part = Math.min(1, loaded / total);
          onProgress(
            Math.round(stage === "hashing" ? part * 50 : 50 + part * 50),
          );
        },
      },
    );
    return uploaded.ref;
  },
  vaultGraphqlUrl: async (driveId, route) => {
    // The vault's own drive comes from Connect's directory, so a vault on
    // another of the app's servers is found without a job's key.
    const found = await resolveSwitchboard(switchboardsNow(), {
      documentId: driveId,
    });
    return subgraphUrlFromGraphqlUrl(found.graphqlUrl, route);
  },
};

let ports: ServerPorts = browserPorts;
let vaultRoute = new Map<string, string>();

/** Swaps the ports, for tests. Returns a function that puts the old ones back. */
export function setServerPorts(next: ServerPorts): () => void {
  const before = ports;
  ports = next;
  vaultRoute = new Map();
  return () => {
    ports = before;
    vaultRoute = new Map();
  };
}

/** Runs `work`, and turns whatever it throws into a problem. */
async function attempt<T>(
  what: string,
  work: () => Promise<T>,
): Promise<ServerResult<T>> {
  try {
    return ok(await work());
  } catch (error) {
    return { ok: false, problem: problemOf(error, ports.signedIn(), what) };
  }
}

/** Runs a query of the `grants` subgraph (or any Switchboard query) as the signed-in person. */
export async function grantsQuery<T>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<ServerResult<T>> {
  return attempt("load this", async () => {
    const client = ports.client(await ports.graphqlUrl());
    return client.request<T>(query, variables);
  });
}

/** A knowledge vault drive running on this Switchboard, as Settings can choose it. */
export type ServerVault = { id: string; name: string };

const SWITCHBOARD_DRIVES_QUERY = `query SwitchboardDrives($type: String!) {
  findDocuments(search: { type: $type }) { items { id name preferredEditor } }
}`;

const SWITCHBOARD_IDENTITY_QUERY = `query { workflowRuntime { reactorIdentity { address key } } }`;

/**
 * The address the Switchboard signs its own writes with, read as the signed-in
 * person. An answer without an address is "not known" (`ok` with null), never
 * an error the person is shown.
 */
export async function readSwitchboardAddress(): Promise<
  ServerResult<string | null>
> {
  return attempt("load this", async () => {
    const client = ports.client(await ports.graphqlUrl());
    const found = await client.request<{
      workflowRuntime?: {
        reactorIdentity?: { address?: string | null } | null;
      } | null;
    }>(SWITCHBOARD_IDENTITY_QUERY);
    const address = found.workflowRuntime?.reactorIdentity?.address;
    return typeof address === "string" && address.trim() !== ""
      ? address.trim()
      : null;
  });
}

/**
 * The knowledge vault drives running on the server, so Settings can list the
 * vaults a person may connect to without opening them in Connect first.
 */
export async function listVaultsOnServer(): Promise<
  ServerResult<ServerVault[]>
> {
  return attempt("load the vaults", async () => {
    const client = ports.client(await ports.graphqlUrl());
    const found = await client.request<{
      findDocuments?: {
        items?:
          | {
              id: string;
              name?: string | null;
              preferredEditor?: string | null;
            }[]
          | null;
      } | null;
    }>(SWITCHBOARD_DRIVES_QUERY, { type: DRIVE_TYPE });
    return (found.findDocuments?.items ?? [])
      .filter((drive) => drive.preferredEditor === "knowledge-vault")
      .map((drive) => ({
        id: drive.id,
        name: (drive.name ?? "").trim() || strings.settings.vaultUnnamed,
      }));
  });
}

/**
 * Runs a read-only query against the server that holds a knowledge vault
 * drive `driveId`, as the signed-in person. The vault's notes exist without
 * any Grant Management document.
 *
 * The vault is reached through Connect's own switchboard directory with the
 * reader's Renown token; a job's vault connection address and key never come
 * near the browser. When no server holds the drive, the answer is a problem
 * the Settings screen can show as unavailable.
 */
export async function vaultQuery<T>(
  driveId: string,
  query: string,
  variables?: Record<string, unknown>,
): Promise<ServerResult<T>> {
  const trimmed = driveId.trim();
  const remembered = vaultRoute.get(trimmed);
  const routes =
    remembered === undefined
      ? [...VAULT_ROUTES]
      : [remembered, ...VAULT_ROUTES.filter((route) => route !== remembered)];
  for (let at = 0; at < routes.length; at += 1) {
    const route = routes[at];
    let url: string;
    try {
      url = await ports.vaultGraphqlUrl(trimmed, route);
    } catch (error) {
      const problem = problemOf(error, ports.signedIn(), READ_VAULT);
      const lookup =
        problem.kind === "OTHER" &&
        (error as { name?: unknown } | null)?.name === "SwitchboardLookupError";
      return {
        ok: false,
        problem: lookup
          ? { kind: "OTHER", message: strings.server.noVaultServer }
          : problem,
      };
    }
    try {
      const value = await ports.client(url).request<T>(query, variables);
      vaultRoute.set(trimmed, route);
      return ok(value);
    } catch (error) {
      // An old or new vault serves only its own graph route: a 404 at one is
      // tried at the other. Any other refusal is the vault's own answer.
      if (statusOf(error) === 404 && at < routes.length - 1) continue;
      if (statusOf(error) === 404) {
        console.error(`No knowledge vault answered at ${url}.`);
        return fail("OTHER", strings.server.noVaultRoute);
      }
      return {
        ok: false,
        problem: problemOf(error, ports.signedIn(), READ_VAULT),
      };
    }
  }
  return fail("OTHER", strings.server.noVaultRoute);
}

/** A Power BD lead found on this Switchboard, ready for the Settings list. */
export type ServerPowerBdLead = ConvertedPowerBdLead & {
  /** The Power BD drive it lives in, when known. */
  driveName: string | null;
};

/** A document returned by `findDocuments` on a Switchboard. */
type FoundDocument = {
  id: string;
  state?: unknown;
};

type FindDocumentsAnswer = {
  findDocuments?: {
    items?:
      | {
          id?: unknown;
          state?: unknown;
        }[]
      | null;
    hasNextPage?: boolean | null;
    cursor?: string | null;
  } | null;
};

const findDocumentsQuery = (
  fields: string,
) => `query GrantsFindDocuments($type: String!, $limit: Int!, $cursor: String) {
  findDocuments(search: { type: $type }, paging: { limit: $limit, cursor: $cursor }) {
    items { ${fields} }
    hasNextPage
    cursor
  }
}`;

const PARENT_DRIVE_QUERY = `query GrantsParentDrive($id: String!) {
  documentIncomingRelationships(targetIdOrSlug: $id, relationshipType: "child") {
    items { id name slug documentType }
  }
}`;

/** Every readable document of one type on the server. */
async function findAllDocuments(
  client: ServerClient,
  type: string,
  fields = "id state",
): Promise<FoundDocument[]> {
  const all: FoundDocument[] = [];
  const seenCursors = new Set<string>();
  let cursor: string | undefined;
  for (;;) {
    const answer = await client.request<FindDocumentsAnswer>(
      findDocumentsQuery(fields),
      { type, limit: 200, ...(cursor === undefined ? {} : { cursor }) },
    );
    const page = answer.findDocuments;
    for (const item of page?.items ?? []) {
      if (typeof item.id === "string" && item.id !== "") {
        all.push({ id: item.id, state: item.state });
      }
    }
    const next = typeof page?.cursor === "string" ? page.cursor : "";
    if (!page?.hasNextPage || next === "" || seenCursors.has(next)) break;
    seenCursors.add(next);
    cursor = next;
  }
  return all;
}

type DriveReference = {
  id: string;
  name: string | null;
  slug: string | null;
};

async function parentDriveOf(
  client: ServerClient,
  documentId: string,
): Promise<DriveReference | null> {
  try {
    const answer = await client.request<{
      documentIncomingRelationships?: {
        items?:
          | {
              id?: unknown;
              name?: unknown;
              slug?: unknown;
              documentType?: unknown;
            }[]
          | null;
      } | null;
    }>(PARENT_DRIVE_QUERY, { id: documentId });
    const parent = (answer.documentIncomingRelationships?.items ?? []).find(
      (item) => item.documentType === DRIVE_TYPE && typeof item.id === "string",
    );
    if (!parent || typeof parent.id !== "string") return null;
    return {
      id: parent.id,
      name: typeof parent.name === "string" ? parent.name : null,
      slug: typeof parent.slug === "string" ? parent.slug : null,
    };
  } catch {
    return null;
  }
}

/** The ids of the leads `listPowerBdLeads` would return: enough to count them. */
export async function listPowerBdLeadIds(): Promise<ServerResult<string[]>> {
  return attempt("load the leads from Power BD", async () => {
    const client = ports.client(await ports.graphqlUrl());
    const found = await findAllDocuments(
      client,
      POWERBD_OPPORTUNITY_TYPE,
      "id",
    );
    return found.map((opportunity) => opportunity.id);
  });
}

/**
 * Power BD funding opportunities on this Switchboard, with their funders and
 * Power BD record links, ready to import. Only documents the caller may read
 * come back. A link is built from the Connect origin the app is open on and
 * the Power BD drive's slug.
 */
export async function listPowerBdLeads(
  appOrigin: string,
): Promise<ServerResult<ServerPowerBdLead[]>> {
  return attempt("load the leads from Power BD", async () => {
    const client = ports.client(await ports.graphqlUrl());
    const [opportunities, contacts] = await Promise.all([
      findAllDocuments(client, POWERBD_OPPORTUNITY_TYPE),
      findAllDocuments(client, POWERBD_CONTACT_TYPE),
    ]);
    const funders = new Map<string, string>();
    for (const contact of contacts) {
      const name = globalName(contact.state);
      if (name !== null) funders.set(contact.id, name);
    }
    const parents = await Promise.all(
      opportunities.map((opportunity) => parentDriveOf(client, opportunity.id)),
    );
    const origin = appOrigin.replace(/\/+$/, "");
    return opportunities
      .map((opportunity, index): ServerPowerBdLead => {
        const parent = parents[index];
        const slug = parent?.slug?.trim() || parent?.id || "powerhouse";
        const linkBase = `${origin}/d/${encodeURIComponent(slug)}`;
        return {
          ...convertPowerBdOpportunity(opportunity, { funders, linkBase }),
          driveName: parent?.name?.trim() || null,
        };
      })
      .sort((a, b) => a.title.localeCompare(b.title));
  });
}

/** The name of a Power BD contact document, when it has one. */
function globalName(state: unknown): string | null {
  const top = asLoose(state);
  const global = asLoose(top.global ?? state);
  const name = global.name;
  return typeof name === "string" && name.trim() !== "" ? name.trim() : null;
}

/** Links a newly imported call to its Power BD record. */
export async function relateToPowerBdOnServer(
  callId: string,
  opportunityId: string,
  powerBdUrl: string,
): Promise<ServerResult<void>> {
  if (!ports.signedIn()) return fail("NOT_SIGNED_IN", strings.server.signIn);
  return attempt("link the lead in Power BD", async () => {
    const client = ports.client(await ports.graphqlUrl());
    await client.request(
      `mutation GrantsLinkPowerBd($source: String!, $target: String!, $type: String!, $metadata: JSONObject) {
        addRelationship(
          sourceIdOrSlug: $source
          targetIdOrSlug: $target
          relationshipType: $type
          metadata: $metadata
        ) { id }
      }`,
      {
        source: callId,
        target: opportunityId,
        type: POWERBD_RELATIONSHIP,
        metadata: { url: powerBdUrl },
      },
    );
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

/**
 * Applies actions to a document on the server, signed by the person. A
 * document the open drive holds goes `through` its live copy, so the change
 * shows at once.
 */
export async function writeOnServer(
  documentId: string,
  actions: readonly Action[],
  through?: (
    documentId: string,
    actions: readonly Action[],
  ) => Promise<ServerDocument>,
): Promise<ServerResult<void>> {
  if (actions.length === 0) return ok(undefined);
  // The server signs an action that arrives unsigned, and a reducer would then
  // take a person's change for a job's. So an unsigned change never leaves.
  if (!ports.signedIn()) return fail("NOT_SIGNED_IN", strings.server.signIn);
  const written = await attempt("save this change", async () => {
    if (through) return through(documentId, actions);
    const client = ports.client(await ports.graphqlUrl());
    // Keep the caller's order: the server sorts one write's actions by time.
    return client.execute(documentId, "main", inOrder(actions));
  });
  if (!written.ok) return written;
  const reasons = refusalsOf(written.value, actions);
  if (reasons.length > 0) {
    return fail("REJECTED", formatRefusals(reasons, { signedIn: true }));
  }
  return ok(undefined);
}

/** Uploads a file to the server so a call document can point at it; returns the attachment ref. */
export async function uploadToServer(
  file: File,
  forDocumentId: string,
  onProgress?: (percent: number) => void,
): Promise<ServerResult<{ ref: string; mimeType: string }>> {
  if (!ports.signedIn()) return fail("NOT_SIGNED_IN", strings.server.signIn);
  // The server refuses a file without a type, which is what an unknown extension gives.
  const typed = file.type
    ? file
    : new File([file], file.name, { type: "application/octet-stream" });
  return attempt("upload this file", async () => ({
    ref: await ports.upload(typed, forDocumentId, onProgress),
    mimeType: typed.type,
  }));
}
