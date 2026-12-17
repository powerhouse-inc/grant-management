/**
 * A model the person runs themselves: an OpenAI-compatible server on this
 * machine or elsewhere, reached only after the person tries it and picks one
 * of its models. Follows Power BD's/Billing's local-model conventions, with
 * the same strict transport rule: the key only goes to the server's own chat
 * endpoint, never in the body or an error.
 */
import type { AiConnection } from "@powerhousedao/reactor-browser/ai";
import type { ChoiceStorage } from "./person-choice.js";

export interface OwnModel {
  baseUrl: string;
  apiKey: string | null;
  model: string;
}

export const LOCAL_SERVERS = [
  // What the connect form starts with: the port llama.cpp's server and others like it use.
  { id: "local", label: "This computer", baseUrl: "http://127.0.0.1:8080/v1" },
  { id: "ollama", label: "Ollama", baseUrl: "http://localhost:11434/v1" },
  { id: "lmstudio", label: "LM Studio", baseUrl: "http://localhost:1234/v1" },
] as const;

export type ServerKind = (typeof LOCAL_SERVERS)[number]["id"] | "other";

const LOCAL_HOST =
  /^(localhost|[a-z0-9-]+(\.[a-z0-9-]+)*\.localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:\d+)?$/i;

/**
 * What people paste is rarely the exact base: a bare origin, a URL with the
 * `/chat/completions` tail, a host without a scheme. This is the base every
 * OpenAI-compatible server exposes, `…/v1`, with http for a local host
 * (nobody runs TLS on localhost:11434) and https for any other. Plain http
 * to any other host is refused (empty): the conversation, records included,
 * would cross the network unencrypted.
 */
