// @ts-check
/**
 * Give a local Switchboard the Grant Management workflows and the connections
 * they need, in its Workflows drive. `bun run vetra` runs it at start
 * (hosts/switchboard/plugins/grants-workflows.js); `node scripts/seed-workflows.mjs`
 * runs it by hand.
 *
 * Local only, by construction. The connections are created with a placeholder
 * model key and no other secrets, and the three workflows that ask nothing of
 * an outside service still run. With sign-in off, set GRANTS_OPEN_MODE=1.
 * With sign-in on, supply PH_ACCESS_TOKEN (or --token): every action is
 * signed with the CLI identity in .ph/.keypair.json (or PH_RENOWN_PRIVATE_KEY
 * / --keypair), so the server records the publisher as the run's user.
 *
 * The real keys never pass through here: paste the model key into the Grants
 * connection in Workflow Studio, which stores it encrypted, and the SMTP
 * password into the mail connection if the server needs one. Until the model
 * key is real, every step that asks a model fails at its first call.
 *
 * Idempotent. Connections and workflows already in the drive are reused as
 * they are. One the developer deleted is not created again:
 * `.ph/grants-workflows.json` remembers what was made (`--force` overrides).
 */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  actionSignerIdentity,
  actionSigningTarget,
  serializeSignature,
  signActionV2,
} from "@powerhousedao/shared/document-model";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
/** @type {{ WORKFLOWS: any[], workflowActions: (plan: any, options: any) => Op[] }} */
const workflowsModule = await jiti.import(
  fileURLToPath(new URL("../../pieces/grants/lib/workflows.ts", import.meta.url)),
);

export const WORKFLOWS = workflowsModule.WORKFLOWS;
const { workflowActions } = workflowsModule;

export const PIECES = Object.freeze({
  grants: "@powerhousedao/piece-grants",
  core: "@powerhousedao/piece-core",
  reactor: "@powerhousedao/piece-reactor",
  smtp: "@activepieces/piece-smtp",
});

export const CONNECTORS = Object.freeze({
  grants: `${PIECES.grants}#grants`,
  reactor: "@powerhousedao/reactor#reactor",
  smtp: `${PIECES.smtp}#smtp`,
});

export const GRANTS_CONNECTION_NAME = "Grants";
export const REACTOR_CONNECTION_NAME = "Grant Management documents";
export const SMTP_CONNECTION_NAME = "Grant Management mail";

export const DEFAULT_MODEL_ENDPOINT =
  "https://openrouter.ai/api/v1/chat/completions";
export const DEFAULT_MODEL_NAME = "openai/gpt-6-luna";
export const DEFAULT_REVIEWER_MODEL_NAME = "anthropic/claude-sonnet-5.5";
export const DEFAULT_SMTP_HOST = "127.0.0.1";
export const DEFAULT_SMTP_PORT = 1025;
export const DEFAULT_MAIL_FROM = "grants@company.example";

/** Any bearer resolves to the open-mode owner with sign-in off; this one says why it is there. */
export const LOCAL_TOKEN = "local-open-mode";

const on = (/** @type {string | undefined} */ value) =>
  /^(1|true|yes|on)$/i.test((value ?? "").trim());

/**
 * A number from the environment, or the fallback when it is absent or not a number.
 * @param {string | undefined} value
 * @param {number} fallback
 */
