// @ts-check
/**
 * Give a Switchboard the Grant Management workflows and the connections they
 * need, in its Workflows drive. Every Switchboard built from
 * hosts/switchboard/host.js runs it once its drives are ready
 * (hosts/switchboard/plugins/grants-workflows.js); `node scripts/seed-workflows.mjs`
 * runs it by hand against any Switchboard.
 *
 * Two modes:
 * - Open: sign-in off and GRANTS_OPEN_MODE=1, for a developer's own machine.
 *   Local defaults fill what .env leaves out, and the workflows are switched on.
 * - Signed: sign-in on with a publisher token, or an explicit --token/--keypair.
 *   The publisher signs the actions the seed sends with `executeBatch` (the
 *   connections' settings and the workflows' steps, publish and status). The
 *   Switchboard itself signs the documents' creation (`createEmptyDocument`)
 *   and stores the placeholder secret (`createSecret`) on the token's
 *   authority. No local default applies: the app address must be given, and
 *   the workflows are created switched off unless GRANTS_SEED_TURN_ON=1.
 *
 * The publisher's key is never the Switchboard's own. The seed reads it only
 * from GRANTS_PUBLISHER_KEYPAIR (a file), GRANTS_PUBLISHER_KEY (inline JSON)
 * or --keypair, never from PH_RENOWN_PRIVATE_KEY or .ph/.keypair.json, which
 * is where the Switchboard keeps its identity, and it refuses to sign when the
 * key is the one the Switchboard signs as. A job's writes are signed by the
 * Switchboard; were the two keys one, a reducer could not tell a job from the
 * publisher (ADR 0005).
 *
 * Real keys never pass through here: paste the model key into the Grants
 * connection in Workflow Studio, which stores it encrypted, and the mail,
 * vault and erasure keys into their fields. Until the model key is real,
 * every step that asks a model fails at its first call.
 *
 * What exists is read from the drive itself, not from a file on one host's
 * disk. After the first run the seed offers a new workflow only if every
 * existing grants pin predates its introduction. Use `--force` to restore
 * a missing workflow that was already offered. Documents the
 * seed created and named but could not fill are filled on the next run rather
 * than created again.
 */
import { createPrivateKey, randomUUID, sign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isDotenvDisabled } from "@powerhousedao/shared/clis/project-env";
import {
  actionSignerIdentity,
  actionSigningTarget,
  serializeSignature,
  signActionV2,
} from "@powerhousedao/shared/document-model";
import dotenv from "dotenv";
// A plain import, so the package's server code can bundle this file (ADR 0048).
// Run by hand, the scripts load this file through jiti, which compiles the plan.
import * as workflowsModule from "../../pieces/grants/lib/workflows.js";

export const WORKFLOWS = workflowsModule.WORKFLOWS;
const {
  workflowActions,
  repinActions,
  rebuildActions,
  planFingerprint,
  installedFingerprint,
  withoutMail,
} = workflowsModule;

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

/**
 * The placeholder model key. A real one replaces it in Workflow Studio. The
 * grants piece's check refuses this text (`PLACEHOLDER_MODEL_KEY` in
 * `pieces/grants/lib/auth.ts`), so keep the two the same.
 */
export const LOCAL_TOKEN = "local-open-mode";
/** The label of the placeholder model key's secret, by which the seed knows it is still the placeholder. */
export const PLACEHOLDER_KEY_LABEL =
  "Grants model key (placeholder; paste the real key in Workflow Studio)";

/** How long the plugin waits, at most, before it looks at the drive a second time (see `seedWorkflows`). */
export const REPLICA_JITTER_MS = 5_000;

const on = (/** @type {string | undefined} */ value) =>
  /^(1|true|yes|on)$/i.test((value ?? "").trim());
const off = (/** @type {string | undefined} */ value) =>
  /^(0|false|no|off)$/i.test((value ?? "").trim());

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
 * What the environment asks for. Local defaults (an app, a vault, a mail
 * relay and a sender on this machine) fill in only in open mode; signed, a
 * setting the environment leaves out stays empty.
 * @param {NodeJS.ProcessEnv} env
 * @param {{ origin?: string, appUrl?: string, signed?: boolean }} [defaults]
 */
export function settingsFrom(env, defaults = {}) {
  const signed = defaults.signed === true;
  const openMode = !signed && on(env.GRANTS_OPEN_MODE) && !on(env.AUTH_ENABLED);
  const local = openMode;
  const appUrl = local ? (defaults.appUrl ?? "http://localhost:2179") : "";
  const smtpPort = numberSetting(env.GRANTS_SMTP_PORT, DEFAULT_SMTP_PORT);
  return {
    enabled: !off(env.GRANTS_SEED_WORKFLOWS),
    openMode,
    /** Whether new workflows are switched on: always in open mode, signed only when asked. */
    turnOn: openMode || on(env.GRANTS_SEED_TURN_ON),
    egress: (env.PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES ?? "").trim() !== "",
    modelEndpoint: env.GRANTS_MODEL_ENDPOINT?.trim() || DEFAULT_MODEL_ENDPOINT,
    modelName: env.GRANTS_MODEL_NAME?.trim() || DEFAULT_MODEL_NAME,
    reviewerModelName:
      env.GRANTS_REVIEWER_MODEL_NAME?.trim() || DEFAULT_REVIEWER_MODEL_NAME,
    priceInEurPerMillion: numberSetting(env.GRANTS_PRICE_IN_EUR_PER_MILLION, 0),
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
    // The vault on this Switchboard is read directly; an address is only for one elsewhere.
    vaultUrl: textSetting(env.GRANTS_VAULT_URL, ""),
    mailFrom: textSetting(env.GRANTS_MAIL_FROM, local ? DEFAULT_MAIL_FROM : ""),
    appUrl: textSetting(env.GRANTS_APP_URL, appUrl),
    /** Only named in a hint: the address goes into the connection with its admin key, in Workflow Studio. */
    erasureUrl: textSetting(env.GRANTS_ERASURE_URL, ""),
    smtpHost: env.GRANTS_SMTP_HOST?.trim() || (local ? DEFAULT_SMTP_HOST : ""),
    smtpPort:
      Number.isInteger(smtpPort) && smtpPort > 0 && smtpPort <= 65535
        ? smtpPort
        : DEFAULT_SMTP_PORT,
    smtpTls: on(env.GRANTS_SMTP_TLS),
    smtpEmail: textSetting(env.GRANTS_SMTP_EMAIL, ""),
  };
}

/**
 * The environment with the values of a `.env` file the shell did not set, read
 * as the Switchboard reads it (dotenv). A deployment's own environment wins, and
 * PH_NO_DOTENV=1 reads no file, as it does for the Switchboard.
 * @param {string} path
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {NodeJS.ProcessEnv}
 */
export function envWithDotEnv(path, env = process.env) {
  const merged = { ...env };
  if (isDotenvDisabled(env) || !existsSync(path)) return merged;
  const parsed = dotenv.parse(readFileSync(path, "utf8"));
  for (const [name, value] of Object.entries(parsed)) {
    if (merged[name] === undefined) merged[name] = value;
  }
  return merged;
}

/**
 * The GraphQL address of the Switchboard a plugin runs in: its bound host
 * (loopback when it listens on every address) and its base path.
 * @param {{ port: number, host?: string, basePath?: string, https?: boolean }} server
 */
export function localGraphqlUrl(server) {
  const bound = (server.host ?? "").trim();
  const host =
    bound === "" || bound === "0.0.0.0" || bound === "::" || bound === "[::]"
      ? "127.0.0.1"
      : bound.includes(":") && !bound.startsWith("[")
        ? `[${bound}]`
        : bound;
  const base = (server.basePath ?? "")
    .trim()
    .replace(/^\/*/, "/")
    .replace(/\/+$/, "");
  return `${server.https ? "https" : "http"}://${host}:${server.port}${base}/graphql`;
}

/**
 * @typedef {(query: string, variables?: Record<string, unknown>) => Promise<any>} Gql
 * @typedef {{ type: string, input: any }} Op
 * @typedef {{
 *   user: { address: string, networkId: string, chainId: number },
 *   app: { name: string, key: string },
 *   signAction: (action: any, target: { documentId: string, branch: string }) => Promise<any>,
 * }} ActionSigner
 */

/**
 * The Switchboard's origin from `--url`, which may be the origin or its
 * GraphQL address: the guides give both, and the scripts add `/graphql`.
 * @param {string} url @returns {string}
 */
export function switchboardOrigin(url) {
  return url
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/graphql$/, "");
}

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
    /** @type {{ data?: any, errors?: Array<{ message: string }> } | undefined} */
    let body;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    if (body?.errors?.length) {
      throw new Error(body.errors.map((e) => e.message).join("; "));
    }
    if (!response.ok || body === undefined) {
      throw new Error(`HTTP ${response.status} from ${url}`);
    }
    return body.data;
  };
}

