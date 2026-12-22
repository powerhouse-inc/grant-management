import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MODEL_KEY_MISSING,
  problemWith,
  type GrantsConnection,
} from "../../pieces/grants/lib/auth.js";
import {
  CONNECTORS,
  DEFAULT_MAIL_FROM,
  DEFAULT_MODEL_ENDPOINT,
  DEFAULT_MODEL_NAME,
  DEFAULT_REVIEWER_MODEL_NAME,
  DEFAULT_SMTP_HOST,
  DEFAULT_SMTP_PORT,
  LOCAL_TOKEN,
  PIECES,
  PLACEHOLDER_KEY_LABEL,
  NEW_STUDIO,
  WORKFLOWS,
  assertPublisherIsNotSwitchboard,
  didOfP256Jwk,
  envWithDotEnv,
  execute,
  client,
  grantsConnectionConfig,
  localGraphqlUrl,
  publisherSigner,
  reactorConnectionOps,
  seedWorkflows,
  switchboardOrigin,
  settingsFrom,
  smtpConnectionOps,
  tokenClaims,
  tokenFromPublisherKey,
  withStatus,
} from "./seed-workflows.mjs";
import {
  PLAN_VARIABLE,
  planFingerprint,
  withoutMail,
} from "../../pieces/grants/lib/workflows.js";

type Action = {
  id: string;
  type: string;
  input: Record<string, any>;
  timestampUtcMs: string;
  scope: string;
  context?: {
    signer?: {
      user?: Record<string, any>;
      app?: Record<string, any>;
      signatures?: string[];
    };
  };
};
type Doc = {
  id: string;
  documentType: string;
  nodeName?: string;
  state: { global: Record<string, any> };
  /** Who signed each publish, oldest first; null for an unsigned one. */
  publishedBy?: Array<string | null>;
};
type Job = {
  key: string;
  documentIdOrSlug: string;
  actions: Action[];
};
type Vars = {
  id?: string;
  type?: string;
  jobs?: Job[];
  value?: string;
  doc?: string;
  name?: string;
  label?: string;
  ref?: string;
  cursor?: string;
  slug?: string;
};

type DriveNode = {
  id: string;
  kind: string;
  name: string;
  documentType: string;
};

const versions: Record<string, string | undefined> = {
  [PIECES.grants]: "0.0.1",
  [PIECES.core]: "6.3.0-dev.27",
  [PIECES.reactor]: "6.3.0-dev.27",
  [PIECES.smtp]: "0.6.0",
};

const SWITCHBOARD_DID = "did:key:zSwitchboard";

type FakeOptions = {
  pieceVersions?: Record<string, string | undefined>;
  runtime?: boolean;
  identity?: { key: string | null; address: string | null };
  /** A reducer's refusal of one action, by document and type. */
  reject?: (documentId: string, action: Action) => string | undefined;
  /** An action reported as applied that changes nothing. */
  lose?: (documentId: string, action: Action) => boolean;
  secretRecords?: Record<
    string,
    { label: string; version: number; updatedAt?: string }
  >;
  /** Called on every read of the Workflows drive, with how many came before. */
  onDriveRead?: (count: number, addNode: (doc: Doc) => void) => void;
  /** The drives `findDocuments` lists; by default the one Workflows drive, marked as Workflow Studio's. */
  drives?: Array<{
    id: string;
    slug: string | null;
    name: string;
    preferredEditor: string | null;
  }>;
  /** The jobs the grants piece says it has; by default every planned one. */
  grantsActions?: string[];
  /** What `authEnforcement` answers; null makes the field fail. */
  authEnforcement?: boolean | null;
  unreadable?: string;
  /** A Switchboard that can't list a document's operations. */
  operationsFail?: boolean;
  /** How many times `workflowRuntime` is missing before the runtime appears, as on a Switchboard still starting. */
  runtimeLateBy?: number;
};

const PLANNED_JOBS = [
  ...new Set(
    WORKFLOWS.flatMap((plan) =>
      plan.steps
        .filter((step: { piece: string }) => step.piece === "grants")
        .map((step: { name: string }) => step.name),
    ),
  ),
];

function initialState(documentType: string): Record<string, any> {
  return documentType === "powerhouse/workflow"
    ? { name: "", steps: [], trigger: null, status: "DRAFT", published: null }
    : { name: "", connectorId: null, secretRefs: [] };
}

function apply(
  doc: Doc,
  action: Action,
  nodes: DriveNode[],
): string | undefined {
  const g: Record<string, unknown> = doc.state.global;
  const input: Record<string, unknown> = action.input;
  const list = (value: unknown): unknown[] =>
    Array.isArray(value) ? value : [];
  switch (action.type) {
    case "UPDATE_NODE": {
      const node = nodes.find((entry) => entry.id === input.id);
      if (node) node.name = String(input.name);
      return undefined;
    }
    case "SET_CONNECTION_NAME":
    case "SET_WORKFLOW_NAME":
      g.name = input.name;
      return undefined;
    case "SET_CONNECTOR":
      g.connectorId = input.connectorId;
      g.authType = input.authType;
      return undefined;
    case "SET_CONFIG":
      g.config = input.config;
      return undefined;
    case "SET_SECRET_REF":
      g.secretRefs = [...list(g.secretRefs), input];
      return undefined;
    case "SET_TRIGGER":
      g.trigger = input;
      return undefined;
    case "ADD_STEP":
      g.steps = [...list(g.steps), input];
      return undefined;
    case "REMOVE_STEP":
      g.steps = list(g.steps).filter(
        (step) => (step as { id?: unknown }).id !== input.id,
      );
      return undefined;
    case "UPDATE_STEP":
      g.steps = list(g.steps).map((step) =>
        (step as { id?: unknown }).id === input.id
          ? { ...(step as object), ...input }
          : step,
      );
      return undefined;
    case "ADD_EDGE":
      g.edges = [...list(g.edges), input];
      return undefined;
    case "SET_VARIABLE":
      g.variables = [
        ...list(g.variables).filter(
          (each) => (each as { id?: unknown }).id !== input.id,
        ),
        input,
      ];
      return undefined;
    case "PUBLISH_WORKFLOW":
      g.published = structuredClone({
        publishedAt: input.publishedAt,
        trigger: g.trigger ?? null,
        steps: list(g.steps),
        variables: list(g.variables),
      });
      return undefined;
    case "REVERT_TO_PUBLISHED": {
      const published = g.published as Record<string, unknown> | null;
      if (!published) return "Workflow has never been published";
      g.steps = structuredClone(list(published.steps));
      g.variables = structuredClone(list(published.variables));
      return undefined;
    }
    case "SET_WORKFLOW_STATUS":
      if (input.status === "ENABLED" && !g.published) {
        return "Publish the workflow before enabling it";
      }
      g.status = input.status;
      return undefined;
    default:
      return undefined;
  }
}

function fakeSwitchboard(docs: Doc[] = [], options: FakeOptions = {}) {
  const {
    pieceVersions = versions,
    runtime = true,
    identity = { key: SWITCHBOARD_DID, address: null },
    reject,
    lose,
    secretRecords = {},
    onDriveRead,
    drives = [
      {
        id: "workflows-1",
        slug: "workflows",
        name: "Workflows",
        preferredEditor: "workflow-studio",
      },
    ],
    grantsActions = PLANNED_JOBS,
    authEnforcement = false,
    operationsFail = false,
    runtimeLateBy = 0,
  } = options;
  let runtimeAsked = 0;
  const madeDrives: Array<{ name: string; slug: string }> = [];
  const nodes: DriveNode[] = [];
  const byId = new Map<string, Doc>();
  const addNode = (doc: Doc) => {
    byId.set(doc.id, doc);
    nodes.push({
      id: doc.id,
      kind: "file",
      name: doc.nodeName ?? String(doc.state.global.name ?? doc.id),
      documentType: doc.documentType,
    });
  };
  const workflows: Doc = {
    id: "workflows-1",
    documentType: "powerhouse/document-drive",
    state: { global: { name: "Workflows", nodes } },
  };
  byId.set("workflows", workflows);
  byId.set("workflows-1", workflows);
  for (const doc of docs) addNode(doc);
  // Every other listed drive is an empty one.
  for (const drive of drives) {
    if (!byId.has(drive.id)) {
      byId.set(drive.id, {
        id: drive.id,
        documentType: "powerhouse/document-drive",
        state: { global: { name: drive.name, nodes: [] } },
      });
    }
  }
  const executed: Array<{ id: string; actions: Action[] }> = [];
  const headers: Array<Record<string, string>> = [];
  const checks: string[] = [];
  const secrets: Array<{ value: string; label: string; documentId: string }> =
    [];
  const created: string[] = [];
  const deleted: string[] = [];
  let driveReads = 0;
  const answer = (query: string, v: Vars) => {
    const late =
      query.includes("workflowRuntime { health }") &&
      runtimeAsked++ < runtimeLateBy;
    if ((!runtime || late) && query.includes("workflowRuntime")) {
      return {
        errors: [
          { message: 'Cannot query field "workflowRuntime" on type "Query".' },
        ],
      };
    }
    if (query.includes("executeBatch")) {
      const jobs = (v.jobs ?? []).map((job) => {
        const doc = byId.get(job.documentIdOrSlug);
        executed.push({ id: job.documentIdOrSlug, actions: job.actions });
        const outcomes = job.actions.map((action, index) => {
          const refused =
            reject?.(job.documentIdOrSlug, action) ??
            (lose?.(job.documentIdOrSlug, action)
              ? undefined
              : doc
                ? apply(doc, action, nodes)
                : "no such document");
          if (
            refused === undefined &&
            doc &&
            action.type === "PUBLISH_WORKFLOW"
          ) {
            doc.publishedBy = [
              ...(doc.publishedBy ?? []),
              action.context?.signer?.user?.address ?? null,
            ];
          }
          return refused === undefined
            ? { actionId: action.id, index, kind: "applied" }
            : {
                actionId: action.id,
                index,
                kind: "reducer-error",
                message: refused,
              };
        });
        return {
          key: job.key,
          job: {
            status: "READ_READY",
            result: {
              actions: outcomes,
              allApplied: outcomes.every((o) => o.kind === "applied"),
            },
            error: null,
            errorName: null,
          },
        };
      });
      return { data: { executeBatch: { jobs } } };
    }
    if (query.includes("actionTypes")) {
      if (operationsFail) {
        return { errors: [{ message: "operations are not available" }] };
      }
      const doc = byId.get(v.id ?? "");
      const items = (doc?.publishedBy ?? []).map((address) => ({
        action: {
          type: "PUBLISH_WORKFLOW",
          context: { signer: address === null ? null : { user: { address } } },
        },
      }));
      return {
        data: {
          document: {
            document: {
              operations: { items, hasNextPage: false, cursor: null },
            },
          },
        },
      };
    }
    if (query.includes("document(idOrSlug")) {
      if (v.id === "workflows" || v.id === "workflows-1") {
        onDriveRead?.(driveReads, addNode);
        driveReads += 1;
      }
      const doc =
        v.id === options.unreadable ? undefined : byId.get(v.id ?? "");
      return doc
        ? { data: { document: { document: structuredClone(doc) } } }
        : { errors: [{ message: `Document not found: ${v.id}` }] };
    }
    if (query.includes("findDocuments")) {
      // Two pages, to show the seed reads past the first.
      const half = Math.ceil(drives.length / 2);
      const first = v.cursor === undefined;
      return {
        data: {
          findDocuments: {
            items: first ? drives.slice(0, half) : drives.slice(half),
            hasNextPage: first && half < drives.length,
            cursor: first ? "page-2" : null,
          },
        },
      };
    }
    if (query.includes("DocumentDrive")) {
      madeDrives.push({ name: v.name ?? "", slug: v.slug ?? "" });
      drives.push({
        id: "workflows-1",
        slug: v.slug ?? null,
        name: v.name ?? "",
        preferredEditor: "workflow-studio",
      });
      return {
        data: { DocumentDrive: { createDocument: { id: "workflows-1" } } },
      };
    }
    if (query.includes("deleteDocument")) {
      deleted.push(v.id ?? "");
      byId.delete(v.id ?? "");
      return { data: { deleteDocument: true } };
    }
    if (query.includes("createEmptyDocument")) {
      const id = `new-${created.length + 1}-${v.type?.split("/")[1] ?? "doc"}`;
      created.push(id);
      const doc: Doc = {
        id,
        documentType: v.type ?? "",
        state: { global: initialState(v.type ?? "") },
      };
      addNode({ ...doc, nodeName: id });
      byId.set(id, doc);
      return { data: { createEmptyDocument: { id } } };
    }
    if (query.includes("createSecret")) {
      secrets.push({
        value: v.value ?? "",
        label: String(v.label ?? ""),
        documentId: v.doc ?? "",
      });
      return {
        data: {
          workflowRuntime: {
            createSecret: { ref: `secret://v1:${secrets.length}` },
          },
        },
      };
    }
    if (query.includes("pieceActions")) {
      const version = pieceVersions[v.name ?? ""];
      return version === undefined
        ? { errors: [{ message: `Piece not found: ${v.name}` }] }
        : {
            data: {
              workflowRuntime: {
                pieceActions: {
                  name: v.name,
                  version,
                  ...(v.name === PIECES.grants
                    ? { actions: grantsActions.map((name) => ({ name })) }
                    : {}),
                },
              },
            },
          };
    }
    if (query.includes("checkConnection")) {
      checks.push(v.id ?? "");
      return {
        data: { workflowRuntime: { checkConnection: { ok: true } } },
      };
    }
    if (query.includes("authEnforcement")) {
      return authEnforcement === null
        ? { errors: [{ message: "Cannot query field authEnforcement" }] }
        : { data: { workflowRuntime: { authEnforcement } } };
    }
    if (query.includes("reactorIdentity")) {
      return { data: { workflowRuntime: { reactorIdentity: identity } } };
    }
    if (query.includes("secret(ref")) {
      return {
        data: {
          workflowRuntime: { secret: secretRecords[v.ref ?? ""] ?? null },
        },
      };
    }
    if (query.includes("health")) {
      return { data: { workflowRuntime: { health: "ok" } } };
    }
    throw new Error(`unexpected query: ${query}`);
  };
  vi.stubGlobal(
    "fetch",
    (
      _url: string,
      init: { body: string; headers?: Record<string, string> },
    ) => {
      headers.push(init.headers ?? {});
      const { query, variables } = JSON.parse(init.body) as {
        query: string;
        variables: Vars;
      };
      return Promise.resolve(
        new Response(JSON.stringify(answer(query, variables))),
      );
    },
  );
  const doc = (id: string) => byId.get(id);
  return {
    executed,
    headers,
    checks,
    secrets,
    workflows,
    created,
    deleted,
    doc,
    nodes,
    madeDrives,
  };
}