export function normalizeBaseUrl(raw: string): string {
  let text = raw.trim();
  if (!text || /^https?:\/*$/i.test(text)) return "";
  if (/^[a-z][\w+.-]*:\/\//i.test(text) && !/^https?:\/\//i.test(text))
    return "";
  if (!/^https?:\/\//i.test(text)) {
    const host = text.split(/[/?#]/)[0];
    text = `${LOCAL_HOST.test(host) ? "http" : "https"}://${text}`;
  }
  try {
    const url = new URL(text);
    if (url.username || url.password) return "";
    if (url.protocol === "http:" && !LOCAL_HOST.test(url.host)) return "";
    const path = url.pathname
      .replace(/\/+$/, "")
      .replace(/\/chat\/completions$/i, "")
      .replace(/\/+$/, "");
    return url.origin + (path || "/v1");
  } catch {
    return "";
  }
}

/** Recognize local addresses. A proxy may still forward traffic. */
export function isLocalEndpoint(url: string): boolean {
  try {
    return LOCAL_HOST.test(new URL(url).host);
  } catch {
    return false;
  }
}

/** A server by its host and port, for the header and the menu. */
export function hostLabel(baseUrl: string): string {
  try {
    return new URL(baseUrl).host;
  } catch {
    return baseUrl;
  }
}

/** Which local server a base URL is, by its usual port; the hint on what it needs follows. */
export function serverKind(baseUrl: string): ServerKind {
  try {
    const url = new URL(baseUrl);
    if (!isLocalEndpoint(baseUrl)) return "other";
    if (url.port === "8080") return "local";
    if (url.port === "11434") return "ollama";
    if (url.port === "1234") return "lmstudio";
    return "other";
  } catch {
    return "other";
  }
}

/** A model as an OpenAI-compatible `/models` listing names it. */
export interface ListedModel {
  id: string;
  name: string;
}

/**
 * The models in a server's `/models` answer: OpenAI's `{ data: [{ id }] }`,
 * the `{ models: [...] }` some servers give, ids alone or objects, sorted by
 * name. Anything else lists nothing.
 */
export function parseModelList(answer: unknown): ListedModel[] {
  const body =
    answer && typeof answer === "object"
      ? (answer as { data?: unknown; models?: unknown })
      : {};
  const list: unknown[] = Array.isArray(body.data)
    ? body.data
    : Array.isArray(body.models)
      ? body.models
      : [];
  return list
    .map((entry): ListedModel | null => {
      if (typeof entry === "string")
        return entry ? { id: entry, name: entry } : null;
      if (!entry || typeof entry !== "object") return null;
      const { id, name, model } = entry as Record<string, unknown>;
      const key =
        typeof id === "string" && id
          ? id
          : typeof model === "string" && model
            ? model
            : null;
      if (!key) return null;
      return { id: key, name: typeof name === "string" && name ? name : key };
    })
    .filter((entry): entry is ListedModel => entry !== null)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** How many models a picker shows at once; the search finds the others. */
export const SHOWN_MODELS = 60;

/**
 * The models a search finds: each word of it in the model's id or name, in
 * any order and any case ("claude haiku" finds "anthropic/claude-haiku-5.5"),
 * the first `limit` of them. An empty search finds all.
 */
export function searchModels(
  models: readonly ListedModel[],
  query: string,
  limit = SHOWN_MODELS,
): ListedModel[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return models
    .filter((model) => {
      const text = `${model.id} ${model.name}`.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    .slice(0, limit);
}

/** Whether a base and optional key are safe to keep and call. */
function validEndpoint(baseUrl: string, key: string | null) {
  return (
    !!baseUrl &&
    normalizeBaseUrl(baseUrl) === baseUrl &&
    (!key || !baseUrl.includes(key))
  );
}

function request(url: string, key: string | null, init: RequestInit) {
  const headers = new Headers(init.headers);
  headers.delete("Authorization");
  if (key) headers.set("Authorization", "Bearer " + key);
  return fetch(url, {
    ...init,
    headers,
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
  });
}

/** The chat connection for a model the person runs themselves. */
export function ownConnection({
  baseUrl,
  apiKey,
  model,
}: OwnModel): AiConnection {
  return {
    baseUrl,
    model,
    async fetch(input, init) {
      const url = input instanceof Request ? input.url : String(input);
      if (
        !validEndpoint(baseUrl, apiKey) ||
        url !== baseUrl + "/chat/completions" ||
        typeof init?.body !== "string" ||
        (apiKey &&
          (init.body.includes(apiKey) ||
            init.body.includes(JSON.stringify(apiKey).slice(1, -1))))
      )
        throw new Error("Invalid chat request");
      try {
        return await request(url, apiKey, init);
      } catch {
        init.signal?.throwIfAborted();
        throw new Error("Could not reach the model server");
      }
    },
  };
}

/**
 * Where Grant Management's pass-through listens when the person runs it
 * (scripts/local-model-proxy.mjs): the way to a local server that sends no
 * CORS headers, which a web page cannot call directly.
 */
export const PASS_THROUGH = "http://127.0.0.1:8081";

const sameMachine = (host: string) =>
  host.replace(/^(localhost|\[::1\]|0\.0\.0\.0)(?=:|$)/i, "127.0.0.1");

/**
 * The pass-through's address for a local server, when one is running and
 * says it stands in front of exactly that server; otherwise null.
 */
async function passThroughFor(baseUrl: string, signal?: AbortSignal) {
  try {
    const response = await request(
      PASS_THROUGH + "/__grants-pass-through",
      null,
      { signal },
    );
    if (!response.ok) return null;
    const { target } = (await response.json()) as { target?: unknown };
    if (typeof target !== "string") return null;
    const wanted = new URL(baseUrl);
    const fronted = new URL(target);
    return wanted.protocol === fronted.protocol &&
      sameMachine(wanted.host) === sameMachine(fronted.host)
      ? PASS_THROUGH + wanted.pathname
      : null;
  } catch {
    return null;
  }
}

export type ServerTrial =
  | {
      baseUrl: string;
      listed: ListedModel[];
      /** The address the person gave, when it is reached by the pass-through. */
      through?: string;
    }
  | { problem: "invalid" | "unreachable" | "refused" | "failed" };

async function tryDirect(
  baseUrl: string,
  apiKey: string | null,
  signal?: AbortSignal,
): Promise<ServerTrial> {
  try {
    const response = await request(baseUrl + "/models", apiKey, { signal });
    if (response.status === 401 || response.status === 403)
      return { problem: "refused" };
    if (response.status === 404 || response.status === 405)
      return { baseUrl, listed: [] };
    if (!response.ok) return { problem: "failed" };
    const listed = parseModelList(await response.json().catch(() => null));
    return {
      baseUrl,
      listed: listed.filter(
        (item) =>
          !apiKey || (!item.id.includes(apiKey) && !item.name.includes(apiKey)),
      ),
    };
  } catch {
    return { problem: "unreachable" };
  }
}

/**
 * Asks a server for its models before it is kept. A server on this machine
 * that does not answer this page is tried once more through the pass-through,
 * when one is running in front of it.
 */
export async function tryServer(
  raw: string,
  apiKey: string | null,
  signal?: AbortSignal,
): Promise<ServerTrial> {
  const baseUrl = normalizeBaseUrl(raw);
  if (!validEndpoint(baseUrl, apiKey)) return { problem: "invalid" };
  const direct = await tryDirect(baseUrl, apiKey, signal);
  if (
    !("problem" in direct) ||
    direct.problem !== "unreachable" ||
    !isLocalEndpoint(baseUrl) ||
    baseUrl.startsWith(PASS_THROUGH + "/")
  )
    return direct;
  const via = await passThroughFor(baseUrl, signal);
  if (!via) return direct;
  const relayed = await tryDirect(via, apiKey, signal);
  return "problem" in relayed ? direct : { ...relayed, through: baseUrl };
}

/** The local servers a person saved, and which one answers. */
export interface LocalConnections {
  active: string | null;
  own: OwnModel[];
}

const EMPTY_LOCAL: LocalConnections = { active: null, own: [] };

/** The saved local server that answers, or null when the default connection does. */
export function selectedLocal({
  active,
  own,
}: LocalConnections): OwnModel | null {
  return own.find((item) => item.baseUrl === active) ?? null;
}

/** Keeps a server and makes it the active one, at most five servers. */
export function keepLocal(
  state: LocalConnections,
  item: OwnModel,
): LocalConnections {
  return {
    ...state,
    active: item.baseUrl,
    own: [
      item,
      ...state.own.filter((other) => other.baseUrl !== item.baseUrl),
    ].slice(0, 5),
  };
}

/** Removes a server; if it answered, the default connection answers again. */
export function removeLocal(
  state: LocalConnections,
  baseUrl: string,
): LocalConnections {
  const own = state.own.filter((item) => item.baseUrl !== baseUrl);
  return {
    active: state.active === baseUrl ? null : state.active,
    own,
  };
}

/** Picks the default connection (null) or one of the saved servers. */
export function setActiveLocal(
  state: LocalConnections,
  active: string | null,
): LocalConnections {
  return {
    ...state,
    active:
      active !== null && state.own.some((item) => item.baseUrl === active)
        ? active
        : null,
  };
}

function isServer(item: OwnModel | null): item is OwnModel {
  return (
    item !== null &&
    typeof item === "object" &&
    typeof item.baseUrl === "string" &&
    typeof item.model === "string" &&
    item.model !== "" &&
    (item.apiKey === null || typeof item.apiKey === "string") &&
    validEndpoint(item.baseUrl, item.apiKey)
  );
}

/** Per person, in this browser, with a page-memory fallback when storage refuses. */
export interface LocalConnectionStore {
  read: (person: string) => LocalConnections;
  save: (person: string, state: LocalConnections) => boolean;
  setActive: (person: string, active: string | null) => boolean;
  keep: (person: string, item: OwnModel) => boolean;
  remove: (person: string, baseUrl: string) => boolean;
  subscribe: (listener: () => void) => () => void;
}

function parseLocal(text: string | null | undefined): LocalConnections {
  if (!text) return EMPTY_LOCAL;
  try {
    const value = JSON.parse(text) as Partial<LocalConnections> | null;
    if (!value || typeof value !== "object" || !Array.isArray(value.own))
      return EMPTY_LOCAL;
    const own = value.own.filter(isServer).slice(0, 5);
    const active =
      typeof value.active === "string" &&
      own.some((item) => item.baseUrl === value.active)
        ? value.active
        : null;
    return { active, own };
  } catch {
    return EMPTY_LOCAL;
  }
}

export function localConnections(
  storage: () => ChoiceStorage | undefined,
): LocalConnectionStore {
  const keyOf = (person: string) => `gm:chat-servers:${person}`;
  const known = new Map<string, LocalConnections>();
  const listeners = new Set<() => void>();
  const read = (person: string): LocalConnections => {
    let value = known.get(person);
    if (value === undefined) {
      let text: string | null | undefined;
      try {
        text = storage()?.getItem(keyOf(person));
      } catch {
        text = undefined;
      }
      value = parseLocal(text);
      known.set(person, value);
    }
    return value;
  };
  const save = (person: string, next: LocalConnections): boolean => {
    const own = next.own.filter(isServer).slice(0, 5);
    const clean: LocalConnections = {
      active:
        next.active !== null && own.some((item) => item.baseUrl === next.active)
          ? next.active
          : null,
      own,
    };
    known.set(person, clean);
    let ok = true;
    try {
      const s = storage();
      if (!s) ok = false;
      else s.setItem(keyOf(person), JSON.stringify(clean));
    } catch {
      ok = false;
    }
    for (const listener of listeners) listener();
    return ok;
  };
  return {
    read,
    save,
    setActive: (person, active) =>
      save(person, setActiveLocal(read(person), active)),
    keep: (person, item) => save(person, keepLocal(read(person), item)),
    remove: (person, baseUrl) =>
      save(person, removeLocal(read(person), baseUrl)),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
