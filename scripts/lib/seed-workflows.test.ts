import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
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
  WORKFLOWS,
  envWithDotEnv,
  grantsConnectionConfig,
  publisherSigner,
  reactorConnectionOps,
  seedWorkflows,
  settingsFrom,
  smtpConnectionOps,
  type Marker,
} from "./seed-workflows.mjs";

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
  state: { global: Record<string, any> };
};
type Vars = {
  id?: string;
  type?: string;
  actions?: Action[];
  value?: string;
  doc?: string;
  name?: string;
  label?: string;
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

function fakeSwitchboard(
  docs: Doc[] = [],
  pieceVersions: Record<string, string | undefined> = versions,
) {
  const nodes: DriveNode[] = docs
    .filter(
      (doc) =>
        doc.documentType === "powerhouse/connection" ||
        doc.documentType === "powerhouse/workflow",
    )
    .map((doc) => ({
      id: doc.id,
      kind: "file",
      name: String(doc.state.global.name ?? doc.id),
      documentType: doc.documentType,
    }));
  const workflows: Doc = {
    id: "workflows-1",
    documentType: "powerhouse/document-drive",
    state: {
      global: {
        name: "Workflows",
        nodes,
      },
    },
  };
  const byId = new Map<string, Doc>([
    ["workflows", workflows],
    ["workflows-1", workflows],
    ...docs.map((doc) => [doc.id, doc] as const),
  ]);
  const executed: Array<{ id: string; actions: Action[] }> = [];
  const headers: Array<Record<string, string>> = [];
  const secrets: Array<{ value: string; label: string; documentId: string }> =
    [];
  let created = 0;
  const answer = (query: string, v: Vars) => {
    if (query.includes("document(idOrSlug")) {
      const doc = byId.get(v.id ?? "");
      return doc
        ? { data: { document: { document: doc } } }
        : { errors: [{ message: `Document not found: ${v.id}` }] };
    }
    if (query.includes("createEmptyDocument")) {
      const id = `new-${++created}-${v.type?.split("/")[1] ?? "doc"}`;
      const doc: Doc = {
        id,
        documentType: v.type ?? "",
        state: { global: {} },
      };
      byId.set(id, doc);
      nodes.push({
        id,
        kind: "file",
        name: id,
        documentType: doc.documentType,
      });
      return { data: { createEmptyDocument: { id } } };
    }
    if (query.includes("execute(")) {
      const actions = v.actions ?? [];
      executed.push({ id: v.id ?? "", actions });
      if (v.id === "workflows-1") {
        for (const action of actions) {
          if (action.type !== "UPDATE_NODE") continue;
          const node = nodes.find((entry) => entry.id === action.input.id);
          if (node) node.name = String(action.input.name);
        }
      }
      return { data: { execute: { id: v.id } } };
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
                pieceActions: { name: v.name, version },
              },
            },
          };
    }
    throw new Error(`unexpected query: ${query}`);
  };
  vi.stubGlobal(
    "fetch",
    (_url: string, init: { body: string; headers?: Record<string, string> }) => {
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
  return { executed, headers, secrets, workflows };
}

const OPEN = { GRANTS_OPEN_MODE: "1" };
const base = () => {
  const dir = mkdtempSync(join(tmpdir(), "seed-workflows-"));
  return {
    graphqlUrl: "http://sb/graphql",
    origin: "http://localhost:7179",
    appUrl: "http://localhost:2179",
    markerPath: join(dir, "marker.json"),
    log: () => {},
    waitMs: 0,
  };
};

function existingDocs(options: {
  modelKey?: boolean;
  workflowKeys?: string[];
  workflowNames?: Record<string, string>;
} = {}): Doc[] {
  const {
    modelKey = true,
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
          secretRefs: modelKey ? [{ id: "secret-1", name: "modelKey", ref: "s" }] : [],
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
          config: { host: "smtp.example", port: 587, TLS: true, email: "me@example.test" },
          secretRefs: [],
        },
      },
    },
  ];
  const workflows: Doc[] = WORKFLOWS.filter((plan) =>
    workflowKeys.includes(plan.key),
  ).map((plan) => ({
    id: `wf-${plan.key}`,
    documentType: "powerhouse/workflow",
    state: {
      global: {
        name: workflowNames[plan.key] ?? plan.name,
        status: "ENABLED",
      },
    },
  }));
  return [...connections, ...workflows];
}

afterEach(() => vi.unstubAllGlobals());