const OPEN = { GRANTS_OPEN_MODE: "1" };
/** A connection the grants piece's check accepts, but for its model key. */
const CHECKED: GrantsConnection = {
  modelEndpoint: "https://models.example/v1/chat/completions",
  modelKey: "sk-test",
  modelName: "main-model",
  reviewerModelName: "reviewer-model",
  priceInEurPerMillion: 0,
  priceOutEurPerMillion: 0,
};
const SIGNED = {
  AUTH_ENABLED: "true",
  GRANTS_APP_URL: "https://grants.example",
};
const base = () => ({
  graphqlUrl: "http://sb/graphql",
  origin: "http://localhost:7179",
  appUrl: "http://localhost:2179",
  log: () => {},
  waitMs: 0,
});

function token(claims: Record<string, unknown>) {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `e30.${payload}.sig`;
}
const PUBLISHER_ADDRESS = "0x1111111111111111111111111111111111111111";
const FUTURE = Math.floor(Date.UTC(2030, 0, 1) / 1000);
const fakeToken = token({
  iss: "did:key:zPublisher",
  exp: FUTURE,
  vc: {
    credentialSubject: {
      address: PUBLISHER_ADDRESS,
      chainId: 1,
      networkId: "eip155",
    },
  },
});
const fakeSigner = {
  user: { address: PUBLISHER_ADDRESS, networkId: "eip155", chainId: 1 },
  app: { name: "ph-cli", key: "did:key:zPublisher" },
  signAction: () =>
    Promise.resolve([
      "1797536400",
      "did:key:zPublisher",
      "v2:" + "A".repeat(43),
      "",
      "0x" + "a".repeat(128),
    ]),
};

/** A keypair of our own and a token made with it, as `ph login` and `ph access-token` give a publisher. */
async function publisherIdentity(claims: Record<string, unknown> = {}) {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const keyPair = {
    publicKey: await crypto.subtle.exportKey("jwk", pair.publicKey),
    privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey),
  };
  const did = didOfP256Jwk(keyPair.publicKey);
  const dir = mkdtempSync(join(tmpdir(), "publisher-"));
  const keypairPath = join(dir, "keypair.json");
  writeFileSync(keypairPath, JSON.stringify({ keyPair }));
  return {
    keyPair,
    did,
    dir,
    keypairPath,
    token: token({
      iss: did,
      sub: did,
      exp: FUTURE,
      vc: {
        credentialSubject: {
          address: PUBLISHER_ADDRESS,
          chainId: 1,
          networkId: "eip155",
        },
      },
      ...claims,
    }),
  };
}

/** A connection whose check passed, as one the seed made and checked. */
const CHECKED_ONCE = {
  status: "OK",
  lastCheckedAt: "2026-12-01T00:00:00.000Z",
};

function existingDocs(
  options: {
    modelKey?: boolean;
    modelKeyRef?: string;
    workflowKeys?: string[];
    workflowNames?: Record<string, string>;
  } = {},
): Doc[] {
  const {
    modelKey = true,
    modelKeyRef = "secret://real",
    workflowKeys = WORKFLOWS.map((plan) => plan.key),
    workflowNames = {},
  } = options;
  const connections: Doc[] = [
    {
      id: "conn-grants",
      documentType: "powerhouse/connection",
      state: {
        global: {
          name: "Grants",
          connectorId: CONNECTORS.grants,
          authType: "CUSTOM_AUTH",
          config: { modelEndpoint: DEFAULT_MODEL_ENDPOINT },
          secretRefs: modelKey
            ? [{ id: "secret-1", name: "modelKey", ref: modelKeyRef }]
            : [],
          ...CHECKED_ONCE,
        },
      },
    },
    {
      id: "conn-reactor",
      documentType: "powerhouse/connection",
      state: {
        global: {
          name: "Grant Management documents",
          connectorId: CONNECTORS.reactor,
          authType: "REACTOR",
          config: { endpoint: "local" },
          secretRefs: [],
          ...CHECKED_ONCE,
        },
      },
    },
    {
      id: "conn-smtp",
      documentType: "powerhouse/connection",
      state: {
        global: {
          name: "Grant Management mail",
          connectorId: CONNECTORS.smtp,
          authType: "CUSTOM_AUTH",
          config: {
            host: "smtp.example",
            port: 587,
            TLS: true,
            email: "me@example.test",
          },
          secretRefs: [],
          ...CHECKED_ONCE,
        },
      },
    },
  ];
  return [...connections, ...workflowDocs(workflowKeys, workflowNames)];
}

/**
 * Workflows as the seed builds them now: on the plan, with its fingerprint,
 * published. `fingerprint` null leaves it out, as a workflow made before
 * fingerprints has none.
 */
function workflowDocs(
  keys: string[],
  names: Record<string, string> = {},
  grantsVersion = versions[PIECES.grants],
  fingerprint?: string | null,
): Doc[] {
  return WORKFLOWS.filter((plan) => keys.includes(plan.key)).map((plan) => {
    const steps = plan.steps.map((step, index) => {
      const pieceName = PIECES[step.piece as keyof typeof PIECES];
      return {
        id: `${plan.key}-step-${index}`,
        key: step.key,
        actionName: step.name,
        pieceName,
        pieceVersion:
          pieceName === PIECES.grants ? grantsVersion : versions[pieceName],
        connectionId: step.piece === "smtp" ? "conn-smtp" : "conn-grants",
        reactorConnectionId: "conn-reactor",
      };
    });
    const value =
      fingerprint === undefined ? planFingerprint(plan as never) : fingerprint;
    const variables =
      value === null
        ? []
        : [{ id: `${plan.key}-plan`, key: PLAN_VARIABLE, value }];
    return {
      id: `wf-${plan.key}`,
      documentType: "powerhouse/workflow",
      state: {
        global: {
          name: names[plan.key] ?? plan.name,
          status: "ENABLED",
          trigger: {
            id: `${plan.key}-trigger`,
            triggerName: plan.trigger.name,
            pieceName: PIECES[plan.trigger.piece as keyof typeof PIECES],
            config: plan.trigger.config,
            connectionId: "conn-reactor",
          },
          steps,
          variables,
          published: structuredClone({
            publishedAt: "2026-12-01T00:00:00.000Z",
            steps,
            variables,
          }),
        },
      },
    };
  });
}

const logText = (log: ReturnType<typeof vi.fn>) =>
  log.mock.calls.flat().join("\n");

afterEach(() => vi.unstubAllGlobals());