/** True for an answer that no retry can change: the caller is not let in. */
const refusedAccess = (/** @type {unknown} */ error) =>
  /\bHTTP 40[13]\b|unauthori[sz]ed|forbidden|not authenticated/i.test(
    String(error),
  );

/**
 * The claims of a bearer token, refused when it is not one or has expired.
 * @param {string} token
 * @param {number} [now]
 */
export function tokenClaims(token, now = Date.now()) {
  const part = token.split(".")[1];
  if (!part) throw new Error("The publisher's access token is not a JWT.");
  let claims;
  try {
    claims = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
  } catch {
    throw new Error("The publisher's access token's payload cannot be read.");
  }
  if (typeof claims?.exp === "number" && claims.exp * 1000 <= now) {
    throw new Error(
      `The publisher's access token expired on ${new Date(claims.exp * 1000).toISOString()}. Make a new one with \`ph access-token\` as the publisher.`,
    );
  }
  return claims;
}

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** @param {Uint8Array} bytes */
function base58btc(bytes) {
  let value = 0n;
  for (const byte of bytes) value = value * 256n + BigInt(byte);
  let text = "";
  while (value > 0n) {
    text = BASE58[Number(value % 58n)] + text;
    value /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) break;
    text = `1${text}`;
  }
  return text;
}

/**
 * The did:key of a P-256 key, from its JWK's public coordinates, as Renown
 * names an app key (multicodec p256-pub, compressed point, base58btc).
 * @param {{ x?: unknown, y?: unknown }} jwk
 */
export function didOfP256Jwk(jwk) {
  if (typeof jwk?.x !== "string" || typeof jwk?.y !== "string") {
    throw new Error("The publisher key is not a P-256 key.");
  }
  const x = Buffer.from(jwk.x, "base64url");
  const y = Buffer.from(jwk.y, "base64url");
  if (x.length !== 32 || y.length !== 32) {
    throw new Error("The publisher key is not a P-256 key.");
  }
  const bytes = new Uint8Array(2 + 33);
  bytes.set([0x80, 0x24], 0);
  bytes[2] = (y[31] & 1) === 1 ? 0x03 : 0x02;
  bytes.set(x, 3);
  return `did:key:z${base58btc(bytes)}`;
}

/**
 * The publisher's private JWK, from a file or inline JSON, never from where
 * the Switchboard keeps its own. Errors never repeat the key's text.
 * @param {{ keypairPath?: string, env: NodeJS.ProcessEnv }} options
 */
function publisherJwk({ keypairPath, env }) {
  const inline = (env.GRANTS_PUBLISHER_KEY ?? "").trim();
  const path =
    keypairPath ?? ((env.GRANTS_PUBLISHER_KEYPAIR ?? "").trim() || undefined);
  /** @param {any} saved */
  const privateOf = (saved) => saved?.keyPair?.privateKey ?? saved?.privateKey;
  if (path === undefined && inline !== "") {
    let saved;
    try {
      saved = JSON.parse(inline);
    } catch {
      throw new Error("GRANTS_PUBLISHER_KEY is not valid JSON.");
    }
    const jwk = privateOf(saved);
    if (!jwk) throw new Error("GRANTS_PUBLISHER_KEY holds no private key.");
    return jwk;
  }
  if (path === undefined) {
    throw new Error(
      "No publisher key. Set GRANTS_PUBLISHER_KEYPAIR to the publisher's keypair file (or GRANTS_PUBLISHER_KEY to its JSON), or pass --keypair. The Switchboard's own key (PH_RENOWN_PRIVATE_KEY, .ph/.keypair.json) is never used.",
    );
  }
  const file = resolve(path);
  if (!existsSync(file)) throw new Error(`No publisher key at ${file}.`);
  let saved;
  try {
    saved = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error(`The publisher key at ${file} is not a JSON keypair.`);
  }
  const jwk = privateOf(saved);
  if (!jwk) throw new Error(`No private key in ${file}.`);
  return jwk;
}

/**
 * A bearer token for the publisher, made from its key and Renown login the
 * way `ph access-token` makes one, with no network call (ADR 0048). Null
 * when GRANTS_PUBLISHER_KEY holds no login. Errors never repeat the key's text.
 * @param {NodeJS.ProcessEnv} env
 * @param {{ now?: number, seconds?: number }} [options]
 * @returns {string | null}
 */