function numberSetting(value, fallback) {
  const text = (value ?? "").trim();
  if (text === "") return fallback;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * A number from the environment, or undefined when it is absent or not a number.
 * @param {string | undefined} value
 */
function optionalNumber(value) {
  const text = (value ?? "").trim();
  if (text === "") return undefined;
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/**
 * A whole number above zero from the environment, or undefined.
 * @param {string | undefined} value
 */
function optionalPositiveInteger(value) {
  const parsed = optionalNumber(value);
  return parsed !== undefined && Number.isInteger(parsed) && parsed > 0
    ? parsed
    : undefined;
}

/**
 * The environment value when set (even empty), else the default. Empty is a
 * way to switch an optional setting off.
 * @param {string | undefined} value
 * @param {string} fallback
 */
function textSetting(value, fallback) {
  return value === undefined ? fallback : value.trim();
}

/**
 * What the environment asks for.
 * @param {NodeJS.ProcessEnv} env
 * @param {{ origin?: string, appUrl?: string }} [defaults]
 */
export function settingsFrom(env, defaults = {}) {
  const origin = defaults.origin ?? "http://localhost:7179";
  const appUrl = defaults.appUrl ?? "http://localhost:2179";
  const smtpPort = numberSetting(
    env.GRANTS_SMTP_PORT,
    DEFAULT_SMTP_PORT,
  );
  return {
    enabled: (env.GRANTS_SEED_WORKFLOWS ?? "1").trim() !== "0",
    openMode: on(env.GRANTS_OPEN_MODE) && !on(env.AUTH_ENABLED),
    egress: (env.PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES ?? "").trim() !== "",
    modelEndpoint:
      env.GRANTS_MODEL_ENDPOINT?.trim() || DEFAULT_MODEL_ENDPOINT,
    modelName: env.GRANTS_MODEL_NAME?.trim() || DEFAULT_MODEL_NAME,
    reviewerModelName:
      env.GRANTS_REVIEWER_MODEL_NAME?.trim() || DEFAULT_REVIEWER_MODEL_NAME,
    priceInEurPerMillion: numberSetting(
      env.GRANTS_PRICE_IN_EUR_PER_MILLION,
      0,
    ),
    priceOutEurPerMillion: numberSetting(
      env.GRANTS_PRICE_OUT_EUR_PER_MILLION,
      0,
    ),
    reviewerPriceInEurPerMillion: optionalNumber(
      env.GRANTS_REVIEWER_PRICE_IN_EUR_PER_MILLION,
    ),
    reviewerPriceOutEurPerMillion: optionalNumber(
      env.GRANTS_REVIEWER_PRICE_OUT_EUR_PER_MILLION,
    ),
    maxOutputTokens: optionalPositiveInteger(env.GRANTS_MAX_OUTPUT_TOKENS),
    vaultUrl: textSetting(
      env.GRANTS_VAULT_URL,
      `${origin}/graphql/knowledgeGraph`,
    ),
    mailFrom: textSetting(env.GRANTS_MAIL_FROM, DEFAULT_MAIL_FROM),
    appUrl: textSetting(env.GRANTS_APP_URL, appUrl),
    erasureUrl: textSetting(env.GRANTS_ERASURE_URL, ""),
    smtpHost: env.GRANTS_SMTP_HOST?.trim() || DEFAULT_SMTP_HOST,
    smtpPort:
      Number.isInteger(smtpPort) && smtpPort > 0 && smtpPort <= 65535
        ? smtpPort
        : DEFAULT_SMTP_PORT,
    smtpTls: on(env.GRANTS_SMTP_TLS),
    smtpEmail: textSetting(env.GRANTS_SMTP_EMAIL, ""),
  };
}

/**
 * The environment with non-empty values from a `.env` file where the shell
 * did not set them. A deployment's own environment wins.
 * @param {string} path
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {NodeJS.ProcessEnv}
 */
export function envWithDotEnv(path, env = process.env) {
  const merged = { ...env };
  if (!existsSync(path)) return merged;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (match && merged[match[1]] === undefined) {
      merged[match[1]] = match[2].replace(/^(["'])(.*)\1$/, "$2");
    }
  }
  return merged;
}

/**
 * @typedef {(query: string, variables?: Record<string, unknown>) => Promise<any>} Gql
 * @typedef {{ type: string, input: any }} Op
 * @typedef {{
 *   workflowsDriveId?: string,
 *   grantsConnectionId?: string,
 *   reactorConnectionId?: string,
 *   smtpConnectionId?: string,
 *   workflows?: Record<string, string>,
 * }} Marker
 * @typedef {{
 *   user: { address: string, networkId: string, chainId: number },
 *   app: { name: string, key: string },
 *   signAction: (action: any, target: { documentId: string, branch: string }) => Promise<any>,
 * }} ActionSigner
 */

/** A GraphQL caller for a Switchboard, with an optional bearer token. @param {string} url @param {string | undefined} [token] @returns {Gql} */
export function client(url, token) {
  return async (query, variables = {}) => {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(60_000),
    });
    const body =
      /** @type {{ data?: any, errors?: Array<{ message: string }> }} */ (
        await response.json()
      );
    if (body.errors?.length) {
      throw new Error(body.errors.map((e) => e.message).join("; "));
    }
    return body.data;
  };
}

/**
 * A signer for the seed's actions, from a bearer token and the CLI keypair.
 * The token names the address and app DID; the keypair signs each action with
 * the matching P-256 key. In a deployment the Switchboard keeps its own key,
 * separate from the publisher's CLI key. The keypair can come from
 * PH_RENOWN_PRIVATE_KEY (JSON, as `ph access-token` reads) or a file.
 * @param {{ token: string, keypairPath?: string, env?: NodeJS.ProcessEnv }} options
 * @returns {Promise<ActionSigner>}
 */
export async function publisherSigner({
  token,
  keypairPath = join(process.cwd(), ".ph", ".keypair.json"),
  env = process.env,
}) {
  const part = token.split(".")[1];
  if (!part) throw new Error("The access token is not a JWT.");
  let claims;
  try {
    claims = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    throw new Error("The access token's payload cannot be read.");
  }
  const subject = claims?.vc?.credentialSubject ?? claims?.credentialSubject;
  const address = typeof subject?.address === "string" ? subject.address : "";
  const key = typeof claims?.iss === "string" ? claims.iss : "";
  if (address === "" || key === "") {
    throw new Error("The access token names no address or app key.");
  }
  let privateJwk;
  const inline = (env.PH_RENOWN_PRIVATE_KEY ?? "").trim();
  if (inline !== "") {
    let saved;
    try {
      saved = JSON.parse(inline);
    } catch (error) {
      throw new Error(
        `PH_RENOWN_PRIVATE_KEY is not valid JSON: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    privateJwk = saved?.keyPair?.privateKey ?? saved?.privateKey;
    if (!privateJwk) {
      throw new Error("PH_RENOWN_PRIVATE_KEY holds no private key.");
    }
  } else {
    if (!existsSync(keypairPath)) {
      throw new Error(
        `No signing key at ${keypairPath}. Run ph login first, pass --keypair, or set PH_RENOWN_PRIVATE_KEY.`,
      );
    }
    let saved;
    try {
      saved = JSON.parse(readFileSync(keypairPath, "utf8"));
    } catch (error) {
      throw new Error(
        `Cannot read the signing key at ${keypairPath}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    privateJwk = saved?.keyPair?.privateKey ?? saved?.privateKey;
    if (!privateJwk) throw new Error(`No private key in ${keypairPath}.`);
  }
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    privateJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const user = {
    address,
    networkId:
      typeof subject?.networkId === "string" ? subject.networkId : "eip155",
    chainId: typeof subject?.chainId === "number" ? subject.chainId : 1,
  };
  const app = { name: "ph-cli", key };
  /** @param {Uint8Array} message */
  const sign = async (message) =>
    new Uint8Array(
      await crypto.subtle.sign(
        { name: "ECDSA", hash: "SHA-256" },
        privateKey,
        /** @type {BufferSource} */ (message),
      ),
    );
  return {
    user,
    app,
    async signAction(action, target) {
      return signActionV2({
        action,
        target,
        signer: { user, app },
        sign,
        previousStateHash: action?.context?.prevOpHash ?? "",
      });
    },
  };
}

/**
 * One action carrying the publisher's signature, ready for the wire.
 * @param {any} action @param {string} documentId @param {ActionSigner} signer
 */
async function signedActionFor(action, documentId, signer) {
  const target = actionSigningTarget(action, documentId, "main");
  const signature = await signer.signAction(action, target);
  return {
    ...action,
    context: {
      ...action.context,
      signer: {
        ...actionSignerIdentity(signer),
        signatures: [serializeSignature(signature)],
      },
    },
  };
}

/** @param {Gql} gql @param {string} idOrSlug */
export async function readDocument(gql, idOrSlug) {
  const data = await gql(
    `query($id: String!) { document(idOrSlug: $id) { document { id documentType state } } }`,
    { id: idOrSlug },
  );
  return /** @type {{ id: string, documentType: string, state: any }} */ (
    data.document.document
  );
}

/**
 * A drive, once the Switchboard has created it: under `ph run` its drives come after the plugins' hooks.
 * @param {Gql} gql @param {string} slug @param {number} waitMs
 */
async function waitForDrive(gql, slug, waitMs) {
  const until = Date.now() + waitMs;
  for (;;) {
    try {
      return await readDocument(gql, slug);
    } catch (error) {
      if (Date.now() > until) {
        throw new Error(
          `no "${slug}" drive after ${Math.round(waitMs / 1000)} s: ${String(error)}`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
}

/**
 * A new document in the drive, under a readable name: `createEmptyDocument` names the drive's entry after the id.
 * @param {Gql} gql @param {string} documentType @param {string} driveId @param {string} name
 * @param {ActionSigner} [signer]
 */
export async function createDocument(
  gql,
  documentType,
  driveId,
  name,
  signer,
) {
  const data = await gql(
    `mutation($type: String!, $parent: String) { createEmptyDocument(documentType: $type, parentIdOrSlug: $parent) { id } }`,
    { type: documentType, parent: driveId },
  );
  const id = /** @type {string} */ (data.createEmptyDocument.id);
  await execute(
    gql,
    driveId,
    [{ type: "UPDATE_NODE", input: { id, name } }],
    signer,
  );
  return id;
}

/**
 * Dispatch `ops` in their order. The reactor orders a batch by timestamp and then by action id, so actions that
 * share a timestamp land in the order of their random ids: a step before the trigger its edge leaves from, a
 * SET_CONNECTOR after the SET_CONFIG it clears. One millisecond apart keeps them in the order given.
 * With a signer, every action carries its signature; without one, Switchboard signs as itself.
 * @param {Gql} gql @param {string} id @param {Op[]} ops
 * @param {ActionSigner} [signer]
 */
export async function execute(gql, id, ops, signer) {
  const start = Date.now();
  const plain = ops.map((o, index) => ({
    id: randomUUID(),
    type: o.type,
    input: o.input,
    scope: "global",
    timestampUtcMs: new Date(start + index).toISOString(),
  }));
  const actions = [];
  for (const action of plain) {
    actions.push(
      signer ? await signedActionFor(action, id, signer) : action,
    );
  }
  await gql(
    `mutation($id: String!, $actions: [ActionInput!]!) { execute(documentIdOrSlug: $id, actions: $actions) { id } }`,
    { id, actions },
  );
}

/**
 * @param {Gql} gql @param {string} value @param {string} label @param {string} documentId
 */
export async function createSecret(gql, value, label, documentId) {
  const data = await gql(
    `mutation($value: String!, $label: String, $doc: String!) { workflowRuntime { createSecret(value: $value, label: $label, documentId: $doc) { ref } } }`,
    { value, label, doc: documentId },
  );
  return /** @type {string} */ (data.workflowRuntime.createSecret.ref);
}

/**
 * The non-secret fields of the Grants connection, omitting optional fields left
 * empty so the connection form keeps its own empty state for them.
 * @param {ReturnType<typeof settingsFrom>} s
 */
export function grantsConnectionConfig(s) {
  /** @type {Record<string, unknown>} */
  const config = {
    modelEndpoint: s.modelEndpoint,
    modelName: s.modelName,
    reviewerModelName: s.reviewerModelName,
    priceInEurPerMillion: s.priceInEurPerMillion,
    priceOutEurPerMillion: s.priceOutEurPerMillion,
  };
  if (s.reviewerPriceInEurPerMillion !== undefined) {
    config.reviewerPriceInEurPerMillion = s.reviewerPriceInEurPerMillion;
  }
  if (s.reviewerPriceOutEurPerMillion !== undefined) {
    config.reviewerPriceOutEurPerMillion = s.reviewerPriceOutEurPerMillion;
  }
  if (s.maxOutputTokens !== undefined) {
    config.maxOutputTokens = s.maxOutputTokens;
  }
  if (s.vaultUrl !== "") config.vaultUrl = s.vaultUrl;
  if (s.mailFrom !== "") config.mailFrom = s.mailFrom;
  if (s.appUrl !== "") config.appUrl = s.appUrl;
  if (s.erasureUrl !== "") config.erasureUrl = s.erasureUrl;
  return config;
}

/**
 * The operations of the Grants connection, whose model key is a secret ref.
 * @param {ReturnType<typeof settingsFrom>} s
 * @param {string} modelKeyRef
 * @param {string} [name]
 * @returns {Op[]}
 */
export function grantsConnectionOps(
  s,
  modelKeyRef,
  name = GRANTS_CONNECTION_NAME,
) {
  return [
    { type: "SET_CONNECTION_NAME", input: { name } },
    {
      type: "SET_CONNECTOR",
      input: { authType: "CUSTOM_AUTH", connectorId: CONNECTORS.grants },
    },
    { type: "SET_CONFIG", input: { config: grantsConnectionConfig(s) } },
    {
      type: "SET_SECRET_REF",
      input: { id: randomUUID(), name: "modelKey", ref: modelKeyRef },
    },
  ];
}

/**
 * The operations of the reactor connection every job writes documents through.
 * @param {string} [name]
 * @returns {Op[]}
 */
export function reactorConnectionOps(name = REACTOR_CONNECTION_NAME) {
  return [
    { type: "SET_CONNECTION_NAME", input: { name } },
    {
      type: "SET_CONNECTOR",
      input: { authType: "REACTOR", connectorId: CONNECTORS.reactor },
    },
    { type: "SET_CONFIG", input: { config: { endpoint: "local" } } },
  ];
}

/**
 * The operations of the SMTP connection Remind sends through. Its password is
 * optional: a local relay usually needs none, and a hosted one takes it in
 * Workflow Studio.
 * @param {ReturnType<typeof settingsFrom>} s
 * @param {string} [name]
 * @returns {Op[]}
 */
export function smtpConnectionOps(s, name = SMTP_CONNECTION_NAME) {
  /** @type {Record<string, unknown>} */
  const config = {
    host: s.smtpHost,
    port: s.smtpPort,
    TLS: s.smtpTls,
  };
  if (s.smtpEmail !== "") config.email = s.smtpEmail;
  return [
    { type: "SET_CONNECTION_NAME", input: { name } },
    {
      type: "SET_CONNECTOR",
      input: { authType: "CUSTOM_AUTH", connectorId: CONNECTORS.smtp },
    },
    { type: "SET_CONFIG", input: { config } },
  ];
}

/** How long the seed waits for the registry's SMTP piece before skipping Remind for now. */
export const SMTP_VERSION_WAIT_MS = 15_000;

/**
 * Ask for each piece's version, retrying while the workflow runtime finishes
 * loading pieces. A missing piece leaves its version out of the result. The
 * optional SMTP piece gets a short wait; a registry that cannot be reached
 * must not hold up the other twelve workflows.
 * @param {Gql} gql
 * @param {number} waitMs
 */
async function waitForPieceVersions(gql, waitMs) {
  /** @type {{ grants?: string, core?: string, reactor?: string, smtp?: string }} */
  const versions = {};
  /** @type {Array<["grants" | "core" | "reactor" | "smtp", string]>} */
  const pieces = [
    ["grants", PIECES.grants],
    ["core", PIECES.core],
    ["reactor", PIECES.reactor],
    ["smtp", PIECES.smtp],
  ];
  const until = Date.now() + waitMs;
  const smtpUntil = Date.now() + Math.min(waitMs, SMTP_VERSION_WAIT_MS);
  let first = true;
  for (;;) {
    for (const [key, packageName] of pieces) {
      if (versions[key] !== undefined) continue;
      if (!first && key === "smtp" && Date.now() >= smtpUntil) continue;
      try {
        const data = await gql(
          `query($name: String!) { workflowRuntime { pieceActions(packageName: $name) } }`,
          { name: packageName },
        );
        const version = data?.workflowRuntime?.pieceActions?.version;
        if (typeof version === "string" && version !== "") {
          versions[key] = version;
        }
      } catch {
        // A piece the registry cannot answer for is asked about again until its wait ends.
      }
    }
    first = false;
    const requiredReady = Boolean(
      versions.grants && versions.core && versions.reactor,
    );
    const smtpSettled =
      versions.smtp !== undefined || Date.now() >= smtpUntil;
    if (requiredReady && smtpSettled) return versions;
    if (Date.now() >= until) return versions;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

/**
 * @typedef {{
 *   id: string,
 *   state: any,
 *   hasModelKey?: boolean,
 *   hasPassword?: boolean,
 *   created?: boolean,
 * }} FoundConnection
 * @typedef {{ id: string, state: any }} FoundWorkflow
 */

/**
 * Connections and workflows already in the drive, found by what they are
 * rather than by name: connections by connector, workflows by name or by the
 * id the marker remembers after a rename.
 * @param {Gql} gql
 * @param {{ state: any }} workflowsDrive
 * @param {Marker | undefined} marker
 */
async function findExisting(gql, workflowsDrive, marker) {
  /** @type {{ grants?: FoundConnection, reactor?: FoundConnection, smtp?: FoundConnection, workflows: Record<string, FoundWorkflow> }} */
  const found = { workflows: {} };
  /** @type {Array<{ id: string, documentType?: string }>} */
  const nodes = workflowsDrive.state?.global?.nodes ?? [];
  for (const node of nodes) {
    if (
      node.documentType !== "powerhouse/connection" &&
      node.documentType !== "powerhouse/workflow"
    ) {
      continue;
    }
    let document;
    try {
      document = await readDocument(gql, node.id);
    } catch {
      continue;
    }
    const global = document.state?.global ?? {};
    if (document.documentType === "powerhouse/connection") {
      const connector = String(global.connectorId ?? "");
      const packageName = connector.split("#")[0] ?? "";
      const hasSecret = (/** @type {string} */ name) =>
        (global.secretRefs ?? []).some(
          (/** @type {{ name?: unknown }} */ ref) => ref.name === name,
        );
      if (packageName === PIECES.grants) {
        if (!found.grants || document.id === marker?.grantsConnectionId) {
          found.grants = {
            id: document.id,
            state: global,
            hasModelKey: hasSecret("modelKey"),
          };
        }
      }
      if (connector === CONNECTORS.reactor) {
        if (!found.reactor || document.id === marker?.reactorConnectionId) {
          found.reactor = { id: document.id, state: global };
        }
      }
      if (packageName === PIECES.smtp) {
        if (!found.smtp || document.id === marker?.smtpConnectionId) {
          found.smtp = {
            id: document.id,
            state: global,
            hasPassword: hasSecret("password"),
          };
        }
      }
    }
    if (document.documentType === "powerhouse/workflow") {
      const name = String(global.name ?? "");
      const byName = WORKFLOWS.find(
        (/** @type {{ name: string }} */ plan) => plan.name === name,
      );
      const byMarker = marker?.workflows
        ? Object.entries(marker.workflows).find(
            ([, id]) => id === document.id,
          )?.[0]
        : undefined;
      const key = byMarker ?? byName?.key;
      if (key && !found.workflows[key]) {
        found.workflows[key] = { id: document.id, state: global };
      }
    }
  }
  return found;
}

/** @param {string} path @returns {Marker | undefined} */
function readMarker(path) {
  try {
    return existsSync(path)
      ? JSON.parse(readFileSync(path, "utf8"))
      : undefined;
  } catch {
    return undefined;
  }
}

/** @param {string} path @param {Marker} marker */
function writeMarker(path, marker) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(marker, null, 2)}\n`);
}

/**
 * The piece keys a workflow plan names.
 * @param {any} plan
 * @returns {Set<string>}
 */
function piecesOf(plan) {
  return new Set([
    plan.trigger.piece,
    ...plan.steps.map((/** @type {{ piece: string }} */ step) => step.piece),
  ]);
}

/**
 * `force` creates what the marker remembers was deleted.
 * @param {{
 *   graphqlUrl: string,
 *   origin: string,
 *   appUrl?: string,
 *   markerPath: string,
 *   env?: NodeJS.ProcessEnv,
 *   token?: string,
 *   keypairPath?: string,
 *   signer?: ActionSigner,
 *   log?: (line: string) => void,
 *   waitMs?: number,
 *   force?: boolean,
 * }} options
 * @returns {Promise<{
 *   outcome: "skipped" | "exists" | "created",
 *   workflowsDriveId?: string,
 *   grantsConnectionId?: string,
 *   reactorConnectionId?: string,
 *   smtpConnectionId?: string,
 *   workflows?: Record<string, string>,
 *   createdWorkflows?: string[],
 * }>}
 */
export async function seedWorkflows(options) {
  const {
    graphqlUrl,
    origin,
    markerPath,
    env = process.env,
    log = console.log,
    waitMs = 180_000,
  } = options;
  const s = settingsFrom(env, { origin, appUrl: options.appUrl });
  if (!s.enabled) return { outcome: "skipped" };
  const authMode = on(env.AUTH_ENABLED);
  if (!s.openMode && !authMode) {
    log(
      "[grants-workflows] skipped: the workflows and connections are created only with sign-in off and GRANTS_OPEN_MODE=1, or with sign-in on and a bearer token (see .env.example).",
    );
    return { outcome: "skipped" };
  }
  const token = (options.token ?? env.PH_ACCESS_TOKEN ?? "").trim();
  if (!s.openMode && token === "") {
    log(
      "[grants-workflows] skipped: with sign-in on, publishing the workflows needs a bearer token. Set PH_ACCESS_TOKEN or pass --token (run `ph access-token` after `ph login`).",
    );
    return { outcome: "skipped" };
  }
  const signer = s.openMode
    ? undefined
    : (options.signer ??
      (await publisherSigner({
        token,
        keypairPath: options.keypairPath,
        env,
      })));

  const gql = client(graphqlUrl, s.openMode ? undefined : token);
  const workflows = await waitForDrive(gql, "workflows", waitMs);
  const marker = readMarker(markerPath);
  const remembered =
    marker !== undefined &&
    (marker.workflowsDriveId === undefined ||
      marker.workflowsDriveId === workflows.id);
  const found = await findExisting(
    gql,
    workflows,
    remembered ? marker : undefined,
  );
  /** @type {Marker & { workflows: Record<string, string> }} */
  const saved = {
    workflowsDriveId: workflows.id,
    ...(remembered && marker?.grantsConnectionId
      ? { grantsConnectionId: marker.grantsConnectionId }
      : {}),
    ...(remembered && marker?.reactorConnectionId
      ? { reactorConnectionId: marker.reactorConnectionId }
      : {}),
    ...(remembered && marker?.smtpConnectionId
      ? { smtpConnectionId: marker.smtpConnectionId }
      : {}),
    workflows: { ...(remembered ? (marker?.workflows ?? {}) : {}) },
  };
  /** @param {string} what */
  const logDeleted = (what) => {
    log(
      `[grants-workflows] ${what} was created before and is gone now, so it is not created again. Run \`node scripts/seed-workflows.mjs --force\` to have it back.`,
    );
  };
  let connectionsCreated = 0;

  let grants = found.grants;
  let grantsCreated = false;
  let reactor = found.reactor;
  let smtp = found.smtp;
  let smtpCreated = false;

  if (!grants) {
    if (remembered && marker?.grantsConnectionId && !options.force) {
      logDeleted("the Grants connection");
    } else {
      const connectionId = await createDocument(
        gql,
        "powerhouse/connection",
        workflows.id,
        GRANTS_CONNECTION_NAME,
        signer,
      );
      const keyRef = await createSecret(
        gql,
        LOCAL_TOKEN,
        "Grants model key (local placeholder; replace in Workflow Studio)",
        connectionId,
      );
      await execute(gql, connectionId, grantsConnectionOps(s, keyRef), signer);
      grants = { id: connectionId, state: {}, hasModelKey: true };
      grantsCreated = true;
      connectionsCreated += 1;
      saved.grantsConnectionId = connectionId;
      writeMarker(markerPath, saved);
    }
  }
  if (grants) saved.grantsConnectionId = grants.id;

  if (!reactor) {
    if (remembered && marker?.reactorConnectionId && !options.force) {
      logDeleted("the reactor connection");
    } else {
      const connectionId = await createDocument(
        gql,
        "powerhouse/connection",
        workflows.id,
        REACTOR_CONNECTION_NAME,
        signer,
      );
      await execute(gql, connectionId, reactorConnectionOps(), signer);
      reactor = { id: connectionId, state: {} };
      connectionsCreated += 1;
      saved.reactorConnectionId = connectionId;
      writeMarker(markerPath, saved);
    }
  }
  if (reactor) saved.reactorConnectionId = reactor.id;

  if (!smtp) {
    if (remembered && marker?.smtpConnectionId && !options.force) {
      logDeleted("the SMTP mail connection");
    } else {
      const connectionId = await createDocument(
        gql,
        "powerhouse/connection",
        workflows.id,
        SMTP_CONNECTION_NAME,
        signer,
      );
      await execute(gql, connectionId, smtpConnectionOps(s), signer);
      smtp = { id: connectionId, state: {}, hasPassword: false };
      smtpCreated = true;
      connectionsCreated += 1;
      saved.smtpConnectionId = connectionId;
      writeMarker(markerPath, saved);
    }
  }
  if (smtp) saved.smtpConnectionId = smtp.id;

  const versions = await waitForPieceVersions(gql, waitMs);
  /** @type {Set<string>} */
  const missingLogged = new Set();
  /** @type {string[]} */
  const createdWorkflows = [];

  for (const plan of WORKFLOWS) {
    const existing = found.workflows[plan.key];
    if (existing) {
      saved.workflows[plan.key] = existing.id;
      continue;
    }
    if (
      remembered &&
      marker?.workflows?.[plan.key] !== undefined &&
      !options.force
    ) {
      log(
        `[grants-workflows] "${plan.name}" was created before and is gone now, so it is not created again. Run \`node scripts/seed-workflows.mjs --force\` to have it back.`,
      );
      continue;
    }

    const needed = piecesOf(plan);
    let missingPiece;
    for (const key of needed) {
      const version = versions[/** @type {keyof typeof versions} */ (key)];
      if (version === undefined) {
        missingPiece = key;
        break;
      }
    }
    if (missingPiece !== undefined) {
      if (!missingLogged.has(missingPiece)) {
        missingLogged.add(missingPiece);
        log(
          `[grants-workflows] the ${PIECES[/** @type {keyof typeof PIECES} */ (missingPiece)]} piece is not available yet; workflows that use it were skipped. Run \`node scripts/seed-workflows.mjs\` again once Switchboard has loaded it.`,
        );
      }
      continue;
    }
    if (needed.has("grants") && !grants) continue;
    if ((needed.has("grants") || needed.has("reactor")) && !reactor) continue;
    if (needed.has("smtp") && !smtp) continue;

    const workflowId = await createDocument(
      gql,
      "powerhouse/workflow",
      workflows.id,
      plan.name,
      signer,
    );
    const operations = workflowActions(plan, {
      versions,
      connectionId: grants?.id,
      reactorConnectionId: reactor?.id,
      mailConnectionId: smtp?.id,
      publishedAt: new Date().toISOString(),
      newId: () => randomUUID(),
    });
    await execute(gql, workflowId, operations, signer);
    saved.workflows[plan.key] = workflowId;
    found.workflows[plan.key] = { id: workflowId, state: {} };
    createdWorkflows.push(plan.key);
    writeMarker(markerPath, saved);
  }

  writeMarker(markerPath, saved);

  if (connectionsCreated > 0 || createdWorkflows.length > 0) {
    const pieces = [
      versions.grants && `grants ${versions.grants}`,
      versions.core && `core ${versions.core}`,
      versions.reactor && `reactor ${versions.reactor}`,
      versions.smtp && `smtp ${versions.smtp}`,
    ]
      .filter(Boolean)
      .join(", ");
    const made = [
      createdWorkflows.length > 0
        ? `${createdWorkflows.length} workflow${createdWorkflows.length === 1 ? "" : "s"}`
        : "",
      connectionsCreated > 0
        ? `${connectionsCreated} connection${connectionsCreated === 1 ? "" : "s"}`
        : "",
    ]
      .filter(Boolean)
      .join(" and ");
    log(
      `[grants-workflows] created ${made} in the Workflows drive${pieces ? ` (${pieces})` : ""}.`,
    );
  }

  const modelKeyHint =
    grantsCreated || (grants !== undefined && !grants.hasModelKey);
  if (modelKeyHint) {
    log(
      `[grants-workflows] jobs that ask a model fail until the "${GRANTS_CONNECTION_NAME}" connection has a real model key: open it in Workflow Studio (the Workflows drive), paste the key into "Model key" and save.`,
    );
  }
  if (
    grantsCreated &&
    s.priceInEurPerMillion === 0 &&
    s.priceOutEurPerMillion === 0
  ) {
    log(
      `[grants-workflows] model prices are 0, so the monthly AI spending limit counts no cost; set them in the "${GRANTS_CONNECTION_NAME}" connection.`,
    );
  }
  if (smtpCreated) {
    log(
      `[grants-workflows] Remind sends through SMTP ${s.smtpHost}:${s.smtpPort}; if the mail server requires sign-in, set Email and paste Password in the "${SMTP_CONNECTION_NAME}" connection in Workflow Studio.`,
    );
  }
  if (grantsCreated && s.erasureUrl === "") {
    log(
      `[grants-workflows] Clean up reports deleted personal files for an admin to erase; set "Erasure address" and "Erasure key" in the "${GRANTS_CONNECTION_NAME}" connection to let it ask the server directly.`,
    );
  }
  if (
    !s.egress &&
    (connectionsCreated > 0 || createdWorkflows.length > 0)
  ) {
    log(
      "[grants-workflows] PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES is not set: the workflow runtime refuses to call the vault, model, mail server or Switchboard on localhost until it is (127.0.0.1/32,::1/128, see .env.example).",
    );
  }

  const createdSomething =
    connectionsCreated > 0 || createdWorkflows.length > 0;
  const present = WORKFLOWS.some((/** @type {{ key: string }} */ plan) =>
    found.workflows[plan.key] !== undefined,
  );
  const outcome = createdSomething
    ? /** @type {const} */ ("created")
    : present
      ? /** @type {const} */ ("exists")
      : /** @type {const} */ ("skipped");
  return {
    outcome,
    workflowsDriveId: workflows.id,
    grantsConnectionId: grants?.id,
    reactorConnectionId: reactor?.id,
    smtpConnectionId: smtp?.id,
    workflows: Object.fromEntries(
      Object.entries(found.workflows).map(([key, workflow]) => [
        key,
        workflow.id,
      ]),
    ),
    createdWorkflows,
  };
}