describe("settingsFrom", () => {
  it("uses local defaults in open mode and reads non-secret overrides", () => {
    const defaults = settingsFrom(
      { GRANTS_OPEN_MODE: "1" },
      { origin: "http://sb:7179", appUrl: "http://app" },
    );
    expect(defaults).toMatchObject({
      enabled: true,
      openMode: true,
      turnOn: true,
      modelEndpoint: DEFAULT_MODEL_ENDPOINT,
      modelName: DEFAULT_MODEL_NAME,
      reviewerModelName: DEFAULT_REVIEWER_MODEL_NAME,
      priceInEurPerMillion: 0,
      priceOutEurPerMillion: 0,
      // The vault on the same Switchboard is read directly, with no address.
      vaultUrl: "",
      mailFrom: DEFAULT_MAIL_FROM,
      appUrl: "http://app",
      erasureUrl: "",
      smtpHost: DEFAULT_SMTP_HOST,
      smtpPort: DEFAULT_SMTP_PORT,
      smtpTls: false,
      smtpEmail: "",
    });
    const custom = settingsFrom(
      {
        GRANTS_OPEN_MODE: "1",
        GRANTS_MODEL_NAME: "  main-model ",
        GRANTS_REVIEWER_MODEL_NAME: " reviewer-model ",
        GRANTS_MAX_OUTPUT_TOKENS: "2048",
        GRANTS_PRICE_IN_EUR_PER_MILLION: "1.5",
        GRANTS_PRICE_OUT_EUR_PER_MILLION: "3",
        GRANTS_REVIEWER_PRICE_IN_EUR_PER_MILLION: "2",
        GRANTS_VAULT_URL: "",
        GRANTS_MAIL_FROM: "",
        GRANTS_APP_URL: "",
        GRANTS_ERASURE_URL: "http://localhost:7179/graphql",
        GRANTS_SMTP_PORT: "2525",
        GRANTS_SMTP_TLS: "true",
        GRANTS_SMTP_EMAIL: "grants@example.test",
      },
      { origin: "http://sb:7179" },
    );
    expect(custom).toMatchObject({
      modelName: "main-model",
      reviewerModelName: "reviewer-model",
      maxOutputTokens: 2048,
      priceInEurPerMillion: 1.5,
      priceOutEurPerMillion: 3,
      reviewerPriceInEurPerMillion: 2,
      vaultUrl: "",
      mailFrom: "",
      appUrl: "",
      erasureUrl: "http://localhost:7179/graphql",
      smtpPort: 2525,
      smtpTls: true,
      smtpEmail: "grants@example.test",
    });
  });

  it("signed, applies no local default and leaves the workflows off unless asked", () => {
    const signed = settingsFrom(SIGNED, {
      origin: "http://sb:7179",
      appUrl: "http://app",
    });
    expect(signed).toMatchObject({
      openMode: false,
      turnOn: false,
      vaultUrl: "",
      mailFrom: "",
      appUrl: "https://grants.example",
      smtpHost: "",
    });
    expect(settingsFrom({ AUTH_ENABLED: "true" }).appUrl).toBe("");
    expect(settingsFrom({ ...SIGNED, GRANTS_SEED_TURN_ON: "yes" }).turnOn).toBe(
      true,
    );
    // An explicit --token signs even where .env says open mode.
    expect(settingsFrom(OPEN, { signed: true }).openMode).toBe(false);
  });

  it("is off with sign-in on, without open mode, or when disabled in any spelling", () => {
    expect(settingsFrom({ ...OPEN, AUTH_ENABLED: "true" }).openMode).toBe(
      false,
    );
    expect(settingsFrom({}).openMode).toBe(false);
    for (const value of ["0", "false", "OFF", " no "]) {
      expect(
        settingsFrom({ ...OPEN, GRANTS_SEED_WORKFLOWS: value }).enabled,
      ).toBe(false);
    }
    expect(settingsFrom({ ...OPEN, GRANTS_SEED_WORKFLOWS: "1" }).enabled).toBe(
      true,
    );
  });
});

describe("connection operations", () => {
  it("builds the config and operations for all three connections", () => {
    const s = settingsFrom(OPEN, {
      origin: "http://localhost:7179",
      appUrl: "http://localhost:2179",
    });
    expect(grantsConnectionConfig(s)).toEqual({
      modelEndpoint: DEFAULT_MODEL_ENDPOINT,
      modelName: DEFAULT_MODEL_NAME,
      reviewerModelName: DEFAULT_REVIEWER_MODEL_NAME,
      priceInEurPerMillion: 0,
      priceOutEurPerMillion: 0,
      mailFrom: DEFAULT_MAIL_FROM,
      appUrl: "http://localhost:2179",
    });
    expect(reactorConnectionOps().map((op) => op.type)).toEqual([
      "SET_CONNECTION_NAME",
      "SET_CONNECTOR",
      "SET_CONFIG",
    ]);
    expect(reactorConnectionOps()[1].input).toEqual({
      authType: "REACTOR",
      connectorId: CONNECTORS.reactor,
    });
    expect(
      (smtpConnectionOps(s)[2].input as { config: unknown }).config,
    ).toEqual({
      host: DEFAULT_SMTP_HOST,
      port: DEFAULT_SMTP_PORT,
      TLS: false,
    });
  });

  it("never writes an erasure address: the connection is refused with it and no key", () => {
    const s = settingsFrom({
      ...OPEN,
      GRANTS_ERASURE_URL: "http://localhost:7179/graphql",
    });
    expect(grantsConnectionConfig(s)).not.toHaveProperty("erasureUrl");
  });

  it("switches a workflow on or off as asked", () => {
    const ops = [
      { type: "PUBLISH_WORKFLOW", input: { publishedAt: "x" } },
      { type: "SET_WORKFLOW_STATUS", input: { status: "ENABLED" } },
    ];
    expect(withStatus(ops, false)[1].input).toEqual({ status: "DISABLED" });
    expect(withStatus(ops, true)[1].input).toEqual({ status: "ENABLED" });
    expect(withStatus(ops, false)[0]).toBe(ops[0]);
  });
});

describe("envWithDotEnv", () => {
  it("reads .env as dotenv does, without overriding the shell", () => {
    const dir = mkdtempSync(join(tmpdir(), "env-with-dot-"));
    const path = join(dir, ".env");
    writeFileSync(
      path,
      'A="from file"\nB=two\nC=three\nD=   # only a comment\nGRANTS_SEED_WORKFLOWS=0 # off for now\nE="x # y"\n',
    );
    const env = envWithDotEnv(path, { A: "shell", C: "shell" });
    expect(env).toMatchObject({
      A: "shell",
      B: "two",
      C: "shell",
      D: "",
      GRANTS_SEED_WORKFLOWS: "0",
      E: "x # y",
    });
    expect(settingsFrom(env).enabled).toBe(false);
    expect(envWithDotEnv(join(dir, "missing"), {})).toEqual({});
  });

  it("reads no file with PH_NO_DOTENV, as the Switchboard", () => {
    const dir = mkdtempSync(join(tmpdir(), "env-no-dot-"));
    const path = join(dir, ".env");
    writeFileSync(path, "B=two\n");
    expect(envWithDotEnv(path, { PH_NO_DOTENV: "1" })).toEqual({
      PH_NO_DOTENV: "1",
    });
  });
});

describe("localGraphqlUrl", () => {
  it("follows the bound host and the base path", () => {
    expect(localGraphqlUrl({ port: 7179 })).toBe(
      "http://127.0.0.1:7179/graphql",
    );
    expect(
      localGraphqlUrl({ port: 7179, host: "0.0.0.0", basePath: "/" }),
    ).toBe("http://127.0.0.1:7179/graphql");
    expect(
      localGraphqlUrl({
        port: 80,
        host: "10.0.0.5",
        basePath: "/api/",
        https: true,
      }),
    ).toBe("https://10.0.0.5:80/api/graphql");
    expect(localGraphqlUrl({ port: 7179, host: "::1", basePath: "sb" })).toBe(
      "http://[::1]:7179/sb/graphql",
    );
  });
});