export function tokenFromPublisherKey(
  env,
  { now = Date.now(), seconds = 3600 } = {},
) {
  const inline = (env.GRANTS_PUBLISHER_KEY ?? "").trim();
  if (inline === "") return null;
  /** @type {any} */
  let saved;
  try {
    saved = JSON.parse(inline);
  } catch {
    throw new Error("GRANTS_PUBLISHER_KEY is not valid JSON.");
  }
  const user = saved?.user;
  if (user === undefined || user === null) return null;
  const jwk = saved?.keyPair?.privateKey ?? saved?.privateKey;
  if (typeof jwk?.d !== "string") {
    throw new Error("GRANTS_PUBLISHER_KEY holds no private key.");
  }
  if (
    typeof user.address !== "string" ||
    typeof user.networkId !== "string" ||
    typeof user.chainId !== "number"
  ) {
    throw new Error(
      "GRANTS_PUBLISHER_KEY's Renown login names no address, network or chain.",
    );
  }
  const expires = Date.parse(user.credential?.expirationDate ?? "");
  if (Number.isFinite(expires) && expires <= now) {
    throw new Error(
      `The publisher's Renown login expired on ${new Date(expires).toISOString().slice(0, 10)}. Run ph login as the publisher and put the new login in GRANTS_PUBLISHER_KEY.`,
    );
  }
  const did = didOfP256Jwk(jwk);
  const part = (/** @type {unknown} */ value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const signing = `${part({ alg: "ES256", typ: "JWT" })}.${part({
    exp: Math.floor(now / 1000) + seconds,
    vc: {
      "@context": ["https://www.w3.org/2018/credentials/v1"],
      type: ["VerifiableCredential"],
      credentialSubject: {
        chainId: user.chainId,
        networkId: user.networkId,
        address: user.address,
      },
    },
    sub: did,
    iss: did,
  })}`;
  const signature = sign("sha256", Buffer.from(signing), {
    key: createPrivateKey({ key: jwk, format: "jwk" }),
    dsaEncoding: "ieee-p1363",
  });
  return `${signing}.${signature.toString("base64url")}`;
}

/**
 * A signer for the seed's actions, from the publisher's bearer token and the
 * publisher's own keypair. The token names the address and the app DID; the
 * keypair signs each action and must be the key the token was made with.
 * @param {{ token: string, keypairPath?: string, env?: NodeJS.ProcessEnv, now?: number }} options
 * @returns {Promise<ActionSigner>}
 */
export async function publisherSigner({
  token,
  keypairPath,
  env = process.env,
  now = Date.now(),
}) {
  const claims = tokenClaims(token, now);
  const subject = claims?.vc?.credentialSubject ?? claims?.credentialSubject;
  const address = typeof subject?.address === "string" ? subject.address : "";
  const key = typeof claims?.iss === "string" ? claims.iss : "";
  if (address === "" || key === "") {
    throw new Error(
      "The publisher's access token names no address or app key.",
    );
  }
  const privateJwk = publisherJwk({ keypairPath, env });
  if (didOfP256Jwk(privateJwk) !== key) {
    throw new Error(
      "The publisher's access token was made with another key than the publisher key: run `ph access-token` as the publisher.",
    );
  }
  let privateKey;
  try {
    privateKey = await crypto.subtle.importKey(
      "jwk",
      privateJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign"],
    );
  } catch {
    throw new Error("The publisher key is not a P-256 private key.");
  }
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
 * The identity the Switchboard signs its own writes with, a job's included.
 * @param {Gql} gql
 * @returns {Promise<{ key: string | null, address: string | null }>}
 */
export async function switchboardIdentity(gql) {
  const data = await gql(
    `query { workflowRuntime { reactorIdentity { address key } } }`,
  );
  const identity = data?.workflowRuntime?.reactorIdentity ?? {};
  return {
    key:
      typeof identity.key === "string" && identity.key !== ""
        ? identity.key
        : null,
    address:
      typeof identity.address === "string" && identity.address !== ""
        ? identity.address
        : null,
  };
}

/**
 * Refuses a publisher who is the Switchboard: the same app key, or the same
 * person's address on the Switchboard's identity.
 * @param {ActionSigner} signer
 * @param {{ key: string | null, address: string | null }} server
 */
export function assertPublisherIsNotSwitchboard(signer, server) {
  if (server.key === null) {
    throw new Error(
      "Not signing: the Switchboard does not say which identity it signs with (workflowRuntime.reactorIdentity), so the seed cannot check that the publisher is someone else.",
    );
  }
  if (signer.app.key === server.key) {
    throw new Error(
      `Not signing: the publisher key is the Switchboard's own (${server.key}). A job's writes are signed by the Switchboard, so a reducer could not tell a job from the publisher. Give the publisher a keypair of its own (GRANTS_PUBLISHER_KEYPAIR) and a token made with it.`,
    );
  }
  if (
    server.address !== null &&
    server.address.toLowerCase() === signer.user.address.toLowerCase()
  ) {
    throw new Error(
      "Not signing: the Switchboard is signed in with the publisher's own address, so a job would act as the publisher. Give the Switchboard an identity that is no person's.",
    );
  }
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

/**
 * True for an address on this machine: localhost, 127.0.0.0/8 or ::1.
 * @param {string} url
 */
export function isLoopbackUrl(url) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  host = host.replace(/^\[|\]$/g, "");
  return (
    host === "localhost" ||
    host === "::1" ||
    host === "0:0:0:0:0:0:0:1" ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  );
}

/**
 * Writing unsigned lets the Switchboard sign and switch on every workflow as
 * itself. On a server that checks permissions the jobs would then lose their
 * access, and on another machine nobody checked what it checks. So unsigned
 * is only for a Switchboard on this machine that says it checks nothing.
 * @param {string} graphqlUrl
 */
function assertUnsignedHere(graphqlUrl) {
  if (!isLoopbackUrl(graphqlUrl)) {
    throw new Error(
      `Not writing unsigned to ${graphqlUrl}: it isn't this machine, and the workflows would run as the Switchboard instead of the publisher. Sign as the workflow publisher (--token and --keypair), as SETUP.md describes.`,
    );
  }
}

/**
 * On this machine the Switchboard is the person's own, so writing unsigned
 * is allowed even when it checks permissions: the workflows then run as the
 * Switchboard's identity, which locally is usually the person's own key. It
 * warns, so someone whose Switchboard has a key of its own can check that
 * key has access to the grants drives.
 * @param {Gql} gql
 * @param {string} graphqlUrl
 * @param {(line: string) => void} log
 */
async function warnUnsigned(gql, graphqlUrl, log) {
  /** @type {unknown} */
  let enforced;
  try {
    const data = await gql(`query { workflowRuntime { authEnforcement } }`);
    enforced = data?.workflowRuntime?.authEnforcement;
  } catch {
    enforced = undefined;
  }
  if (enforced !== false) {
    log(
      `[grants-workflows] Writing unsigned to ${graphqlUrl}: the Switchboard ${enforced === true ? "checks document permissions" : "didn't say whether it checks document permissions"}, so the workflows run as its own identity. That works when its identity is yours or an admin's; otherwise give it access to the grants drives, or sign as the workflow publisher (--token and --keypair).`,
    );
  }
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
 * Who signed the latest publish of a workflow, in lower case: a run acts as
 * that person. Null for a publish nobody signed; undefined when the workflow
 * was never published or the Switchboard can't say, so the caller leaves it be.
 * @param {Gql} gql @param {string} id
 * @returns {Promise<string | null | undefined>}
 */
export async function lastPublisher(gql, id) {
  /** @type {string | null | undefined} */
  let last;
  /** @type {string | undefined} */
  let cursor;
  try {
    // A cap, so a Switchboard that keeps answering "more" can't hold the seed.
    for (let page = 0; page < 20; page += 1) {
      const data = await gql(
        `query($id: String!, $cursor: String) { document(idOrSlug: $id) { document { operations(filter: { scopes: ["global"], actionTypes: ["PUBLISH_WORKFLOW"] }, paging: { limit: 100, cursor: $cursor }) { items { action { type context { signer { user { address } } } } } hasNextPage cursor } } } }`,
        { id, cursor },
      );
      const operations = data?.document?.document?.operations;
      if (!Array.isArray(operations?.items)) return undefined;
      for (const item of operations.items) {
        if (item?.action?.type !== "PUBLISH_WORKFLOW") continue;
        const address = item.action.context?.signer?.user?.address;
        last =
          typeof address === "string" && address !== ""
            ? address.toLowerCase()
            : null;
      }
      if (!operations.hasNextPage || !operations.cursor) return last;
      cursor = operations.cursor;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/** The editor that marks a drive as Workflow Studio's, as `grant-management` marks a Grant drive (ADR 0023). */
export const STUDIO_EDITOR = "workflow-studio";

/** The drive the seed makes when a Switchboard has no Workflow Studio drive at all. */
export const NEW_STUDIO = Object.freeze({
  name: "Grants workflows",
  slug: "grants-workflows",
});

/**
 * Every Workflow Studio drive the caller may read, found by its preferred
 * editor, whatever its slug.
 * @param {Gql} gql
 * @returns {Promise<Array<{ id: string, slug: string | null, name: string }>>}
 */
export async function studioDrives(gql) {
  /** @type {Array<{ id: string, slug: string | null, name: string }>} */
  const studios = [];
  /** @type {string | undefined} */
  let cursor;
  // A cap, so a Switchboard that keeps answering "more" can't hold the seed.
  for (let page = 0; page < 50; page += 1) {
    const data = await gql(
      `query($cursor: String) { findDocuments(search: { type: "powerhouse/document-drive" }, paging: { limit: 100, cursor: $cursor }) { items { id slug name preferredEditor } hasNextPage cursor } }`,
      { cursor },
    );
    /** @type {{ items: Array<{ id: string, slug: string | null, name: string, preferredEditor: string | null }>, hasNextPage?: boolean, cursor?: string | null }} */
    const result = data.findDocuments;
    for (const item of result.items) {
      if (item.preferredEditor === STUDIO_EDITOR) {
        studios.push({ id: item.id, slug: item.slug, name: item.name });
      }
    }
    if (!result.hasNextPage || !result.cursor) break;
    cursor = result.cursor;
  }
  return studios;
}

/**
 * The Workflow Studio drive to seed, when nobody named one. One studio is
 * used as it is. Of several, the one already holding Grant workflows is used;
 * otherwise the seed stops and asks for `--drive`, since it can't tell which
 * the team meant. With none, it waits for one (under `ph run` the workflows
 * plugin makes it after the hooks), and then, if `createDrive`, makes
 * {@link NEW_STUDIO}.
 * @param {Gql} gql
 * @param {{ waitMs: number, createDrive: boolean, log: (line: string) => void }} options
 * @returns {Promise<string>} the drive's id
 */
async function chooseStudio(gql, { waitMs, createDrive, log }) {
  const until = Date.now() + waitMs;
  for (;;) {
    const studios = await studioDrives(gql);
    if (studios.length === 1) return studios[0].id;
    if (studios.length > 1) {
      const holding = [];
      for (const studio of studios) {
        const found = await findExisting(
          gql,
          await readDocument(gql, studio.id),
        );
        if (
          Object.keys(found.workflows).length + found.otherGrantsWorkflows >
          0
        )
          holding.push(studio);
      }
      if (holding.length === 1) return holding[0].id;
      const names = studios
        .map((studio) => `"${studio.name}" (${studio.slug ?? studio.id})`)
        .join(", ");
      throw new Error(
        `this Switchboard has ${studios.length} Workflow Studio drives, ${names}, and ${holding.length === 0 ? "none holds" : "more than one holds"} Grant workflows. Name the one to use with --drive or GRANTS_WORKFLOWS_DRIVE.`,
      );
    }
    if (Date.now() >= until) break;
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  if (!createDrive) {
    throw new Error(
      `no Workflow Studio drive after ${Math.round(waitMs / 1000)} s. Create one in Connect, or run \`node scripts/seed-workflows.mjs\`, which makes "${NEW_STUDIO.name}" when there is none.`,
    );
  }
  const data = await gql(
    `mutation($name: String!, $slug: String!) { DocumentDrive { createDocument(name: $name, slug: $slug, preferredEditor: "${STUDIO_EDITOR}") { id } } }`,
    { name: NEW_STUDIO.name, slug: NEW_STUDIO.slug },
  );
  /** @type {string} */
  const id = data.DocumentDrive.createDocument.id;
  log(
    `[grants-workflows] this Switchboard had no Workflow Studio drive, so the seed made "${NEW_STUDIO.name}" (${NEW_STUDIO.slug}).`,
  );
  return id;
}

/**
 * A drive, once the Switchboard has created it: under `ph run` its drives come
 * after the plugins' hooks. A refused caller is not asked again.
 * @param {Gql} gql @param {string} slug @param {number} waitMs
 */
async function waitForDrive(gql, slug, waitMs) {
  const until = Date.now() + waitMs;
  for (;;) {
    try {
      return await readDocument(gql, slug);
    } catch (error) {
      if (refusedAccess(error)) {
        throw new Error(
          `the Switchboard refused to show the "${slug}" drive: ${String(error)}. Check the publisher's token and its access.`,
        );
      }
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
 * Dispatch `ops` in their order, as one job, and fail unless every action was
 * applied: `execute` reports a reducer's rejection as success, so the seed uses
 * `executeBatch`, which returns each action's outcome. The reactor orders a
 * batch by timestamp and then by action id, so the actions are one millisecond
 * apart. With a signer, every action carries its signature; without one,
 * Switchboard signs as itself.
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
    actions.push(signer ? await signedActionFor(action, id, signer) : action);
  }
  const data = await gql(
    `mutation($jobs: [ExecutionJobInput!]!) { executeBatch(jobs: $jobs) { jobs { key job { status result error errorName } } } }`,
    {
      jobs: [
        {
          key: "seed",
          documentIdOrSlug: id,
          scope: "global",
          branch: "main",
          actions,
          dependsOn: [],
        },
      ],
    },
  );
  const job = data?.executeBatch?.jobs?.[0]?.job;
  if (!job) throw new Error(`no outcome came back for ${id}`);
  if (job.status === "FAILED") {
    throw new Error(
      `${id} refused the seed's actions: ${[job.errorName, job.error].filter(Boolean).join(": ") || "the job failed"}`,
    );
  }
  /** @type {{ allApplied?: boolean, actions?: Array<{ kind?: string, message?: string, index?: number }> }} */
  const result =
    typeof job.result === "string"
      ? JSON.parse(job.result)
      : (job.result ?? {});
  if (result.allApplied !== true) {
    const rejected = (result.actions ?? [])
      .filter((outcome) => outcome.kind !== "applied")
      .map((outcome) => {
        const type = plain.find(
          (action) => action.id === /** @type {any} */ (outcome).actionId,
        )?.type;
        return `${type ?? "an action"}: ${outcome.message ?? outcome.kind ?? "rejected"}`;
      });
    throw new Error(
      `${id} rejected ${rejected.length > 0 ? rejected.join("; ") : "the seed's actions"}`,
    );
  }
}

/**
 * A new document in the drive, under a readable name: `createEmptyDocument`
 * names the drive's entry after the id. The name is set at once, so a run that
 * stops before the document is filled leaves an entry the next run finds.
 * @param {Gql} gql @param {string} documentType @param {string} driveId @param {string} name
 * @param {ActionSigner} [signer]
 */
export async function createDocument(gql, documentType, driveId, name, signer) {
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
 * Runs the connection's check, which stores its status on it. A server
 * without the check, or a check that fails to run, leaves the status as it
 * was.
 * @param {Gql} gql @param {string} connectionId
 */
export async function checkConnection(gql, connectionId) {
  try {
    await gql(
      `mutation($id: String!) { workflowRuntime { checkConnection(connectionId: $id) { ok } } }`,
      { id: connectionId },
    );
  } catch {
    // The status stays unchecked; the top bar says so.
  }
}

/**
 * What the server says of a secret, never its value: its label, version and
 * when it last changed. Null when it says nothing.
 * @param {Gql} gql @param {string} ref
 * @returns {Promise<{ label?: string | null, version?: number | null, updatedAt?: string | null } | null>}
 */
async function secretInfo(gql, ref) {
  try {
    const data = await gql(
      `query($ref: String!) { workflowRuntime { secret(ref: $ref) { label version updatedAt } } }`,
      { ref },
    );
    return data?.workflowRuntime?.secret ?? null;
  } catch {
    return null;
  }
}

/**
 * True while a secret is the seed's placeholder: its label and first version.
 * Unknown (the server does not say) counts as not.
 * @param {Awaited<ReturnType<typeof secretInfo>>} secret
 */
function isPlaceholderSecret(secret) {
  return (
    secret?.label === PLACEHOLDER_KEY_LABEL &&
    (secret.version === undefined ||
      secret.version === null ||
      Number(secret.version) <= 1)
  );
}

/**
 * The non-secret fields of the Grants connection, omitting optional fields left
 * empty so the connection form keeps its own empty state for them. The erasure
 * address is never set here: the connection is refused with an erasure address
 * and no admin key, and the key is only ever pasted in Workflow Studio.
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

/**
 * A workflow's operations with the status the seed was asked for: the plan
 * ends by switching it on; switched off, it is published and DISABLED.
 * @param {Op[]} ops @param {boolean} turnOn
 * @returns {Op[]}
 */
export function withStatus(ops, turnOn) {
  return ops.map((op) =>
    op.type === "SET_WORKFLOW_STATUS"
      ? { type: op.type, input: { status: turnOn ? "ENABLED" : "DISABLED" } }
      : op,
  );
}

/** How long the seed waits for the registry's SMTP piece before skipping Remind for now. */
export const SMTP_VERSION_WAIT_MS = 15_000;

/** How long the seed asks for the workflow runtime before it takes workflows to be off. */
export const RUNTIME_WAIT_MS = 60_000;

/**
 * Whether the workflow runtime answers at all. A Switchboard with workflows
 * off has no `workflowRuntime`. One that is starting may not have it yet: the
 * runtime adds its GraphQL just after the rest, so the seed a package starts
 * on load can ask first. So it asks again for a while before it gives up.
 * @param {Gql} gql
 * @param {number} waitMs
 */
async function runtimeAnswers(gql, waitMs) {
  const until = Date.now() + Math.min(waitMs, RUNTIME_WAIT_MS);
  for (;;) {
    try {
      await gql(`query { workflowRuntime { health } }`);
      return true;
    } catch (error) {
      if (!/Cannot query field "workflowRuntime"/.test(String(error))) {
        return true;
      }
    }
    if (Date.now() >= until) return false;
    await new Promise((resolve) =>
      setTimeout(resolve, Math.min(2_000, Math.max(0, until - Date.now()))),
    );
  }
}

/**
 * Ask for each piece's version, retrying while the workflow runtime finishes
 * loading pieces. A missing piece leaves its version out of the result. The
 * optional SMTP piece gets a short wait; a registry that cannot be reached
 * must not hold up the other workflows. Also names the jobs the server's
 * grants piece has, when it says, so no workflow is moved onto a version
 * that lacks one of its jobs.
 * @param {Gql} gql
 * @param {number} waitMs
 */
async function waitForPieceVersions(gql, waitMs) {
  /** @type {{ grants?: string, core?: string, reactor?: string, smtp?: string }} */
  const versions = {};
  /** @type {Set<string> | undefined} */
  let grantsActions;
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
        const answer = data?.workflowRuntime?.pieceActions;
        const version = answer?.version;
        if (typeof version === "string" && version !== "") {
          versions[key] = version;
          if (key === "grants" && Array.isArray(answer.actions)) {
            grantsActions = new Set(
              answer.actions
                .map((/** @type {{ name?: unknown }} */ action) => action?.name)
                .filter(
                  (/** @type {unknown} */ name) => typeof name === "string",
                ),
            );
          }
        }
      } catch {
        // A piece the registry cannot answer for is asked about again until its wait ends.
      }
    }
    first = false;
    const requiredReady = Boolean(
      versions.grants && versions.core && versions.reactor,
    );
    const smtpSettled = versions.smtp !== undefined || Date.now() >= smtpUntil;
    if (requiredReady && smtpSettled) return { versions, grantsActions };
    if (Date.now() >= until) return { versions, grantsActions };
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

/**
 * @typedef {import("../../pieces/grants/lib/workflows.js").PublishOptions} PublishOptions
 * @typedef {"grants" | "reactor" | "smtp"} ConnectionKind
 * @typedef {{
 *   id: string,
 *   state: any,
 *   hasModelKey?: boolean,
 *   modelKeyRef?: string,
 *   hasPassword?: boolean,
 * }} FoundConnection
 * @typedef {{ id: string, state: any }} FoundWorkflow
 * @typedef {{
 *   grants?: FoundConnection,
 *   reactor?: FoundConnection,
 *   smtp?: FoundConnection,
 *   workflows: Record<string, FoundWorkflow>,
 *   otherGrantsWorkflows: number,
 *   everyWorkflow: Array<{ id: string, name: string, status?: string, trigger: { config?: any }, steps: any[] }>,
 *   emptyConnections: Partial<Record<ConnectionKind, string>>,
 *   emptyWorkflows: Record<string, string>,
 *   seedNodeIds: string[],
 *   connectionIdsInUse: Set<string>,
 *   connectionIds: Set<string>,
 * }} Found
 */

const CONNECTION_NAMES = Object.freeze({
  grants: GRANTS_CONNECTION_NAME,
  reactor: REACTOR_CONNECTION_NAME,
  smtp: SMTP_CONNECTION_NAME,
});

/**
 * What tells one plan's workflow from another after a rename: its trigger,
 * the operation it starts on, and the grants jobs it runs. A schedule's hour
 * and the core steps between the jobs are left out, so a rescheduled
 * workflow, or one built from an older plan, is still found.
 * @param {{ triggerName?: unknown, config?: any }} trigger
 * @param {Array<{ pieceName?: unknown, actionName?: unknown }>} steps
 */
function shapeOf(trigger, steps) {
  const config = trigger?.config ?? {};
  return [
    String(trigger?.triggerName ?? ""),
    typeof config.actionType === "string" ? config.actionType : "",
    steps
      .filter((step) => step.pieceName === PIECES.grants)
      .map((step) => String(step.actionName ?? ""))
      .sort()
      .join(","),
  ].join("|");
}

/** @type {Map<string, string[]>} */
const PLAN_KEYS_BY_SHAPE = new Map();
for (const plan of WORKFLOWS) {
  const shape = shapeOf(
    { triggerName: plan.trigger.name, config: plan.trigger.config },
    plan.steps.map(
      (/** @type {{ name: string, piece: keyof typeof PIECES }} */ step) => ({
        pieceName: PIECES[step.piece],
        actionName: step.name,
      }),
    ),
  );
  PLAN_KEYS_BY_SHAPE.set(shape, [
    ...(PLAN_KEYS_BY_SHAPE.get(shape) ?? []),
    plan.key,
  ]);
}

/**
 * The connections and workflows in the drive that are the seed's, found by
 * what they are rather than by a record kept elsewhere: connections by
 * connector, workflows by name or, after a rename, by their shape. Entries the
 * seed created and named but could not fill are listed to be filled.
 * @param {Gql} gql
 * @param {{ state: any }} workflowsDrive
 * @returns {Promise<Found>}
 */
async function findExisting(gql, workflowsDrive) {
  /** @type {Found} */
  const found = {
    workflows: {},
    otherGrantsWorkflows: 0,
    everyWorkflow: [],
    emptyConnections: {},
    emptyWorkflows: {},
    seedNodeIds: [],
    connectionIdsInUse: new Set(),
    connectionIds: new Set(),
  };
  /** @type {Array<{ id: string, name?: string, documentType?: string }>} */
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
      if (
        document.documentType !== node.documentType ||
        !document.state?.global
      )
        throw new Error("Missing document state");
    } catch (cause) {
      throw new Error(
        `Cannot read ${node.documentType} ${node.id} in the Workflows drive. Check access and retry before seeding.`,
        { cause },
      );
    }
    const global = document.state.global;
    const nodeName = String(node.name ?? "");
    if (document.documentType === "powerhouse/connection") {
      found.connectionIds.add(document.id);
      const connector = String(global.connectorId ?? "");
      const packageName = connector.split("#")[0] ?? "";
      const secretRef = (/** @type {string} */ name) =>
        (global.secretRefs ?? []).find(
          (/** @type {{ name?: unknown }} */ ref) => ref.name === name,
        );
      if (connector === "" && String(global.name ?? "") === "") {
        const kind = /** @type {ConnectionKind | undefined} */ (
          Object.entries(CONNECTION_NAMES).find(
            ([, name]) => name === nodeName,
          )?.[0]
        );
        if (kind && found.emptyConnections[kind] === undefined) {
          found.emptyConnections[kind] = document.id;
          found.seedNodeIds.push(document.id);
        }
        continue;
      }
      if (packageName === PIECES.grants && !found.grants) {
        const ref = secretRef("modelKey");
        found.grants = {
          id: document.id,
          state: global,
          hasModelKey: ref !== undefined,
          ...(typeof ref?.ref === "string" ? { modelKeyRef: ref.ref } : {}),
        };
        found.seedNodeIds.push(document.id);
      }
      if (connector === CONNECTORS.reactor && !found.reactor) {
        found.reactor = { id: document.id, state: global };
        found.seedNodeIds.push(document.id);
      }
      if (packageName === PIECES.smtp && !found.smtp) {
        found.smtp = {
          id: document.id,
          state: global,
          hasPassword: secretRef("password") !== undefined,
        };
        found.seedNodeIds.push(document.id);
      }
      continue;
    }
    const name = String(global.name ?? "");
    /** @type {any[]} */
    const steps = Array.isArray(global.steps) ? global.steps : [];
    if (name === "" && steps.length === 0 && !global.trigger) {
      const plan = WORKFLOWS.find(
        (/** @type {{ name: string }} */ each) => each.name === nodeName,
      );
      if (plan && found.emptyWorkflows[plan.key] === undefined) {
        found.emptyWorkflows[plan.key] = document.id;
        found.seedNodeIds.push(document.id);
      }
      continue;
    }
    for (const block of [global.trigger, ...steps]) {
      if (typeof block?.connectionId === "string") {
        found.connectionIdsInUse.add(block.connectionId);
      }
      if (typeof block?.reactorConnectionId === "string") {
        found.connectionIdsInUse.add(block.reactorConnectionId);
      }
    }
    found.everyWorkflow.push({
      id: document.id,
      name,
      status: global.status,
      trigger: { config: global.trigger?.config },
      steps,
    });
    const byName = WORKFLOWS.find(
      (/** @type {{ name: string }} */ plan) => plan.name === name,
    )?.key;
    const byShape = PLAN_KEYS_BY_SHAPE.get(shapeOf(global.trigger, steps));
    const key =
      byName ??
      (byShape?.length === 1 && byShape[0] !== undefined
        ? byShape[0]
        : undefined);
    const usesGrants = steps.some((step) => step?.pieceName === PIECES.grants);
    if (key && !found.workflows[key]) {
      found.workflows[key] = { id: document.id, state: global };
      found.seedNodeIds.push(document.id);
    } else if (usesGrants) {
      found.otherGrantsWorkflows += 1;
      found.seedNodeIds.push(document.id);
    }
  }
  return found;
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

/** Compare exact release pins numerically. Unknown pins cannot prove an upgrade.
 * @param {unknown} pin
 * @param {string} since
 */
function olderPin(pin, since) {
  if (typeof pin !== "string" || !/^\d+\.\d+\.\d+$/.test(pin)) return false;
  const have = pin.split(".").map(Number);
  const added = since.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (have[i] !== added[i]) return have[i] < added[i];
  }
  return false;
}

const FORCE_HINT =
  "Run `node scripts/seed-workflows.mjs --force` to create it.";

/**
 * Seed the Workflows drive. Options:
 * - `signed`: sign even when the environment says open mode (an explicit --token or --keypair).
 * - `force`: create what is missing although other Grant workflows exist.
 * - `drive`: the slug or id of Workflow Studio's drive (or set
 *   GRANTS_WORKFLOWS_DRIVE). Without it the seed finds the Workflow Studio
 *   drive by its preferred editor; see `chooseStudio`.
 * - `createDrive`: make a Workflow Studio drive when the Switchboard has
 *   none. Run by hand, the seed does; the host plugin waits for the one
 *   the workflows plugin makes.
 * - `unsigned`: send the writes with the bearer token and no publisher
 *   signature, so the Switchboard signs them. Only for a local stack with
 *   no workflow publisher (`scripts/update-workflows.mjs`): refused unless
 *   the address is this machine and the Switchboard checks no permissions.
 * - `jitterMs`: wait up to this long and look at the drive again before a first
 *   creation, so two Switchboards starting together don't both create.
 * @param {{
 *   graphqlUrl: string,
 *   origin: string,
 *   appUrl?: string,
 *   env?: NodeJS.ProcessEnv,
 *   token?: string,
 *   keypairPath?: string,
 *   signer?: ActionSigner,
 *   signed?: boolean,
 *   log?: (line: string) => void,
 *   waitMs?: number,
 *   jitterMs?: number,
 *   force?: boolean,
 *   unsigned?: boolean,
 *   drive?: string,
 *   createDrive?: boolean,
 * }} options
 * @returns {Promise<{
 *   outcome: "skipped" | "exists" | "created",
 *   workflowsDriveId?: string,
 *   grantsConnectionId?: string,
 *   reactorConnectionId?: string,
 *   smtpConnectionId?: string,
 *   workflows?: Record<string, string>,
 *   createdWorkflows?: string[],
 *   repinned?: string[],
 *   republished?: string[],
 *   rebuilt?: string[],
 *   held?: string[],
 *   failed?: string[],
 *   retired?: string[],
 *   missing?: string[],
 *   turnedOn?: boolean,
 * }>}
 */
export async function seedWorkflows(options) {
  const {
    graphqlUrl,
    origin,
    env = process.env,
    log = console.log,
    waitMs = 180_000,
    jitterMs = 0,
    force = false,
  } = options;
  const signedAsked = options.signed === true;
  const s = settingsFrom(env, {
    origin,
    ...(options.appUrl !== undefined ? { appUrl: options.appUrl } : {}),
    signed: signedAsked,
  });
  if (!s.enabled) return { outcome: "skipped" };
  if (!s.openMode && !signedAsked && !on(env.AUTH_ENABLED)) {
    log(
      "[grants-workflows] skipped: the workflows and connections are created with sign-in off and GRANTS_OPEN_MODE=1, or signed by a publisher (GRANTS_PUBLISHER_TOKEN and GRANTS_PUBLISHER_KEYPAIR; see SETUP.md).",
    );
    return { outcome: "skipped" };
  }

  /** @type {ActionSigner | undefined} */
  let signer;
  let token = "";
  if (!s.openMode) {
    token = (options.token ?? env.GRANTS_PUBLISHER_TOKEN ?? "").trim();
    // A key that carries its Renown login makes its own token (ADR 0048).
    if (token === "") token = tokenFromPublisherKey(env) ?? "";
    if (token === "") {
      log(
        "[grants-workflows] skipped: signed publishing needs the publisher's bearer token. Set GRANTS_PUBLISHER_TOKEN, put the publisher's Renown login in GRANTS_PUBLISHER_KEY, or pass --token (see SETUP.md, \"The workflow publisher\").",
      );
      return { outcome: "skipped" };
    }
    if (s.appUrl === "") {
      log(
        "[grants-workflows] skipped: set GRANTS_APP_URL to the address people open Grant Management at. Signed, the seed uses no local default.",
      );
      return { outcome: "skipped" };
    }
    tokenClaims(token);
    if (options.unsigned) assertUnsignedHere(graphqlUrl);
    signer = options.unsigned
      ? undefined
      : (options.signer ??
        (await publisherSigner({
          token,
          ...(options.keypairPath !== undefined
            ? { keypairPath: options.keypairPath }
            : {}),
          env,
        })));
  }

  const gql = client(graphqlUrl, s.openMode ? undefined : token);

  // Nothing is created before the runtime and the pieces are known to be there.
  if (!(await runtimeAnswers(gql, waitMs))) {
    log(
      "[grants-workflows] skipped: the Switchboard runs no workflows (PH_WORKFLOWS_ENABLED is off), so nothing was created.",
    );
    return { outcome: "skipped" };
  }
  if (options.unsigned && !s.openMode) {
    await warnUnsigned(gql, graphqlUrl, log);
  }
  const { versions, grantsActions } = await waitForPieceVersions(gql, waitMs);
  const requiredMissing = /** @type {const} */ (["grants", "core", "reactor"])
    .filter((key) => versions[key] === undefined)
    .map((key) => PIECES[key]);
  if (requiredMissing.length > 0) {
    log(
      `[grants-workflows] skipped: the workflow runtime has not loaded ${requiredMissing.join(", ")}, so nothing was created. Run \`node scripts/seed-workflows.mjs\` once Switchboard has loaded them.`,
    );
    return { outcome: "skipped" };
  }
  if (signer) {
    assertPublisherIsNotSwitchboard(signer, await switchboardIdentity(gql));
  }

  // Workflow Studio's drive: the one named, else the one found by its editor.
  const named = options.drive ?? textSetting(env.GRANTS_WORKFLOWS_DRIVE, "");
  const driveSlug =
    named !== ""
      ? named
      : await chooseStudio(gql, {
          waitMs,
          createDrive: options.createDrive === true,
          log,
        });
  let workflowsDrive = await waitForDrive(gql, driveSlug, waitMs);
  let found = await findExisting(gql, workflowsDrive);
  const present = () =>
    Object.keys(found.workflows).length + found.otherGrantsWorkflows;
  let firstRun = present() === 0;
  if (firstRun && jitterMs > 0) {
    // Another Switchboard of the same deployment may be seeding: wait a random
    // moment and look again. Best effort; see SETUP.md.
    const before = [...found.seedNodeIds].sort().join(",");
    await new Promise((resolve) =>
      setTimeout(resolve, Math.floor(Math.random() * jitterMs)),
    );
    workflowsDrive = await waitForDrive(gql, driveSlug, waitMs);
    found = await findExisting(gql, workflowsDrive);
    if ([...found.seedNodeIds].sort().join(",") !== before) {
      log(
        "[grants-workflows] skipped: the Workflows drive changed while this Switchboard waited, so another one is seeding it.",
      );
      return { outcome: "skipped", workflowsDriveId: workflowsDrive.id };
    }
    firstRun = present() === 0;
  }
  const mayCreate = firstRun || force;
  // Snapshot before rebuilding or repinning. Include renamed and custom workflows.
  const pins = found.everyWorkflow
    .map((workflow) =>
      workflow.steps
        .filter((step) => step?.pieceName === PIECES.grants)
        .map((step) => step.pieceVersion),
    )
    .filter((steps) => steps.length > 0);
  const previousCount = present();
  /** @param {string} since */
  const neverOffered = (since) =>
    !firstRun &&
    pins.length === previousCount &&
    pins.every((steps) => steps.every((pin) => olderPin(pin, since)));
  /** @type {string[]} */
  const missing = [];

  /** @param {string} what */
  const logMissing = (what) => {
    missing.push(what);
    log(
      `[grants-workflows] ${what} is not in the Workflows drive, but Grant workflows are, so it was deleted or an earlier start stopped part-way; it is not created again. ${FORCE_HINT}`,
    );
  };
  let connectionsCreated = 0;
  let grantsCreated = false;
  let smtpCreated = false;
  /** @type {string[]} */
  const relinkNeeded = [];

  /**
   * The connection of a kind: found, filled where the seed left it empty, or made.
   * @param {ConnectionKind} kind @param {string} what
   * @param {(id: string) => Promise<void>} fill
   */
  const connection = async (kind, what, fill) => {
    const existing = found[kind];
    if (existing) return existing.id;
    const empty = found.emptyConnections[kind];
    if (empty === undefined && !mayCreate) {
      logMissing(what);
      return undefined;
    }
    const id =
      empty ??
      (await createDocument(
        gql,
        "powerhouse/connection",
        workflowsDrive.id,
        CONNECTION_NAMES[kind],
        signer,
      ));
    await fill(id);
    connectionsCreated += 1;
    madeConnections.add(id);
    if (empty === undefined && !firstRun && present() > 0) {
      relinkNeeded.push(CONNECTION_NAMES[kind]);
    }
    return id;
  };

  /** The connections this run made, checked once they are filled. */
  const madeConnections = new Set();
  const grantsId = await connection(
    "grants",
    "The Grants connection",
    async (id) => {
      const keyRef = await createSecret(
        gql,
        LOCAL_TOKEN,
        PLACEHOLDER_KEY_LABEL,
        id,
      );
      await execute(gql, id, grantsConnectionOps(s, keyRef), signer);
      grantsCreated = true;
    },
  );
  const reactorId = await connection(
    "reactor",
    "The reactor connection",
    async (id) => {
      await execute(gql, id, reactorConnectionOps(), signer);
    },
  );
  /** @type {string | undefined} */
  let smtpId;
  if (found.smtp || s.smtpHost !== "") {
    smtpId = await connection(
      "smtp",
      "The SMTP mail connection",
      async (id) => {
        await execute(gql, id, smtpConnectionOps(s), signer);
        smtpCreated = true;
      },
    );
  } else if (mayCreate) {
    log(
      "[grants-workflows] no mail connection, so Remind marks missed applications but sends no mail: set GRANTS_SMTP_HOST (and the other GRANTS_SMTP_ settings) and run the seed again with --force to add the mail.",
    );
  }
  /**
   * What a plan's actions are built from. Each use first leaves out a plan
   * whose pieces or connections are missing, so whatever the plan reads is
   * there; a plan doesn't read the ones it doesn't need.
   * @returns {PublishOptions}
   */
  const publishing = () => ({
    versions: /** @type {PublishOptions["versions"]} */ (versions),
    connectionId: /** @type {string} */ (grantsId),
    reactorConnectionId: /** @type {string} */ (reactorId),
    mailConnectionId: smtpId,
    publishedAt: new Date().toISOString(),
    newId: () => randomUUID(),
  });
  /**
   * The plan as this server can run it: without its mail steps while there
   * is no mail connection, so Remind still marks missed applications (ADR 0047).
   * @param {any} plan
   */
  const runnable = (plan) => (smtpId === undefined ? withoutMail(plan) : plan);

  /**
   * The jobs among `names` the server's grants piece lacks. Empty when it
   * has them all, or when the server didn't say which it has.
   * @param {string[]} names
   */
  const lacked = (names) =>
    grantsActions === undefined
      ? []
      : [...new Set(names)].filter((name) => !grantsActions.has(name));
  /** @param {any} plan */
  const plannedJobs = (plan) =>
    plan.steps
      .filter(
        (/** @type {{ piece: string }} */ step) => step.piece === "grants",
      )
      .map((/** @type {{ name: string }} */ step) => step.name);
  /** @param {any} state */
  const jobsIn = (state) =>
    [...(state?.steps ?? []), ...(state?.published?.steps ?? [])]
      .filter((step) => step?.pieceName === PIECES.grants)
      .map((step) => String(step.actionName ?? ""));

  // A workflow built from an older plan is rebuilt on the current one, and
  // one that pins older pieces is moved onto the server's: the server would
  // otherwise fetch the old piece and run it (ADR 0024, 0036). One someone
  // else published last is published again as the publisher (ADR 0049).
  /** @type {string[]} */
  const repinned = [];
  /** Published again as the publisher, after someone else had published them. */
  /** @type {string[]} */
  const republished = [];
  /** @type {string[]} */
  const rebuilt = [];
  /** Workflows left as they are, because the server's pieces can't run the plan. */
  /** @type {string[]} */
  const held = [];
  /** @type {string[]} */
  const failed = [];
  for (const [key, existing] of Object.entries(found.workflows)) {
    const planned = WORKFLOWS.find(
      (/** @type {{ key: string }} */ each) => each.key === key,
    );
    if (planned === undefined) continue;
    const plan = runnable(planned);
    const state = existing.state ?? {};
    const name = String(state.name ?? plan.name);
    if (installedFingerprint(state) !== planFingerprint(plan)) {
      const missingPiece = [...piecesOf(plan)].find(
        (piece) =>
          versions[/** @type {keyof typeof versions} */ (piece)] === undefined,
      );
      const lacking = lacked(plannedJobs(plan));
      const needs = piecesOf(plan);
      const connectionGone =
        (needs.has("grants") && grantsId === undefined) ||
        ((needs.has("grants") || needs.has("reactor")) &&
          reactorId === undefined) ||
        (needs.has("smtp") && smtpId === undefined);
      if (missingPiece !== undefined || lacking.length > 0 || connectionGone) {
        held.push(key);
        log(
          `[grants-workflows] "${name}" was built from an older plan and was left as it is: ${
            missingPiece !== undefined
              ? `the ${PIECES[/** @type {keyof typeof PIECES} */ (missingPiece)]} piece isn't loaded`
              : lacking.length > 0
                ? `the server's grants piece ${versions.grants} has no ${lacking.join(", ")}`
                : "a connection it needs is missing"
          }. Run the seed again once that is fixed.`,
        );
        continue;
      }
      const { draft, publish } = rebuildActions(state, plan, {
        ...publishing(),
        exists: (/** @type {string} */ id) => found.connectionIds.has(id),
      });
      // What runs is the published workflow; a refused rebuild puts the
      // draft back to it, so nothing half-built is left for the next publish.
      const putBack = () =>
        state.published
          ? execute(
              gql,
              existing.id,
              [{ type: "REVERT_TO_PUBLISHED", input: {} }],
              signer,
            ).catch(() => undefined)
          : undefined;
      try {
        await execute(gql, existing.id, draft, signer);
      } catch (error) {
        await putBack();
        failed.push(key);
        log(
          `[grants-workflows] could not rebuild "${name}" on the current plan, so it runs as it was: ${error instanceof Error ? error.message : String(error)}`,
        );
        continue;
      }
      if (publish.length > 0) {
        try {
          await execute(gql, existing.id, publish, signer);
        } catch (error) {
          await putBack();
          failed.push(key);
          log(
            `[grants-workflows] could not publish "${name}" rebuilt on the current plan, so it runs as it was: ${error instanceof Error ? error.message : String(error)}`,
          );
          continue;
        }
      }
      const written = await readDocument(gql, existing.id);
      found.workflows[key] = { id: existing.id, state: written.state?.global };
      rebuilt.push(key);
      continue;
    }
    if (!versions.grants) continue;
    // A run acts as whoever signed the latest publish. Signed by anyone but
    // the publisher (a person in Connect, the Switchboard), the workflow is
    // published again as the publisher (ADR 0049).
    const publishedBy =
      signer && state.published
        ? await lastPublisher(gql, existing.id)
        : undefined;
    const publishAgain =
      signer !== undefined &&
      publishedBy !== undefined &&
      publishedBy !== signer.user.address.toLowerCase();
    const ops = repinActions(state, versions, new Date().toISOString(), {
      publishAgain,
    });
    if (ops.length === 0) continue;
    const lacking = lacked(jobsIn(state));
    if (lacking.length > 0) {
      held.push(key);
      log(
        `[grants-workflows] "${name}" was not moved onto grants ${versions.grants}: that version has no ${lacking.join(", ")}, so it stays on the version it runs.`,
      );
      continue;
    }
    await execute(gql, existing.id, ops, signer);
    if (ops.some((op) => op.type !== "PUBLISH_WORKFLOW")) repinned.push(key);
    if (publishAgain) republished.push(key);
  }
  if (rebuilt.length > 0) {
    log(
      `[grants-workflows] rebuilt ${rebuilt.length} workflow(s) on the current plan and published them: ${rebuilt.join(", ")}`,
    );
  }
  if (repinned.length > 0) {
    log(
      `[grants-workflows] moved ${repinned.length} workflow(s) onto the pieces this server holds (grants ${versions.grants}${versions.core ? `, core ${versions.core}` : ""}${versions.reactor ? `, reactor ${versions.reactor}` : ""}): ${repinned.join(", ")}`,
    );
  }
  if (republished.length > 0) {
    log(
      `[grants-workflows] published ${republished.length} workflow(s) again as the workflow publisher: someone else had published them last, so they ran as that person. Publish Grant workflows only through the seed: ${republished.join(", ")}`,
    );
  }

  /** @type {Set<string>} */
  const missingLogged = new Set();
  /** @type {string[]} */
  const createdWorkflows = [];

  for (const planned of WORKFLOWS) {
    const plan = runnable(planned);
    if (found.workflows[plan.key]) continue;
    const empty = found.emptyWorkflows[plan.key];
    const introduced = planned.since && neverOffered(planned.since);
    if (empty === undefined && !mayCreate && !introduced) {
      logMissing(`"${plan.name}"`);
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
          `[grants-workflows] the ${PIECES[/** @type {keyof typeof PIECES} */ (missingPiece)]} piece did not load in time; workflows that use it were skipped. Run \`node scripts/seed-workflows.mjs --force\` once Switchboard has loaded it.`,
        );
      }
      continue;
    }
    if (needed.has("grants") && !grantsId) continue;
    if ((needed.has("grants") || needed.has("reactor")) && !reactorId) continue;
    if (needed.has("smtp") && !smtpId) continue;
    const lacking = lacked(plannedJobs(plan));
    if (lacking.length > 0) {
      held.push(plan.key);
      log(
        `[grants-workflows] "${plan.name}" was not created: the server's grants piece ${versions.grants} has no ${lacking.join(", ")}. Install the package version this seed belongs to, then run it again.`,
      );
      continue;
    }

    // Another Switchboard may have made it since this one looked.
    if (empty === undefined && createdWorkflows.length > 0) {
      const drive = await readDocument(gql, workflowsDrive.id);
      const taken = (drive.state?.global?.nodes ?? []).some(
        (/** @type {{ name?: unknown, documentType?: unknown }} */ node) =>
          node.documentType === "powerhouse/workflow" &&
          node.name === plan.name,
      );
      if (taken) {
        log(
          `[grants-workflows] "${plan.name}" appeared in the drive while this Switchboard was seeding, so it was not created twice.`,
        );
        continue;
      }
    }

    const workflowId =
      empty ??
      (await createDocument(
        gql,
        "powerhouse/workflow",
        workflowsDrive.id,
        plan.name,
        signer,
      ));
    // The morning workflow takes over jobs an admin had switched on, so it
    // starts switched on; the old ones go off below (ADR 0036).
    const turnOn =
      s.turnOn ||
      (plan.key === "morning" &&
        workflowsModule
          .replacedWorkflows(found.everyWorkflow)
          .some((old) => old.status === "ENABLED"));
    const operations = withStatus(workflowActions(plan, publishing()), turnOn);
    await execute(gql, workflowId, operations, signer);
    const written = await readDocument(gql, workflowId);
    const want = turnOn ? "ENABLED" : "DISABLED";
    if (
      !written.state?.global?.published ||
      written.state?.global?.status !== want
    ) {
      throw new Error(
        `"${plan.name}" (${workflowId}) is not published and ${want} after the seed wrote it.`,
      );
    }
    found.workflows[plan.key] = {
      id: workflowId,
      state: written.state?.global,
    };
    createdWorkflows.push(plan.key);
    if (introduced)
      log(`[grants-workflows] created ${plan.name}, new in ${planned.since}`);
  }

  // The schedule workflows the morning one replaced are switched off as soon
  // as a morning workflow is switched on, in the same run that makes it:
  // were both on, the jobs would run twice and suggest applications twice.
  // They are kept, with their runs, for an admin to delete.
  const everyNow = [
    ...found.everyWorkflow,
    ...createdWorkflows.flatMap((key) => {
      const made = found.workflows[key];
      return made === undefined
        ? []
        : [
            {
              id: made.id,
              name: String(made.state?.name ?? ""),
              status: made.state?.status,
              trigger: { config: made.state?.trigger?.config },
              steps: made.state?.steps ?? [],
            },
          ];
    }),
  ];
  /** @type {string[]} */
  const retired = [];
  for (const old of workflowsModule.retiredWorkflows(everyNow)) {
    if (old.status !== "ENABLED") continue;
    await execute(
      gql,
      old.id,
      [{ type: "SET_WORKFLOW_STATUS", input: { status: "DISABLED" } }],
      signer,
    );
    retired.push(old.name);
  }
  if (retired.length > 0) {
    log(
      `[grants-workflows] switched off ${retired.length} workflow(s) that "Grants: morning" now runs, so no job runs twice: ${retired.join(", ")}. Delete them in Workflow Studio once their runs aren't needed.`,
    );
  }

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
        ? `${createdWorkflows.length} workflow${createdWorkflows.length === 1 ? "" : "s"}${s.turnOn ? ", switched on," : ", switched off,"}`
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
  if (createdWorkflows.length > 0 && !s.turnOn) {
    log(
      "[grants-workflows] the workflows are off: check each connection in Workflow Studio, then switch them on there (or seed with GRANTS_SEED_TURN_ON=1).",
    );
  }
  if (relinkNeeded.length > 0) {
    log(
      `[grants-workflows] ${relinkNeeded.join(" and ")} was made again; workflows that were already in the drive still name the deleted one. Choose the new connection in their steps in Workflow Studio, or delete them and run the seed with --force.`,
    );
  }

  const grants = found.grants;
  const modelKey =
    grants?.modelKeyRef !== undefined
      ? await secretInfo(gql, grants.modelKeyRef)
      : null;
  const placeholderKey =
    grantsCreated ||
    (grants !== undefined &&
      (!grants.hasModelKey || isPlaceholderSecret(modelKey)));
  if (placeholderKey) {
    log(
      `[grants-workflows] jobs that ask a model fail until the "${GRANTS_CONNECTION_NAME}" connection has a real model key: open it in Workflow Studio (the Workflows drive), paste your OpenRouter API key into "OpenRouter API key" (under Credentials), save, and press "Test connection".`,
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
  if (grantsCreated) {
    log(
      `[grants-workflows] Clean up reports deleted personal files for an admin to erase. To let it ask the server instead, set "Erasure address"${s.erasureUrl !== "" ? ` (${s.erasureUrl})` : ""} and "Erasure key" together in the "${GRANTS_CONNECTION_NAME}" connection in Workflow Studio: the connection is refused with the address and no key.`,
    );
    log(
      `[grants-workflows] Give back to the vault sends nothing until "Vault intake: address" and "Vault intake: key" are set together in the "${GRANTS_CONNECTION_NAME}" connection in Workflow Studio: the vault's address and a key that may add sources to it.`,
    );
  }
  // A check stores each connection's status on it, so Grant Management's top
  // bar can say what still has to be filled in instead of "ready". A
  // connection is checked again until a check passed, and the Grants one
  // also when its key changed after its last check: a key pasted without
  // "Test connection" would otherwise leave the top bar asking for it. The
  // top bar itself only reads, so the seed is where this happens.
  const checkedAt = Date.parse(String(grants?.state?.lastCheckedAt ?? ""));
  const keyChangedAt = Date.parse(String(modelKey?.updatedAt ?? ""));
  const keyChanged =
    Number.isFinite(keyChangedAt) &&
    (!Number.isFinite(checkedAt) || keyChangedAt > checkedAt);
  for (const [kind, id] of /** @type {const} */ ([
    ["grants", grantsId],
    ["reactor", reactorId],
    ["smtp", smtpId],
  ])) {
    if (id === undefined) continue;
    const unchecked =
      found[kind] !== undefined && found[kind]?.state?.status !== "OK";
    if (
      !madeConnections.has(id) &&
      !unchecked &&
      !(kind === "grants" && (placeholderKey || keyChanged))
    ) {
      continue;
    }
    await checkConnection(gql, id);
  }
  if (
    s.openMode &&
    !s.egress &&
    (connectionsCreated > 0 || createdWorkflows.length > 0)
  ) {
    log(
      "[grants-workflows] PH_WORKFLOWS_EGRESS_ALLOW_ADDRESSES is not set: the workflow runtime refuses to call the vault, model, mail server or Switchboard on localhost until it is (127.0.0.1/32,::1/128 on your own machine only, see .env.example).",
    );
  }

  const createdSomething =
    connectionsCreated > 0 || createdWorkflows.length > 0;
  const outcome = createdSomething
    ? /** @type {const} */ ("created")
    : present() > 0
      ? /** @type {const} */ ("exists")
      : /** @type {const} */ ("skipped");
  return {
    outcome,
    workflowsDriveId: workflowsDrive.id,
    ...(grantsId !== undefined ? { grantsConnectionId: grantsId } : {}),
    ...(reactorId !== undefined ? { reactorConnectionId: reactorId } : {}),
    ...(smtpId !== undefined ? { smtpConnectionId: smtpId } : {}),
    workflows: Object.fromEntries(
      Object.entries(found.workflows).map(([key, workflow]) => [
        key,
        workflow.id,
      ]),
    ),
    createdWorkflows,
    repinned,
    republished,
    rebuilt,
    held,
    failed,
    retired,
    missing,
    turnedOn: s.turnOn,
  };
}