describe("settingsFrom", () => {
  it("uses local defaults and reads non-secret overrides", () => {
    const defaults = settingsFrom(
      { GRANTS_OPEN_MODE: "1" },
      { origin: "http://sb:7179", appUrl: "http://app" },
    );
    expect(defaults).toMatchObject({
      enabled: true,
      openMode: true,
      modelEndpoint: DEFAULT_MODEL_ENDPOINT,
      modelName: DEFAULT_MODEL_NAME,
      reviewerModelName: DEFAULT_REVIEWER_MODEL_NAME,
      priceInEurPerMillion: 0,
      priceOutEurPerMillion: 0,
      vaultUrl: "http://sb:7179/graphql/knowledgeGraph",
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

  it("is off with sign-in on, without open mode, or when disabled", () => {
    expect(settingsFrom({ ...OPEN, AUTH_ENABLED: "true" }).openMode).toBe(false);
    expect(settingsFrom({}).openMode).toBe(false);
    expect(settingsFrom({ ...OPEN, GRANTS_SEED_WORKFLOWS: "0" }).enabled).toBe(false);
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
      vaultUrl: "http://localhost:7179/graphql/knowledgeGraph",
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
    expect(smtpConnectionOps(s).map((op) => op.type)).toEqual([
      "SET_CONNECTION_NAME",
      "SET_CONNECTOR",
      "SET_CONFIG",
    ]);
    expect(
      (smtpConnectionOps(s)[2].input as { config: unknown }).config,
    ).toEqual({
      host: DEFAULT_SMTP_HOST,
      port: DEFAULT_SMTP_PORT,
      TLS: false,
    });
  });
});

describe("envWithDotEnv", () => {
  it("reads quoted values from .env without overriding the shell", () => {
    const dir = mkdtempSync(join(tmpdir(), "env-with-dot-"));
    const path = join(dir, ".env");
    writeFileSync(path, 'A="from file"\nB=two\nC=three\n');
    expect(envWithDotEnv(path, { A: "shell", C: "shell" })).toMatchObject({
      A: "shell",
      B: "two",
      C: "shell",
    });
    expect(envWithDotEnv(join(dir, "missing"), {})).toEqual({});
  });
});

describe("publisherSigner", () => {
  it("signs an action with the key from a token and keypair", async () => {
    const pair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    );
    const dir = mkdtempSync(join(tmpdir(), "publisher-signer-"));
    const keypairPath = join(dir, ".keypair.json");
    writeFileSync(
      keypairPath,
      JSON.stringify({
        keyPair: {
          publicKey: await crypto.subtle.exportKey("jwk", pair.publicKey),
          privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey),
        },
      }),
    );
    const payload = Buffer.from(
      JSON.stringify({
        iss: "did:key:test",
        vc: {
          credentialSubject: {
            address: "0x1111111111111111111111111111111111111111",
            chainId: 1,
            networkId: "eip155",
          },
        },
      }),
    ).toString("base64url");
    const signer = await publisherSigner({
      token: `e30.${payload}.sig`,
      keypairPath,
    });
    const action = {
      id: "action-1",
      type: "SET_WORKFLOW_NAME",
      scope: "global",
      timestampUtcMs: "2026-12-17T10:00:00.000Z",
      input: { name: "Test" },
    };
    const signature = await signer.signAction(action, {
      documentId: "doc-1",
      branch: "main",
    });
    expect(signer.user).toEqual({
      address: "0x1111111111111111111111111111111111111111",
      networkId: "eip155",
      chainId: 1,
    });
    expect(signer.app).toEqual({ name: "ph-cli", key: "did:key:test" });
    expect(signature).toHaveLength(5);
    expect(signature[2]).toMatch(/^v2:/);
    expect(signature[4]).toMatch(/^0x[0-9a-f]{128}$/);
  });

  it("reads the keypair from PH_RENOWN_PRIVATE_KEY on a deployment", async () => {
    const pair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"],
    );
    const keyPair = {
      publicKey: await crypto.subtle.exportKey("jwk", pair.publicKey),
      privateKey: await crypto.subtle.exportKey("jwk", pair.privateKey),
    };
    const payload = Buffer.from(
      JSON.stringify({
        iss: "did:key:deploy",
        vc: {
          credentialSubject: {
            address: "0x2222222222222222222222222222222222222222",
            chainId: 1,
            networkId: "eip155",
          },
        },
      }),
    ).toString("base64url");
    const signer = await publisherSigner({
      token: `e30.${payload}.sig`,
      keypairPath: "/does/not/exist",
      env: { PH_RENOWN_PRIVATE_KEY: JSON.stringify({ keyPair }) },
    });
    const signature = await signer.signAction(
      {
        id: "action-2",
        type: "SET_WORKFLOW_NAME",
        scope: "global",
        timestampUtcMs: "2026-12-17T10:00:00.000Z",
        input: { name: "Deployed" },
      },
      { documentId: "doc-2", branch: "main" },
    );
    expect(signer.app.key).toBe("did:key:deploy");
    expect(signature).toHaveLength(5);
  });
});

describe("seedWorkflows", () => {
  it("does nothing with sign-in on, without open mode, or when disabled", async () => {
    const { executed, secrets } = fakeSwitchboard();
    expect(
      (
        await seedWorkflows({
          ...base(),
          env: { ...OPEN, AUTH_ENABLED: "true" },
        })
      ).outcome,
    ).toBe("skipped");
    expect((await seedWorkflows({ ...base(), env: {} })).outcome).toBe("skipped");
    expect(
      (
        await seedWorkflows({
          ...base(),
          env: { ...OPEN, GRANTS_SEED_WORKFLOWS: "0" },
        })
      ).outcome,
    ).toBe("skipped");
    expect(executed).toEqual([]);
    expect(secrets).toEqual([]);
  });

  it("publishes signed in with a bearer token and signs every action", async () => {
    const { executed, headers } = fakeSwitchboard();
    const signer = {
      user: { address: "0x1111111111111111111111111111111111111111", networkId: "eip155", chainId: 1 },
      app: { name: "ph-cli", key: "did:key:test" },
      signAction: () =>
        Promise.resolve([
          "1797536400",
          "did:key:test",
          "v2:" + "A".repeat(43),
          "",
          "0x" + "a".repeat(128),
        ]),
    };
    const result = await seedWorkflows({
      ...base(),
      env: { AUTH_ENABLED: "true" },
      token: "a-bearer-token",
      signer,
    });
    expect(result.outcome).toBe("created");
    expect(result.createdWorkflows).toHaveLength(WORKFLOWS.length);
    expect(headers.length).toBeGreaterThan(0);
    expect(headers.every((h) => h.authorization === "Bearer a-bearer-token")).toBe(true);
    const actions = executed.flatMap((entry) => entry.actions);
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) {
      expect(action).toMatchObject({
        context: {
          signer: {
            user: { address: signer.user.address, networkId: "eip155", chainId: 1 },
            app: { name: "ph-cli", key: "did:key:test" },
          },
        },
      });
      expect(action.context?.signer?.signatures).toHaveLength(1);
    }
    const publish = actions.filter((action) => action.type === "PUBLISH_WORKFLOW");
    expect(publish).toHaveLength(WORKFLOWS.length);
    expect(publish[0].context?.signer?.signatures?.[0]).toContain("did:key:test");
  });

  it("skips signed publishing without a token", async () => {
    const { executed } = fakeSwitchboard();
    const log = vi.fn();
    const result = await seedWorkflows({
      ...base(),
      env: { AUTH_ENABLED: "true" },
      log,
    });
    expect(result.outcome).toBe("skipped");
    expect(executed).toEqual([]);
    expect(log.mock.calls.flat().join(" ")).toContain("PH_ACCESS_TOKEN");
  });

  it("creates three connections and publishes all 13 workflows, switched on, in order", async () => {
    const { executed, secrets } = fakeSwitchboard();
    const log = vi.fn();
    const options = base();
    const result = await seedWorkflows({ ...options, env: OPEN, log });
    expect(result.outcome).toBe("created");
    expect(result.createdWorkflows).toEqual(WORKFLOWS.map((plan) => plan.key));
    expect(Object.keys(result.workflows ?? {})).toHaveLength(13);

    expect(secrets).toHaveLength(1);
    expect(secrets[0]).toMatchObject({
      value: LOCAL_TOKEN,
      documentId: result.grantsConnectionId,
    });

    const grantsOps = executed.find((e) => e.id === result.grantsConnectionId)!
      .actions;
    expect(grantsOps.map((action) => action.type)).toEqual([
      "SET_CONNECTION_NAME",
      "SET_CONNECTOR",
      "SET_CONFIG",
      "SET_SECRET_REF",
    ]);
    expect(grantsOps[1].input).toEqual({
      authType: "CUSTOM_AUTH",
      connectorId: CONNECTORS.grants,
    });
    expect(grantsOps[2].input.config).toMatchObject({
      modelEndpoint: DEFAULT_MODEL_ENDPOINT,
      modelName: DEFAULT_MODEL_NAME,
      reviewerModelName: DEFAULT_REVIEWER_MODEL_NAME,
      priceInEurPerMillion: 0,
      priceOutEurPerMillion: 0,
      vaultUrl: "http://localhost:7179/graphql/knowledgeGraph",
      mailFrom: DEFAULT_MAIL_FROM,
      appUrl: "http://localhost:2179",
    });
    expect(grantsOps[3].input).toMatchObject({
      name: "modelKey",
      ref: "secret://v1:1",
    });

    const reactorOps = executed.find((e) => e.id === result.reactorConnectionId)!
      .actions;
    expect(reactorOps[1].input).toEqual({
      authType: "REACTOR",
      connectorId: CONNECTORS.reactor,
    });
    expect(reactorOps[2].input).toEqual({ config: { endpoint: "local" } });

    const smtpOps = executed.find((e) => e.id === result.smtpConnectionId)!
      .actions;
    expect(smtpOps[1].input).toEqual({
      authType: "CUSTOM_AUTH",
      connectorId: CONNECTORS.smtp,
    });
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
      expect(actions.some((a) => a.type === "PUBLISH_WORKFLOW")).toBe(true);
      expect(actions.at(-1)).toMatchObject({
        type: "SET_WORKFLOW_STATUS",
        input: { status: "ENABLED" },
      });
      const times = actions.map((action) => Date.parse(action.timestampUtcMs));
      expect(times).toEqual([...times].sort((a, b) => a - b));
      expect(new Set(times).size).toBe(times.length);
    }

    const remindActions = executed.find(
      (e) => e.id === result.workflows?.remind,
    )!.actions;
    expect(JSON.stringify(remindActions)).toContain(
      `"pieceName":"${PIECES.smtp}"`,
    );
    expect(
      remindActions.some(
        (action) =>
          action.type === "ADD_STEP" &&
          action.input.pieceName === PIECES.smtp &&
          action.input.connectionId === result.smtpConnectionId,
      ),
    ).toBe(true);
    const readCallActions = executed.find(
      (e) => e.id === result.workflows?.["read-call-on-request"],
    )!.actions;
    expect(JSON.stringify(readCallActions)).toContain(
      `"pieceName":"${PIECES.reactor}"`,
    );

    expect(JSON.parse(readFileSync(options.markerPath, "utf8"))).toMatchObject(
      {
        workflowsDriveId: "workflows-1",
        grantsConnectionId: result.grantsConnectionId,
        reactorConnectionId: result.reactorConnectionId,
        smtpConnectionId: result.smtpConnectionId,
        workflows: result.workflows,
      },
    );
    const text = log.mock.calls.flat().join("\n");
    expect(text).toContain("Model key");
    expect(text).toContain("SMTP");
    expect(text).toContain("Erasure");
    expect(text).toContain("PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES");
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
    expect(JSON.stringify(executed)).not.toContain("sk-or-test");
    expect(JSON.stringify(executed)).not.toContain("vault-test");
    expect(JSON.stringify(executed)).not.toContain("smtp-test");
    expect(JSON.stringify(executed)).not.toContain("erase-test");
  });

  it("quietly reports no egress warning when the runtime may reach loopback", async () => {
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
    expect(log.mock.calls.flat().join("\n")).not.toContain(
      "PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES",
    );
  });

  it("leaves existing connections and workflows alone", async () => {
    const docs = existingDocs();
    const { executed, secrets } = fakeSwitchboard(docs);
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

  it("says where to paste the key when an existing Grants connection has none", async () => {
    const { executed } = fakeSwitchboard(existingDocs({ modelKey: false }));
    const log = vi.fn();
    expect(
      (await seedWorkflows({ ...base(), env: OPEN, log })).outcome,
    ).toBe("exists");
    expect(executed).toEqual([]);
    expect(log.mock.calls.flat().join("\n")).toContain("Model key");
  });

  it("reuses handmade connections and creates only the missing workflows", async () => {
    const { executed, secrets } = fakeSwitchboard(
      existingDocs({ workflowKeys: [] }),
    );
    const result = await seedWorkflows({ ...base(), env: OPEN });
    expect(result.outcome).toBe("created");
    expect(result.createdWorkflows).toHaveLength(13);
    expect(result.grantsConnectionId).toBe("conn-grants");
    expect(result.reactorConnectionId).toBe("conn-reactor");
    expect(result.smtpConnectionId).toBe("conn-smtp");
    expect(secrets).toEqual([]);
    expect(executed.some((e) => e.id === "conn-grants")).toBe(false);
    expect(executed.some((e) => e.id === "conn-reactor")).toBe(false);
    expect(executed.some((e) => e.id === "conn-smtp")).toBe(false);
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

  it("recognises a renamed workflow from the marker instead of duplicating it", async () => {
    const plan = WORKFLOWS[0];
    const docs = existingDocs({
      workflowNames: { [plan.key]: "Renamed by hand" },
    });
    const options = base();
    writeFileSync(
      options.markerPath,
      JSON.stringify({
        workflowsDriveId: "workflows-1",
        workflows: { [plan.key]: `wf-${plan.key}` },
      } satisfies Marker),
    );
    const { executed } = fakeSwitchboard(docs);
    const result = await seedWorkflows({ ...options, env: OPEN });
    expect(result.outcome).toBe("exists");
    expect(result.createdWorkflows).toEqual([]);
    expect(executed).toEqual([]);
    expect(result.workflows?.[plan.key]).toBe(`wf-${plan.key}`);
  });

  it("does not bring back workflows the marker remembers, unless forced", async () => {
    const options = base();
    writeFileSync(
      options.markerPath,
      JSON.stringify({
        workflowsDriveId: "workflows-1",
        workflows: Object.fromEntries(
          WORKFLOWS.map((plan) => [plan.key, `wf-${plan.key}`]),
        ),
      } satisfies Marker),
    );
    const { executed } = fakeSwitchboard(
      existingDocs({ workflowKeys: [] }),
    );
    const log = vi.fn();
    const blocked = await seedWorkflows({ ...options, env: OPEN, log });
    expect(blocked.outcome).toBe("skipped");
    expect(blocked.createdWorkflows).toEqual([]);
    expect(blocked.workflows).toEqual({});
    expect(executed).toEqual([]);
    expect(log.mock.calls.flat().join("\n")).toContain("--force");

    const forced = await seedWorkflows({
      ...options,
      env: OPEN,
      force: true,
    });
    expect(forced.outcome).toBe("created");
    expect(forced.createdWorkflows).toHaveLength(13);
  });

  it("does not recreate a deleted connection remembered by the marker unless forced", async () => {
    const options = base();
    writeFileSync(
      options.markerPath,
      JSON.stringify({
        workflowsDriveId: "workflows-1",
        grantsConnectionId: "gone",
      } satisfies Marker),
    );
    const { executed } = fakeSwitchboard();
    const log = vi.fn();
    const result = await seedWorkflows({ ...options, env: OPEN, log });
    expect(result.grantsConnectionId).toBeUndefined();
    expect(result.createdWorkflows).toEqual([]);
    expect(executed.some((e) => e.id === result.grantsConnectionId)).toBe(false);
    expect(log.mock.calls.flat().join("\n")).toContain(
      "Grants connection was created before and is gone now",
    );
    // The reactor and SMTP connections still exist, so they were created,
    // but no workflow can be built without the Grants connection.
    expect(result.reactorConnectionId).toBeDefined();
    expect(result.smtpConnectionId).toBeDefined();
  });

  it("skips Remind when the SMTP piece is not available yet, and creates the rest", async () => {
    const withoutSmtp = { ...versions };
    delete withoutSmtp[PIECES.smtp];
    const { executed } = fakeSwitchboard([], withoutSmtp);
    const log = vi.fn();
    const result = await seedWorkflows({ ...base(), env: OPEN, log });
    expect(result.outcome).toBe("created");
    expect(result.createdWorkflows).toHaveLength(12);
    expect(result.workflows?.remind).toBeUndefined();
    expect(JSON.stringify(executed)).not.toContain("Grants: remind");
    expect(log.mock.calls.flat().join("\n")).toContain(PIECES.smtp);
  });

  it("skips Remind when its mail connection is gone and remembered", async () => {
    const docs = existingDocs({ workflowKeys: [] }).filter(
      (doc) => doc.id !== "conn-smtp",
    );
    const options = base();
    writeFileSync(
      options.markerPath,
      JSON.stringify({
        workflowsDriveId: "workflows-1",
        smtpConnectionId: "conn-smtp",
      } satisfies Marker),
    );
    fakeSwitchboard(docs);
    const log = vi.fn();
    const result = await seedWorkflows({ ...options, env: OPEN, log });
    expect(result.outcome).toBe("created");
    expect(result.createdWorkflows).toHaveLength(12);
    expect(result.workflows?.remind).toBeUndefined();
    expect(result.smtpConnectionId).toBeUndefined();
    expect(log.mock.calls.flat().join("\n")).toContain(
      "SMTP mail connection was created before and is gone now",
    );
  });
});