describe("tokenClaims and the publisher's identity", () => {
  it("refuses an expired token before anything is sent", () => {
    const expired = token({ iss: "did:key:x", exp: 1_000 });
    expect(() => tokenClaims(expired)).toThrow(/expired on 1970-01-01/);
    expect(() => tokenClaims("not-a-jwt")).toThrow(/not a JWT/);
    expect(() => tokenClaims("a.%%%.b")).toThrow(/cannot be read/);
    expect(tokenClaims(fakeToken).iss).toBe("did:key:zPublisher");
  });

  it("names a P-256 key as Renown does", () => {
    expect(
      didOfP256Jwk({
        x: "uG0_ze-mUlbjfFga8_P_VS7zZWd6vsqrIHmDYfzoWbc",
        y: "N7G4LOII1eUc6kVR1i9YOmSTkkHrJOTUnTGS1MZMZDM",
      }),
    ).toBe("did:key:zDnaev5D459qwYjs7uQrTs9D7fHA4mLi8vm32Q8bDRbb6tmxA");
    expect(() => didOfP256Jwk({})).toThrow(/not a P-256 key/);
    expect(() => didOfP256Jwk({ x: "AA", y: "AA" })).toThrow(/not a P-256 key/);
  });

  it("signs with the publisher's keypair file, at an absolute or relative path", async () => {
    const publisher = await publisherIdentity();
    for (const keypairPath of [
      publisher.keypairPath,
      relative(process.cwd(), publisher.keypairPath),
    ]) {
      const signer = await publisherSigner({
        token: publisher.token,
        keypairPath,
        env: {},
      });
      expect(signer.user).toEqual({
        address: PUBLISHER_ADDRESS,
        networkId: "eip155",
        chainId: 1,
      });
      expect(signer.app).toEqual({ name: "ph-cli", key: publisher.did });
      const signature = await signer.signAction(
        {
          id: "action-1",
          type: "SET_WORKFLOW_NAME",
          scope: "global",
          timestampUtcMs: "2026-12-17T10:00:00.000Z",
          input: { name: "Test" },
        },
        { documentId: "doc-1", branch: "main" },
      );
      expect(signature).toHaveLength(5);
      expect(signature[2]).toMatch(/^v2:/);
      expect(signature[4]).toMatch(/^0x[0-9a-f]{128}$/);
    }
  });

  it("reads the key from GRANTS_PUBLISHER_KEYPAIR or GRANTS_PUBLISHER_KEY", async () => {
    const publisher = await publisherIdentity();
    const byFile = await publisherSigner({
      token: publisher.token,
      env: { GRANTS_PUBLISHER_KEYPAIR: publisher.keypairPath },
    });
    expect(byFile.app.key).toBe(publisher.did);
    const inline = await publisherSigner({
      token: publisher.token,
      env: {
        GRANTS_PUBLISHER_KEY: JSON.stringify({ keyPair: publisher.keyPair }),
      },
    });
    expect(inline.app.key).toBe(publisher.did);
  });

  it("never falls back to the Switchboard's own key", async () => {
    const publisher = await publisherIdentity();
    const cwd = process.cwd();
    const dir = mkdtempSync(join(tmpdir(), "project-"));
    mkdirSync(join(dir, ".ph"));
    writeFileSync(
      join(dir, ".ph", ".keypair.json"),
      JSON.stringify({ keyPair: publisher.keyPair }),
    );
    process.chdir(dir);
    try {
      await expect(
        publisherSigner({
          token: publisher.token,
          env: {
            PH_RENOWN_PRIVATE_KEY: JSON.stringify({
              keyPair: publisher.keyPair,
            }),
          },
        }),
      ).rejects.toThrow(/No publisher key.*never used/);
    } finally {
      process.chdir(cwd);
    }
  });

  it("refuses a token made with another key", async () => {
    const publisher = await publisherIdentity();
    const other = await publisherIdentity();
    await expect(
      publisherSigner({
        token: other.token,
        keypairPath: publisher.keypairPath,
        env: {},
      }),
    ).rejects.toThrow(/another key than the publisher key/);
  });

  it("never repeats the key's text in an error", async () => {
    const publisher = await publisherIdentity();
    const secret = '{"keyPair":{"privateKey":{"d":"TOP-SECRET-PART"';
    await expect(
      publisherSigner({
        token: publisher.token,
        env: { GRANTS_PUBLISHER_KEY: secret },
      }),
    ).rejects.toThrow("GRANTS_PUBLISHER_KEY is not valid JSON.");
    const file = join(publisher.dir, "broken.json");
    writeFileSync(file, secret);
    const error = await publisherSigner({
      token: publisher.token,
      keypairPath: file,
      env: {},
    }).catch((e: unknown) => e as Error);
    const message = (error as Error).message;
    expect(message).toContain("is not a JSON keypair");
    expect(message).not.toContain("TOP-SECRET");
    await expect(
      publisherSigner({
        token: publisher.token,
        keypairPath: join(publisher.dir, "none.json"),
        env: {},
      }),
    ).rejects.toThrow(/No publisher key at/);
    await expect(
      publisherSigner({
        token: publisher.token,
        env: { GRANTS_PUBLISHER_KEY: "{}" },
      }),
    ).rejects.toThrow("GRANTS_PUBLISHER_KEY holds no private key.");
    await expect(
      publisherSigner({
        token: token({ exp: FUTURE }),
        keypairPath: publisher.keypairPath,
        env: {},
      }),
    ).rejects.toThrow(/names no address or app key/);
  });

  it("refuses a publisher who is the Switchboard", () => {
    expect(() =>
      assertPublisherIsNotSwitchboard(fakeSigner, {
        key: "did:key:zPublisher",
        address: null,
      }),
    ).toThrow(/publisher key is the Switchboard's own/);
    expect(() =>
      assertPublisherIsNotSwitchboard(fakeSigner, {
        key: SWITCHBOARD_DID,
        address: PUBLISHER_ADDRESS.toUpperCase().replace("0X", "0x"),
      }),
    ).toThrow(/signed in with the publisher's own address/);
    expect(() =>
      assertPublisherIsNotSwitchboard(fakeSigner, { key: null, address: null }),
    ).toThrow(/cannot check/);
    expect(() =>
      assertPublisherIsNotSwitchboard(fakeSigner, {
        key: SWITCHBOARD_DID,
        address: null,
      }),
    ).not.toThrow();
  });
});

/** The Renown login `ph login` saves beside the key, for an invented publisher. */
const LOGIN = {
  address: PUBLISHER_ADDRESS,
  networkId: "eip155",
  chainId: 1,
  did: `did:pkh:eip155:1:${PUBLISHER_ADDRESS}`,
  credential: { expirationDate: "2030-01-01T00:00:00.000Z" },
};

/** The JSON an admin puts in GRANTS_PUBLISHER_KEY: the key and its login. */
async function publisherKeyWithLogin(user: Record<string, unknown> = LOGIN) {
  const publisher = await publisherIdentity();
  return {
    publisher,
    env: {
      GRANTS_PUBLISHER_KEY: JSON.stringify({
        keyPair: publisher.keyPair,
        user,
      }),
    },
  };
}

function claimsOf(jwt: string): Record<string, any> {
  return JSON.parse(
    Buffer.from(jwt.split(".")[1] ?? "", "base64url").toString(),
  ) as Record<string, any>;
}

describe("tokenFromPublisherKey", () => {
  const NOW = Date.UTC(2026, 11, 18, 12);

  it("makes the token `ph access-token` makes, signed with the publisher's key", async () => {
    const { publisher, env } = await publisherKeyWithLogin();
    const jwt = tokenFromPublisherKey(env, { now: NOW })!;
    const [header, payload, signature] = jwt.split(".");
    expect(JSON.parse(Buffer.from(header, "base64url").toString())).toEqual({
      alg: "ES256",
      typ: "JWT",
    });
    expect(claimsOf(jwt)).toEqual({
      exp: Math.floor(NOW / 1000) + 3600,
      vc: {
        "@context": ["https://www.w3.org/2018/credentials/v1"],
        type: ["VerifiableCredential"],
        credentialSubject: {
          chainId: 1,
          networkId: "eip155",
          address: PUBLISHER_ADDRESS,
        },
      },
      sub: publisher.did,
      iss: publisher.did,
    });
    const key = await crypto.subtle.importKey(
      "jwk",
      publisher.keyPair.publicKey,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    expect(
      await crypto.subtle.verify(
        { name: "ECDSA", hash: "SHA-256" },
        key,
        Buffer.from(signature, "base64url"),
        Buffer.from(`${header}.${payload}`),
      ),
    ).toBe(true);
    // The seed's own check reads it as a publisher's token.
    expect(tokenClaims(jwt, NOW).iss).toBe(publisher.did);
  });

  it("makes none without the variable or without the login, as for a key alone", async () => {
    const publisher = await publisherIdentity();
    expect(tokenFromPublisherKey({})).toBeNull();
    expect(tokenFromPublisherKey({ GRANTS_PUBLISHER_KEY: "  " })).toBeNull();
    expect(
      tokenFromPublisherKey({
        GRANTS_PUBLISHER_KEY: JSON.stringify({ keyPair: publisher.keyPair }),
      }),
    ).toBeNull();
  });

  it("refuses an expired login, and a login or key it can't use, without repeating the key", async () => {
    const expired = await publisherKeyWithLogin({
      ...LOGIN,
      credential: { expirationDate: "2026-12-01T00:00:00.000Z" },
    });
    expect(() => tokenFromPublisherKey(expired.env, { now: NOW })).toThrow(
      "The publisher's Renown login expired on 2026-12-01.",
    );
    const nameless = await publisherKeyWithLogin({ did: "did:pkh:x" });
    expect(() => tokenFromPublisherKey(nameless.env, { now: NOW })).toThrow(
      "names no address, network or chain",
    );
    expect(() =>
      tokenFromPublisherKey({
        GRANTS_PUBLISHER_KEY: JSON.stringify({ user: LOGIN }),
      }),
    ).toThrow("GRANTS_PUBLISHER_KEY holds no private key.");
    const secret = '{"keyPair": {"privateKey": {"d": "the-secret-part"';
    let message = "";
    try {
      tokenFromPublisherKey({ GRANTS_PUBLISHER_KEY: secret });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe("GRANTS_PUBLISHER_KEY is not valid JSON.");
    expect(message).not.toContain("the-secret-part");
  });

  it("writes nothing on a forced run with nothing new, as each start runs one", async () => {
    const { env } = await publisherKeyWithLogin();
    const sb = fakeSwitchboard();
    const options = {
      ...base(),
      env: { ...SIGNED, ...env },
      signed: true,
      force: true,
    };
    await seedWorkflows(options);
    const count = () =>
      [sb.executed, sb.secrets, sb.created, sb.deleted, sb.madeDrives].map(
        (list) => list.length,
      );
    const before = count();
    expect(before[0]).toBeGreaterThan(0);
    const again = await seedWorkflows(options);
    expect(again.outcome).toBe("exists");
    expect(again.createdWorkflows ?? []).toEqual([]);
    expect(count()).toEqual(before);
  });

  it("lets the seed run signed from GRANTS_PUBLISHER_KEY alone", async () => {
    const { publisher, env } = await publisherKeyWithLogin();
    const { executed, headers } = fakeSwitchboard();
    const result = await seedWorkflows({
      ...base(),
      env: { ...SIGNED, ...env },
      signed: true,
    });
    expect(result.outcome).toBe("created");
    expect(headers.length).toBeGreaterThan(0);
    for (const h of headers) {
      const bearer = h.authorization.replace(/^Bearer /, "");
      expect(claimsOf(bearer)).toMatchObject({
        iss: publisher.did,
        vc: { credentialSubject: { address: PUBLISHER_ADDRESS } },
      });
    }
    const actions = executed.flatMap((entry) => entry.actions);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) {
      expect(action.context?.signer).toMatchObject({
        user: { address: PUBLISHER_ADDRESS },
        app: { name: "ph-cli", key: publisher.did },
      });
    }
  });
});

describe("execute", () => {
  it("fails when a reducer rejects an action, which execute would report as success", async () => {
    fakeSwitchboard(existingDocs({ workflowKeys: [] }), {
      reject: (_id, action) =>
        action.type === "SET_CONFIG" ? "The config is wrong." : undefined,
    });
    await expect(
      execute(
        client("http://sb/graphql"),
        "conn-reactor",
        reactorConnectionOps(),
      ),
    ).rejects.toThrow("conn-reactor rejected SET_CONFIG: The config is wrong.");
  });

  it("fails when the job fails, as a policy denial does", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            data: {
              executeBatch: {
                jobs: [
                  {
                    key: "seed",
                    job: {
                      status: "FAILED",
                      result: null,
                      error: "not allowed",
                      errorName: "AuthorizationDeniedError",
                    },
                  },
                ],
              },
            },
          }),
        ),
      ),
    );
    await expect(
      execute(client("http://sb/graphql"), "doc-1", reactorConnectionOps()),
    ).rejects.toThrow(
      "doc-1 refused the seed's actions: AuthorizationDeniedError: not allowed",
    );
  });

  it("names the HTTP status when the answer is no GraphQL", async () => {
    vi.stubGlobal("fetch", () =>
      Promise.resolve(new Response("Unauthorized", { status: 401 })),
    );
    await expect(client("http://sb/graphql")("query { a }")).rejects.toThrow(
      "HTTP 401 from http://sb/graphql",
    );
  });
});

describe("seedWorkflows", () => {
  it("does nothing with sign-in on and no publisher, without open mode, or when disabled", async () => {
    const { executed, secrets } = fakeSwitchboard();
    const log = vi.fn();
    expect(
      (
        await seedWorkflows({
          ...base(),
          env: { ...OPEN, AUTH_ENABLED: "true" },
          log,
        })
      ).outcome,
    ).toBe("skipped");
    expect(logText(log)).toContain("GRANTS_PUBLISHER_TOKEN");
    expect((await seedWorkflows({ ...base(), env: {} })).outcome).toBe(
      "skipped",
    );
    expect(
      (
        await seedWorkflows({
          ...base(),
          env: { ...OPEN, GRANTS_SEED_WORKFLOWS: "off" },
        })
      ).outcome,
    ).toBe("skipped");
    expect(executed).toEqual([]);
    expect(secrets).toEqual([]);
  });

  it("signed, needs the app's address and refuses an expired token before any request", async () => {
    const { headers } = fakeSwitchboard();
    const log = vi.fn();
    const noApp = await seedWorkflows({
      ...base(),
      env: { AUTH_ENABLED: "true" },
      token: fakeToken,
      signer: fakeSigner,
      log,
    });
    expect(noApp.outcome).toBe("skipped");
    expect(logText(log)).toContain("GRANTS_APP_URL");
    await expect(
      seedWorkflows({
        ...base(),
        env: SIGNED,
        token: token({ iss: "did:key:x", exp: 1_000 }),
        signer: fakeSigner,
      }),
    ).rejects.toThrow(/expired/);
    expect(headers).toEqual([]);
  });

  it("publishes signed by the publisher, switched off, and signs every action it sends", async () => {
    const { executed, headers, doc, secrets } = fakeSwitchboard();
    const log = vi.fn();
    const result = await seedWorkflows({
      ...base(),
      env: { ...SIGNED, GRANTS_SMTP_HOST: "smtp.example" },
      token: fakeToken,
      signer: fakeSigner,
      log,
    });
    expect(result.outcome).toBe("created");
    expect(result.turnedOn).toBe(false);
    expect(result.createdWorkflows).toHaveLength(WORKFLOWS.length);
    expect(
      headers.every((h) => h.authorization === `Bearer ${fakeToken}`),
    ).toBe(true);
    const actions = executed.flatMap((entry) => entry.actions);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) {
      expect(action).toMatchObject({
        context: {
          signer: {
            user: {
              address: PUBLISHER_ADDRESS,
              networkId: "eip155",
              chainId: 1,
            },
            app: { name: "ph-cli", key: "did:key:zPublisher" },
          },
        },
      });
      expect(action.context?.signer?.signatures).toHaveLength(1);
    }
    for (const id of Object.values(result.workflows ?? {})) {
      expect(doc(id)?.state.global).toMatchObject({ status: "DISABLED" });
      expect(doc(id)?.state.global.published).toBeTruthy();
    }
    const config: unknown = doc(result.grantsConnectionId ?? "")?.state.global
      .config;
    expect(config).toMatchObject({ appUrl: "https://grants.example" });
    expect(config).not.toHaveProperty("vaultUrl");
    expect(config).not.toHaveProperty("mailFrom");
    expect(secrets[0]).toMatchObject({
      value: LOCAL_TOKEN,
      label: PLACEHOLDER_KEY_LABEL,
    });
    expect(logText(log)).toContain("switched off");
    expect(logText(log)).not.toContain("PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES");
  });

  it("switches signed workflows on when asked", async () => {
    const { doc } = fakeSwitchboard();
    const result = await seedWorkflows({
      ...base(),
      env: { ...SIGNED, GRANTS_SEED_TURN_ON: "1" },
      token: fakeToken,
      signer: fakeSigner,
    });
    expect(result.turnedOn).toBe(true);
    const draft = doc(result.workflows?.draft ?? "");
    expect(draft?.state.global.status).toBe("ENABLED");
  });

  it("signed without a mail server, makes Remind without its mail, and adds the mail once there is a server", async () => {
    const seeded = fakeSwitchboard();
    const log = vi.fn();
    const result = await seedWorkflows({
      ...base(),
      env: SIGNED,
      token: fakeToken,
      signer: fakeSigner,
      log,
    });
    expect(result.smtpConnectionId).toBeUndefined();
    expect(result.createdWorkflows).toHaveLength(WORKFLOWS.length);
    const remind = WORKFLOWS.find((plan) => plan.key === "remind")!;
    const id = result.workflows?.remind;
    expect(id).toBeDefined();
    const running = () =>
      (
        seeded.doc(id!)!.state.global as {
          published: { steps: { key: string }[]; variables: unknown };
        }
      ).published;
    // It still marks missed applications; it has nothing to send mail with.
    expect(running().steps.map((step) => step.key)).toEqual(["remind"]);
    expect(running().variables).toEqual([
      expect.objectContaining({
        value: planFingerprint(withoutMail(remind as never)),
      }),
    ]);
    expect(logText(log)).toContain("sends no mail");
    expect(logText(log)).toContain("GRANTS_SMTP_HOST");

    // A forced run with a mail server, as the log says, adds the mail steps.
    const later = await seedWorkflows({
      ...base(),
      force: true,
      env: { ...SIGNED, GRANTS_SMTP_HOST: "smtp.example" },
      token: fakeToken,
      signer: fakeSigner,
      log: vi.fn(),
    });
    expect(later.smtpConnectionId).toBeDefined();
    expect(later.rebuilt).toEqual(["remind"]);
    expect(running().steps.map((step) => step.key)).toEqual(
      remind.steps.map((step: { key: string }) => step.key),
    );
  });

  it("signs with an explicit token even where .env says open mode", async () => {
    const { executed, headers } = fakeSwitchboard();
    await seedWorkflows({
      ...base(),
      env: { ...OPEN, GRANTS_APP_URL: "https://grants.example" },
      signed: true,
      token: fakeToken,
      signer: fakeSigner,
    });
    expect(
      headers.every((h) => h.authorization === `Bearer ${fakeToken}`),
    ).toBe(true);
    expect(
      executed.every((e) => e.actions.every((a) => a.context?.signer)),
    ).toBe(true);
  });

  it("refuses to sign as the Switchboard itself and creates nothing", async () => {
    const { created } = fakeSwitchboard([], {
      identity: { key: "did:key:zPublisher", address: null },
    });
    await expect(
      seedWorkflows({
        ...base(),
        env: SIGNED,
        token: fakeToken,
        signer: fakeSigner,
      }),
    ).rejects.toThrow(/Switchboard's own/);
    expect(created).toEqual([]);
  });

  it("signs end to end with a real publisher key, checked against the Switchboard", async () => {
    const publisher = await publisherIdentity();
    const { executed } = fakeSwitchboard();
    const result = await seedWorkflows({
      ...base(),
      env: {
        ...SIGNED,
        GRANTS_PUBLISHER_TOKEN: publisher.token,
        GRANTS_PUBLISHER_KEYPAIR: publisher.keypairPath,
      },
    });
    expect(result.outcome).toBe("created");
    expect(executed[0].actions[0].context?.signer?.app?.key).toBe(
      publisher.did,
    );
  });

  it.each([true, false])(
    "aborts before writing if a drive entry is unreadable (force %s)",
    async (force) => {
      for (const unreadable of ["wf-draft", "conn-grants"]) {
        const { executed, secrets } = fakeSwitchboard(existingDocs(), {
          unreadable,
        });
        await expect(
          seedWorkflows({ ...base(), env: OPEN, force }),
        ).rejects.toThrow(new RegExp("Cannot read .*" + unreadable));
        expect(executed).toEqual([]);
        expect(secrets).toEqual([]);
      }
    },
  );

  it("creates three connections and publishes all 15 workflows, switched on, in order", async () => {
    const { executed, secrets, doc } = fakeSwitchboard();
    const log = vi.fn();
    const result = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(result.outcome).toBe("created");
    expect(result.createdWorkflows).toEqual(WORKFLOWS.map((plan) => plan.key));
    expect(Object.keys(result.workflows ?? {})).toHaveLength(15);

    expect(secrets).toEqual([
      {
        value: LOCAL_TOKEN,
        label: PLACEHOLDER_KEY_LABEL,
        documentId: result.grantsConnectionId,
      },
    ]);

    const grantsOps = executed.find(
      (e) => e.id === result.grantsConnectionId,
    )!.actions;
    expect(grantsOps.map((action) => action.type)).toEqual([
      "SET_CONNECTION_NAME",
      "SET_CONNECTOR",
      "SET_CONFIG",
      "SET_SECRET_REF",
    ]);
    expect(grantsOps[2].input.config).not.toHaveProperty("vaultUrl");
    expect(grantsOps[2].input.config).toMatchObject({
      modelEndpoint: DEFAULT_MODEL_ENDPOINT,
      mailFrom: DEFAULT_MAIL_FROM,
      appUrl: "http://localhost:2179",
    });
    expect(grantsOps[3].input).toMatchObject({
      name: "modelKey",
      ref: "secret://v1:1",
    });

    const smtpOps = executed.find(
      (e) => e.id === result.smtpConnectionId,
    )!.actions;
    expect(smtpOps[2].input.config).toEqual({
      host: DEFAULT_SMTP_HOST,
      port: DEFAULT_SMTP_PORT,
      TLS: false,
    });

    for (const [key, id] of Object.entries(result.workflows ?? {})) {
      const actions = executed.find((e) => e.id === id)!.actions;
      expect(actions[0], key).toMatchObject({
        type: "SET_WORKFLOW_NAME",
        input: { name: WORKFLOWS.find((plan) => plan.key === key)!.name },
      });
      expect(actions.at(-1)).toMatchObject({
        type: "SET_WORKFLOW_STATUS",
        input: { status: "ENABLED" },
      });
      expect(doc(id)?.state.global.status).toBe("ENABLED");
      const times = actions.map((action) => Date.parse(action.timestampUtcMs));
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(new Set(times).size).toBe(times.length);
    }

    const remindActions = executed.find(
      (e) => e.id === result.workflows?.remind,
    )!.actions;
    expect(
      remindActions.some(
        (action) =>
          action.type === "ADD_STEP" &&
          action.input.pieceName === PIECES.smtp &&
          action.input.connectionId === result.smtpConnectionId,
      ),
    ).toBe(true);
    const text = logText(log);
    expect(text).toContain("OpenRouter API key");
    expect(text).toContain("SMTP");
    expect(text).toContain("Erasure key");
    expect(text).toContain("PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES");
  });

  it("checks the connections it makes, so their status says what is missing", async () => {
    const { checks } = fakeSwitchboard();
    const result = await seedWorkflows({ ...base(), env: OPEN });
    expect(checks).toEqual([
      result.grantsConnectionId,
      result.reactorConnectionId,
      result.smtpConnectionId,
    ]);
    // The grants piece refuses the placeholder the seed stores.
    expect(problemWith({ ...CHECKED, modelKey: LOCAL_TOKEN })).toBe(
      MODEL_KEY_MISSING,
    );

    const again = fakeSwitchboard(existingDocs());
    await seedWorkflows({ ...base(), env: OPEN });
    expect(again.checks).toEqual([]);
  });

  it("never takes keys from the environment", async () => {
    const { secrets, executed } = fakeSwitchboard();
    await seedWorkflows({
      ...base(),
      env: {
        ...OPEN,
        GRANTS_MODEL_KEY: "sk-or-test",
        GRANTS_VAULT_KEY: "vault-test",
        GRANTS_SMTP_PASSWORD: "smtp-test",
        GRANTS_ERASURE_KEY: "erase-test",
      },
    });
    expect(secrets.map((secret) => secret.value)).toEqual([LOCAL_TOKEN]);
    for (const value of [
      "sk-or-test",
      "vault-test",
      "smtp-test",
      "erase-test",
    ]) {
      expect(JSON.stringify(executed)).not.toContain(value);
    }
  });

  it("names an erasure address only in a hint, never in the connection", async () => {
    const { executed } = fakeSwitchboard();
    const log = vi.fn();
    await seedWorkflows({
      ...base(),
      env: { ...OPEN, GRANTS_ERASURE_URL: "http://localhost:7179/graphql" },
      log,
    });
    expect(JSON.stringify(executed)).not.toContain("erasureUrl");
    expect(logText(log)).toContain("(http://localhost:7179/graphql)");
  });

  it("gives no egress warning when the runtime may reach loopback", async () => {
    fakeSwitchboard();
    const log = vi.fn();
    await seedWorkflows({
      ...base(),
      env: {
        ...OPEN,
        PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES: "127.0.0.1/32,::1/128",
      },
      log,
    });
    expect(logText(log)).not.toContain("PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES");
  });

  it("creates nothing when the Switchboard runs no workflows", async () => {
    const { created, executed } = fakeSwitchboard([], { runtime: false });
    const log = vi.fn();
    const result = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(result.outcome).toBe("skipped");
    expect(created).toEqual([]);
    expect(executed).toEqual([]);
    expect(logText(log)).toContain("PH_WORKFLOWS_ENABLED");
  });

  it("waits for a workflow runtime that adds its GraphQL just after the rest", async () => {
    const { created } = fakeSwitchboard([], { runtimeLateBy: 1 });
    const log = vi.fn();
    const result = await seedWorkflows({
      ...base(),
      env: OPEN,
      waitMs: 5_000,
      log,
    });
    expect(result.outcome).toBe("created");
    expect(created.length).toBeGreaterThan(0);
    expect(logText(log)).not.toContain("PH_WORKFLOWS_ENABLED");
  });

  it("creates nothing while a piece every workflow needs is missing", async () => {
    const withoutGrants = { ...versions, [PIECES.grants]: undefined };
    const { created } = fakeSwitchboard([], { pieceVersions: withoutGrants });
    const log = vi.fn();
    const result = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(result.outcome).toBe("skipped");
    expect(created).toEqual([]);
    expect(logText(log)).toContain(PIECES.grants);
  });

  it("stops at a rejected action instead of recording success", async () => {
    fakeSwitchboard([], {
      reject: (_id, action) =>
        action.type === "ADD_EDGE" ? "No such step." : undefined,
    });
    await expect(seedWorkflows({ ...base(), env: OPEN })).rejects.toThrow(
      /rejected ADD_EDGE: No such step\./,
    );
  });

  it("fails when a workflow reads back unpublished or not switched on", async () => {
    fakeSwitchboard([], {
      lose: (_id, action) => action.type === "SET_WORKFLOW_STATUS",
    });
    await expect(seedWorkflows({ ...base(), env: OPEN })).rejects.toThrow(
      /is not published and ENABLED after the seed wrote it/,
    );
  });

  it("fills the empty documents an earlier run created and named, instead of making new ones", async () => {
    const plan = WORKFLOWS[0];
    const { created } = fakeSwitchboard([
      {
        id: "half-grants",
        documentType: "powerhouse/connection",
        nodeName: "Grants",
        state: { global: { name: "", connectorId: null, secretRefs: [] } },
      },
      {
        id: "half-workflow",
        documentType: "powerhouse/workflow",
        nodeName: plan.name,
        state: {
          global: {
            name: "",
            steps: [],
            trigger: null,
            status: "DRAFT",
            published: null,
          },
        },
      },
    ]);
    const result = await seedWorkflows({ ...base(), env: OPEN });
    expect(result.grantsConnectionId).toBe("half-grants");
    expect(result.workflows?.[plan.key]).toBe("half-workflow");
    expect(created).toHaveLength(2 + WORKFLOWS.length - 1);
  });

  it("seeds the Workflow Studio drive a person names, by option or setting", async () => {
    const asked: string[] = [];
    const one = fakeSwitchboard([], {
      onDriveRead: () => asked.push("read"),
    });
    const named = await seedWorkflows({
      ...base(),
      env: { ...OPEN, GRANTS_WORKFLOWS_DRIVE: "workflows-1" },
      log: vi.fn(),
    });
    expect(named.workflowsDriveId).toBe("workflows-1");
    expect(one.created.length).toBeGreaterThan(0);
    await expect(
      seedWorkflows({
        ...base(),
        env: OPEN,
        drive: "studio",
        waitMs: 0,
        log: vi.fn(),
      }),
    ).rejects.toThrow('no "studio" drive');
    expect(asked.length).toBeGreaterThan(0);
  });

  it("finds the Workflow Studio drive by its editor, whatever its slug", async () => {
    const studio = {
      id: "workflows-1",
      slug: "team-workflows",
      name: "Team workflows",
      preferredEditor: "workflow-studio",
    };
    const { madeDrives, created } = fakeSwitchboard([], {
      drives: [
        {
          id: "vault",
          slug: "vault",
          name: "Vault",
          preferredEditor: "knowledge-vault",
        },
        {
          id: "grants",
          slug: "grants",
          name: "Grants",
          preferredEditor: "grant-management",
        },
        studio,
      ],
    });
    const result = await seedWorkflows({ ...base(), env: OPEN, log: vi.fn() });
    expect(result.workflowsDriveId).toBe("workflows-1");
    expect(created.length).toBeGreaterThan(0);
    expect(madeDrives).toEqual([]);
  });

  it("makes a Workflow Studio drive only when run by hand and there is none", async () => {
    const plugin = fakeSwitchboard([], { drives: [] });
    await expect(
      seedWorkflows({ ...base(), env: OPEN, waitMs: 0, log: vi.fn() }),
    ).rejects.toThrow("no Workflow Studio drive");
    expect(plugin.madeDrives).toEqual([]);

    const byHand = fakeSwitchboard([], { drives: [] });
    const log = vi.fn();
    const result = await seedWorkflows({
      ...base(),
      env: OPEN,
      waitMs: 0,
      createDrive: true,
      log,
    });
    expect(byHand.madeDrives).toEqual([
      { name: NEW_STUDIO.name, slug: NEW_STUDIO.slug },
    ]);
    expect(result.workflowsDriveId).toBe("workflows-1");
    expect(byHand.created.length).toBeGreaterThan(0);
    expect(log).toHaveBeenCalledWith(expect.stringContaining(NEW_STUDIO.name));
  });

  it("of several Workflow Studio drives, uses the one with Grant workflows, else asks", async () => {
    const studios = [
      {
        id: "workflows-1",
        slug: "workflows",
        name: "Workflows",
        preferredEditor: "workflow-studio",
      },
      {
        id: "other-studio",
        slug: "other",
        name: "Other",
        preferredEditor: "workflow-studio",
      },
    ];
    const empty = fakeSwitchboard([], {
      drives: studios.map((d) => ({ ...d })),
    });
    await expect(
      seedWorkflows({ ...base(), env: OPEN, log: vi.fn() }),
    ).rejects.toThrow(/2 Workflow Studio drives.*none holds.*--drive/);
    expect(empty.created).toEqual([]);

    const seeded = fakeSwitchboard(existingDocs(), {
      drives: studios.map((d) => ({ ...d })),
    });
    const result = await seedWorkflows({ ...base(), env: OPEN, log: vi.fn() });
    expect(result.workflowsDriveId).toBe("workflows-1");
    expect(seeded.madeDrives).toEqual([]);
  });

  it("leaves existing connections and workflows alone", async () => {
    const { executed, secrets } = fakeSwitchboard(existingDocs());
    const log = vi.fn();
    const result = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(result.outcome).toBe("exists");
    expect(result.grantsConnectionId).toBe("conn-grants");
    expect(result.reactorConnectionId).toBe("conn-reactor");
    expect(result.smtpConnectionId).toBe("conn-smtp");
    expect(result.workflows?.draft).toBe("wf-draft");
    expect(result.createdWorkflows).toEqual([]);
    expect(executed).toEqual([]);
    expect(secrets).toEqual([]);
    expect(log).not.toHaveBeenCalled();
  });

  describe("the schedule workflows the morning one replaced", () => {
    const schedule = {
      mode: "cron",
      cron: "0 6 * * *",
      timezone: "Europe/Berlin",
    };
    const oldOne = (id: string, name: string, jobs: string[]): Doc => ({
      id,
      documentType: "powerhouse/workflow",
      state: {
        global: {
          name,
          status: "ENABLED",
          published: { publishedAt: "2026-12-01T00:00:00.000Z" },
          trigger: {
            triggerName: "schedule",
            pieceName: PIECES.core,
            config: schedule,
          },
          steps: jobs.map((actionName, index) => ({
            id: `${id}-${index}`,
            actionName,
            pieceName: PIECES.grants,
            pieceVersion: versions[PIECES.grants],
          })),
        },
      },
    });
    const old = () => [
      oldOne("old-watch", "Grants: watch", [
        "watch-sources",
        "watch-source",
        "watch-open-calls",
      ]),
      oldOne("old-suggest", "Grants: suggest", ["suggest"]),
      oldOne("old-results", "Grants: results", ["results"]),
      oldOne("old-clean-up", "Grants: clean up", ["clean-up"]),
    ];
    const everyButMorning = WORKFLOWS.map((plan) => plan.key).filter(
      (key) => key !== "morning",
    );
    const switchedOff = (executed: Array<{ id: string; actions: Action[] }>) =>
      executed
        .filter((entry) =>
          entry.actions.some(
            (action) =>
              action.type === "SET_WORKFLOW_STATUS" &&
              action.input.status === "DISABLED" &&
              entry.actions.length === 1,
          ),
        )
        .map((entry) => entry.id);

    it("keeps them on while there is no morning workflow, which they stand in for", async () => {
      const before = fakeSwitchboard([
        ...existingDocs({ workflowKeys: everyButMorning }),
        ...old(),
      ]);
      const kept = await seedWorkflows({ ...base(), env: OPEN, log: vi.fn() });
      expect(kept.retired).toEqual([]);
      expect(switchedOff(before.executed)).toEqual([]);
      expect(before.deleted).toEqual([]);
    });

    it("creates the morning one switched on when they were on, and switches them off, signed, in the same run", async () => {
      const upgrade = fakeSwitchboard([
        ...existingDocs({ workflowKeys: everyButMorning }),
        ...old(),
      ]);
      const log = vi.fn();
      const result = await seedWorkflows({
        ...base(),
        env: { ...SIGNED, GRANTS_SMTP_HOST: "smtp.example" },
        token: fakeToken,
        signer: fakeSigner,
        force: true,
        log,
      });
      expect(result.createdWorkflows).toEqual(["morning"]);
      // A signed seed creates workflows off, but this one takes over jobs that ran.
      expect(
        upgrade.doc(result.workflows?.morning ?? "")?.state.global.status,
      ).toBe("ENABLED");
      expect(switchedOff(upgrade.executed)).toEqual([
        "old-watch",
        "old-suggest",
        "old-results",
        "old-clean-up",
      ]);
      for (const id of switchedOff(upgrade.executed)) {
        expect(upgrade.doc(id)?.state.global.status).toBe("DISABLED");
        const [action] = upgrade.executed.find((e) => e.id === id)!.actions;
        expect(action.context?.signer?.signatures).toHaveLength(1);
      }
      // Kept, with their runs, for an admin to delete.
      expect(upgrade.deleted).toEqual([]);
      expect(result.retired).toEqual([
        "Grants: watch",
        "Grants: suggest",
        "Grants: results",
        "Grants: clean up",
      ]);
      expect(logText(log)).toContain("so no job runs twice");
    });

    it("creates the morning one switched off, and leaves them, when they were all off", async () => {
      const docs = old();
      for (const each of docs) each.state.global.status = "DISABLED";
      const upgrade = fakeSwitchboard([
        ...existingDocs({ workflowKeys: everyButMorning }),
        ...docs,
      ]);
      const result = await seedWorkflows({
        ...base(),
        env: { ...SIGNED, GRANTS_SMTP_HOST: "smtp.example" },
        token: fakeToken,
        signer: fakeSigner,
        force: true,
        log: vi.fn(),
      });
      expect(result.createdWorkflows).toEqual(["morning"]);
      expect(
        upgrade.doc(result.workflows?.morning ?? "")?.state.global.status,
      ).toBe("DISABLED");
      expect(switchedOff(upgrade.executed)).toEqual([]);
    });

    it("switches off one that was switched on again, and leaves switched-off ones alone", async () => {
      const docs = old();
      docs[2].state.global.status = "DISABLED";
      const later = fakeSwitchboard([...existingDocs(), ...docs]);
      const result = await seedWorkflows({
        ...base(),
        env: OPEN,
        log: vi.fn(),
      });
      expect(switchedOff(later.executed)).toEqual([
        "old-watch",
        "old-suggest",
        "old-clean-up",
      ]);
      expect(result.retired).toHaveLength(3);
    });
  });

  it("rebuilds a workflow built from an older plan: its draft first, then a publish, signed", async () => {
    const docs = existingDocs().map((doc) =>
      doc.id === "wf-morning"
        ? workflowDocs(["morning"], {}, versions[PIECES.grants], null)[0]
        : doc,
    );
    const seeded = fakeSwitchboard(docs);
    const log = vi.fn();
    const result = await seedWorkflows({
      ...base(),
      env: { ...SIGNED, GRANTS_SMTP_HOST: "smtp.example" },
      token: fakeToken,
      signer: fakeSigner,
      log,
    });
    expect(result.rebuilt).toEqual(["morning"]);
    expect(result.repinned).toEqual([]);
    const sent = seeded.executed.filter((entry) => entry.id === "wf-morning");
    expect(sent).toHaveLength(2);
    const [draft, publish] = sent;
    expect(draft.actions.map((action) => action.type)).not.toContain(
      "PUBLISH_WORKFLOW",
    );
    expect(draft.actions.at(-1)).toMatchObject({
      type: "SET_VARIABLE",
      input: { key: PLAN_VARIABLE },
    });
    expect(publish.actions.map((action) => action.type)).toEqual([
      "PUBLISH_WORKFLOW",
    ]);
    for (const action of [...draft.actions, ...publish.actions]) {
      expect(action.context?.signer?.signatures).toHaveLength(1);
    }
    const morning = WORKFLOWS.find((plan) => plan.key === "morning")!;
    const global = seeded.doc("wf-morning")!.state.global as {
      status: string;
      published: { steps: { key: string }[]; variables: unknown };
    };
    // What runs now has the note step and the plan's fingerprint; the status stays.
    expect(global.status).toBe("ENABLED");
    expect(
      global.published.steps.map((step: { key: string }) => step.key),
    ).toEqual(morning.steps.map((step: { key: string }) => step.key));
    expect(global.published.variables).toEqual([
      expect.objectContaining({ value: planFingerprint(morning as never) }),
    ]);
    expect(logText(log)).toContain("rebuilt 1 workflow(s)");

    // Once rebuilt, the next run leaves it alone.
    const again = await seedWorkflows({
      ...base(),
      env: { ...SIGNED, GRANTS_SMTP_HOST: "smtp.example" },
      token: fakeToken,
      signer: fakeSigner,
      log: vi.fn(),
    });
    expect(again.rebuilt).toEqual([]);
  });

  it("puts the draft back when a rebuild is refused, and goes on with the others", async () => {
    const docs = existingDocs().map((doc) =>
      doc.id === "wf-morning" || doc.id === "wf-draft"
        ? workflowDocs(
            [doc.id.slice(3)],
            {},
            versions[PIECES.grants],
            "plan-older",
          )[0]
        : doc,
    );
    const seeded = fakeSwitchboard(docs, {
      reject: (id, action) =>
        id === "wf-draft" && action.type === "SET_POLICY"
          ? "Policy refused"
          : undefined,
    });
    const log = vi.fn();
    const result = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(result.failed).toEqual(["draft"]);
    expect(result.rebuilt).toEqual(["morning"]);
    const draftSent = seeded.executed
      .filter((entry) => entry.id === "wf-draft")
      .map((entry) => entry.actions.map((action) => action.type).at(-1));
    // Never published half-built; the draft goes back to what runs.
    expect(draftSent).toEqual(["SET_VARIABLE", "REVERT_TO_PUBLISHED"]);
    expect(logText(log)).toContain('could not rebuild "Grants: draft"');
  });

  it("puts the draft back when the publish of a rebuild is refused", async () => {
    const docs = existingDocs().map((doc) =>
      doc.id === "wf-remind"
        ? workflowDocs(["remind"], {}, versions[PIECES.grants], null)[0]
        : doc,
    );
    const seeded = fakeSwitchboard(docs, {
      reject: (id, action) =>
        id === "wf-remind" && action.type === "PUBLISH_WORKFLOW"
          ? "Workflow is not valid"
          : undefined,
    });
    const log = vi.fn();
    const result = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(result.failed).toEqual(["remind"]);
    expect(
      seeded.executed
        .filter((entry) => entry.id === "wf-remind")
        .map((entry) => entry.actions.map((action) => action.type).at(-1)),
    ).toEqual(["SET_VARIABLE", "PUBLISH_WORKFLOW", "REVERT_TO_PUBLISHED"]);
    // What runs is still the old one, with no fingerprint: the next run tries again.
    expect(seeded.doc("wf-remind")?.state.global.variables).toEqual([]);
    expect(logText(log)).toContain('could not publish "Grants: remind"');
  });

  it("moves and rebuilds nothing onto a grants piece that lacks one of the jobs, and says so", async () => {
    const docs = existingDocs().map((doc) =>
      doc.id === "wf-draft"
        ? workflowDocs(["draft"], {}, "0.0.0")[0]
        : doc.id === "wf-morning"
          ? workflowDocs(["morning"], {}, versions[PIECES.grants], null)[0]
          : doc,
    );
    const seeded = fakeSwitchboard(docs, {
      grantsActions: PLANNED_JOBS.filter(
        (name) => name !== "draft" && name !== "suggest",
      ),
    });
    const log = vi.fn();
    const result = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(result.repinned).toEqual([]);
    expect(result.rebuilt).toEqual([]);
    expect(result.held?.toSorted()).toEqual(["draft", "morning"]);
    expect(seeded.executed.map((entry) => entry.id)).toEqual([]);
    expect(logText(log)).toContain("has no draft");
    expect(logText(log)).toContain("has no suggest");
  });

  it("checks a connection again until a check passes, and the Grants one when its key changed after its last check", async () => {
    const unchecked = existingDocs().map((doc) =>
      doc.id === "conn-reactor"
        ? {
            ...doc,
            state: {
              global: { ...doc.state.global, status: "UNCONFIGURED" },
            },
          }
        : doc,
    );
    const first = fakeSwitchboard(unchecked);
    await seedWorkflows({ ...base(), env: OPEN, log: vi.fn() });
    expect(first.checks).toEqual(["conn-reactor"]);

    for (const [updatedAt, checked] of [
      ["2026-12-02T09:00:00.000Z", ["conn-grants"]],
      ["2026-11-30T09:00:00.000Z", []],
    ] as const) {
      const pasted = fakeSwitchboard(existingDocs(), {
        secretRecords: {
          "secret://real": {
            label: "OpenRouter API key",
            version: 2,
            updatedAt,
          },
        },
      });
      await seedWorkflows({ ...base(), env: OPEN, log: vi.fn() });
      expect(pasted.checks, updatedAt).toEqual(checked);
    }
  });

  it("refuses to write unsigned anywhere but this machine, and warns there when the Switchboard checks permissions", async () => {
    const unsigned = (graphqlUrl: string) =>
      seedWorkflows({
        ...base(),
        graphqlUrl,
        env: SIGNED,
        token: fakeToken,
        signed: true,
        unsigned: true,
        log: vi.fn(),
      });
    const elsewhere = fakeSwitchboard(existingDocs());
    await expect(unsigned("https://sb.example/graphql")).rejects.toThrow(
      "isn't this machine",
    );
    expect(elsewhere.headers).toEqual([]);

    for (const [authEnforcement, says] of [
      [true, "checks document permissions"],
      [null, "didn't say"],
    ] as const) {
      fakeSwitchboard(existingDocs(), { authEnforcement });
      const log = vi.fn();
      const result = await seedWorkflows({
        ...base(),
        graphqlUrl: "http://127.0.0.1:7179/graphql",
        env: SIGNED,
        token: fakeToken,
        signed: true,
        unsigned: true,
        log,
      });
      expect(result.outcome).toBe("exists");
      expect(log).toHaveBeenCalledWith(expect.stringContaining(says));
    }

    const local = fakeSwitchboard(existingDocs());
    const log = vi.fn();
    const result = await seedWorkflows({
      ...base(),
      graphqlUrl: "http://[::1]:7179/graphql",
      env: SIGNED,
      token: fakeToken,
      signed: true,
      unsigned: true,
      log,
    });
    expect(result.outcome).toBe("exists");
    expect(local.executed).toEqual([]);
    expect(log).not.toHaveBeenCalledWith(
      expect.stringContaining("Writing unsigned"),
    );
  });

  it("moves workflows made by an older version onto the grants piece the server holds", async () => {
    const docs = existingDocs().map((doc) =>
      doc.id === "wf-draft" ? workflowDocs(["draft"], {}, "0.0.0")[0] : doc,
    );
    const { executed } = fakeSwitchboard(docs);
    const log = vi.fn();
    const result = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(result.repinned).toEqual(["draft"]);
    expect(executed.map((each) => each.id)).toEqual(["wf-draft"]);
    expect(executed[0]?.actions.map((action) => action.type)).toEqual([
      ...Array.from(
        WORKFLOWS.find((plan) => plan.key === "draft")!.steps.filter(
          (step) => step.piece === "grants",
        ),
        () => "UPDATE_STEP",
      ),
      "PUBLISH_WORKFLOW",
    ]);
    expect(logText(log)).toContain(`(grants ${versions[PIECES.grants]}`);
  });

  it("publishes again, as the publisher, a workflow someone else published last", async () => {
    const decider = "0x2222222222222222222222222222222222222222";
    const docs = existingDocs().map((doc) =>
      doc.documentType === "powerhouse/workflow"
        ? {
            ...doc,
            publishedBy:
              doc.id === "wf-draft"
                ? [PUBLISHER_ADDRESS.toUpperCase(), decider]
                : doc.id === "wf-review"
                  ? [PUBLISHER_ADDRESS, null]
                  : [PUBLISHER_ADDRESS.replace("0x", "0X")],
          }
        : doc,
    );
    const seeded = fakeSwitchboard(docs);
    const log = vi.fn();
    const result = await seedWorkflows({
      ...base(),
      env: { ...SIGNED, GRANTS_SMTP_HOST: "smtp.example" },
      token: fakeToken,
      signer: fakeSigner,
      log,
    });
    expect([...(result.republished ?? [])].sort()).toEqual(["draft", "review"]);
    expect(result.repinned).toEqual([]);
    const sent = seeded.executed.filter(
      (entry) => entry.id === "wf-draft" || entry.id === "wf-review",
    );
    expect(sent.map((entry) => entry.actions.map((a) => a.type))).toEqual([
      ["PUBLISH_WORKFLOW"],
      ["PUBLISH_WORKFLOW"],
    ]);
    for (const entry of sent) {
      expect(entry.actions[0]?.context?.signer?.user?.address).toBe(
        PUBLISHER_ADDRESS,
      );
    }
    expect(seeded.doc("wf-draft")?.publishedBy?.at(-1)).toBe(PUBLISHER_ADDRESS);
    expect(
      seeded.executed.some(
        (entry) =>
          entry.id !== "wf-draft" &&
          entry.id !== "wf-review" &&
          entry.actions.some((a) => a.type === "PUBLISH_WORKFLOW"),
      ),
    ).toBe(false);
    expect(logText(log)).toContain(
      "published 2 workflow(s) again as the workflow publisher",
    );
  });

  it("never publishes again unsigned, nor when the Switchboard can't say who published", async () => {
    const decider = "0x2222222222222222222222222222222222222222";
    const byDecider = () =>
      existingDocs().map((doc) =>
        doc.documentType === "powerhouse/workflow"
          ? { ...doc, publishedBy: [decider] }
          : doc,
      );
    const open = fakeSwitchboard(byDecider());
    const unsigned = await seedWorkflows({
      ...base(),
      env: OPEN,
      log: vi.fn(),
    });
    expect(unsigned.republished).toEqual([]);
    expect(open.executed).toEqual([]);

    const blind = fakeSwitchboard(byDecider(), { operationsFail: true });
    const signed = await seedWorkflows({
      ...base(),
      env: { ...SIGNED, GRANTS_SMTP_HOST: "smtp.example" },
      token: fakeToken,
      signer: fakeSigner,
      log: vi.fn(),
    });
    expect(signed.republished).toEqual([]);
    expect(
      blind.executed.some((entry) =>
        entry.actions.some((a) => a.type === "PUBLISH_WORKFLOW"),
      ),
    ).toBe(false);
  });

  it("keeps saying where to paste the key while the key is the placeholder", async () => {
    const records = {
      "secret://placeholder": { label: PLACEHOLDER_KEY_LABEL, version: 1 },
      "secret://rotated": { label: PLACEHOLDER_KEY_LABEL, version: 2 },
    };
    for (const [ref, hint] of [
      ["secret://placeholder", true],
      ["secret://rotated", false],
      ["secret://real", false],
    ] as const) {
      const { checks } = fakeSwitchboard(existingDocs({ modelKeyRef: ref }), {
        secretRecords: records,
      });
      const log = vi.fn();
      await seedWorkflows({ ...base(), env: OPEN, log });
      expect(logText(log).includes("OpenRouter API key"), ref).toBe(hint);
      // Checked again while it is the placeholder, so its status says so.
      expect(checks, ref).toEqual(hint ? ["conn-grants"] : []);
    }
    fakeSwitchboard(existingDocs({ modelKey: false }));
    const log = vi.fn();
    await seedWorkflows({ ...base(), env: OPEN, log });
    expect(logText(log)).toContain("OpenRouter API key");
  });

  it("reuses handmade connections and creates the workflows when the drive has none", async () => {
    const { executed, secrets } = fakeSwitchboard(
      existingDocs({ workflowKeys: [] }),
    );
    const result = await seedWorkflows({ ...base(), env: OPEN });
    expect(result.outcome).toBe("created");
    expect(result.createdWorkflows).toHaveLength(15);
    expect(result.grantsConnectionId).toBe("conn-grants");
    expect(secrets).toEqual([]);
    expect(executed.some((e) => e.id.startsWith("conn-"))).toBe(false);
    const draft = executed.find(
      (e) => e.id === result.workflows?.draft,
    )!.actions;
    expect(JSON.stringify(draft)).toContain('"connectionId":"conn-grants"');
    expect(JSON.stringify(draft)).toContain(
      '"reactorConnectionId":"conn-reactor"',
    );
    const remind = executed.find(
      (e) => e.id === result.workflows?.remind,
    )!.actions;
    expect(JSON.stringify(remind)).toContain('"connectionId":"conn-smtp"');
  });

  it("recognises a renamed workflow by its shape instead of duplicating it", async () => {
    const plan = WORKFLOWS.find((each) => each.key === "draft")!;
    const { executed } = fakeSwitchboard(
      existingDocs({ workflowNames: { [plan.key]: "Renamed by hand" } }),
    );
    const result = await seedWorkflows({ ...base(), env: OPEN });
    expect(result.outcome).toBe("exists");
    expect(executed).toEqual([]);
    expect(result.workflows?.[plan.key]).toBe(`wf-${plan.key}`);
  });

  it("offers new workflows once using the pins before the upgrade", async () => {
    const oldKeys = WORKFLOWS.filter((plan) => !plan.since).map(
      (plan) => plan.key,
    );
    const connections = existingDocs({ workflowKeys: [] });
    const options = {
      pieceVersions: { ...versions, [PIECES.grants]: "0.0.10" },
    };
    fakeSwitchboard(
      [...connections, ...workflowDocs(oldKeys, {}, "0.0.8")],
      options,
    );
    const log = vi.fn();
    const upgraded = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(upgraded.createdWorkflows).toEqual([
      "company-profile",
      "match-on-call",
      "match-on-request",
      "match-on-reading",
    ]);
    expect(logText(log)).toContain(
      "[grants-workflows] created Grants: match, when asked, new in 0.0.9",
    );
    for (const pin of ["0.0.9", "0.0.10"]) {
      fakeSwitchboard(
        [...connections, ...workflowDocs(oldKeys, {}, pin)],
        options,
      );
      const next = await seedWorkflows({ ...base(), env: OPEN, log });
      expect(next.createdWorkflows ?? []).toEqual(
        pin === "0.0.9"
          ? ["company-profile", "match-on-reading"]
          : ["company-profile"],
      );
      expect(next.missing).toContain('"Grants: match, when asked"');
    }
    fakeSwitchboard(
      [
        ...connections,
        ...workflowDocs(oldKeys, {}, "0.0.8"),
        ...workflowDocs(["match-on-call"], {}, "0.0.9"),
      ],
      options,
    );
    expect(
      (await seedWorkflows({ ...base(), env: OPEN, log })).missing,
    ).toContain('"Grants: match, when asked"');
  });

  it("does not bring back a deleted workflow while others exist, unless forced", async () => {
    const keys = WORKFLOWS.map((plan) => plan.key).filter(
      (key) => key !== "review",
    );
    const { executed } = fakeSwitchboard(existingDocs({ workflowKeys: keys }));
    const log = vi.fn();
    const blocked = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(blocked.outcome).toBe("exists");
    expect(blocked.missing).toEqual(['"Grants: review"']);
    expect(executed).toEqual([]);
    expect(logText(log)).toContain("--force");

    const forced = await seedWorkflows({ ...base(), env: OPEN, force: true });
    expect(forced.outcome).toBe("created");
    expect(forced.createdWorkflows).toEqual(["review"]);
  });

  it("does not bring back a deleted connection while workflows exist, and says what --force leaves to relink", async () => {
    const docs = existingDocs().filter((doc) => doc.id !== "conn-grants");
    fakeSwitchboard(docs);
    const log = vi.fn();
    const blocked = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(blocked.grantsConnectionId).toBeUndefined();
    expect(blocked.missing).toEqual(["The Grants connection"]);

    const relink = vi.fn();
    const forced = await seedWorkflows({
      ...base(),
      env: OPEN,
      force: true,
      log: relink,
    });
    expect(forced.grantsConnectionId).toMatch(/^new-/);
    expect(logText(relink)).toContain("still name the deleted one");
  });

  it("backs off when another Switchboard seeds the drive at the same time", async () => {
    const { created } = fakeSwitchboard([], {
      onDriveRead: (count, addNode) => {
        if (count === 1) {
          addNode({
            id: "other-replica",
            documentType: "powerhouse/connection",
            nodeName: "Grants",
            state: { global: { name: "", connectorId: null, secretRefs: [] } },
          });
        }
      },
    });
    const log = vi.fn();
    const result = await seedWorkflows({
      ...base(),
      env: OPEN,
      jitterMs: 1,
      log,
    });
    expect(result.outcome).toBe("skipped");
    expect(created).toEqual([]);
    expect(logText(log)).toContain("another one is seeding");
  });

  it("skips Remind when the SMTP piece is not available yet, and creates the rest", async () => {
    const withoutSmtp = { ...versions, [PIECES.smtp]: undefined };
    const { executed } = fakeSwitchboard([], { pieceVersions: withoutSmtp });
    const log = vi.fn();
    const result = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(result.outcome).toBe("created");
    expect(result.createdWorkflows).toHaveLength(14);
    expect(result.workflows?.remind).toBeUndefined();
    expect(JSON.stringify(executed)).not.toContain("Grants: remind");
    expect(logText(log)).toContain(PIECES.smtp);
  });
});

describe("the Switchboard address a seed is given", () => {
  it("takes the origin or the GraphQL address, as the two guides give it", () => {
    for (const url of [
      "https://switchboard.example",
      "https://switchboard.example/",
      "https://switchboard.example/graphql",
      "https://switchboard.example/graphql/",
      " https://switchboard.example/graphql ",
    ]) {
      expect(switchboardOrigin(url)).toBe("https://switchboard.example");
    }
    expect(switchboardOrigin("http://localhost:7179")).toBe(
      "http://localhost:7179",
    );
  });
});
