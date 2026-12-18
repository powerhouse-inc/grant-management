import { afterEach, describe, expect, it, vi } from "vitest";
import {
  hostLabel,
  isLocalEndpoint,
  keepLocal,
  localConnections,
  LOCAL_SERVERS,
  normalizeBaseUrl,
  ownConnection,
  parseModelList,
  removeLocal,
  searchModels,
  selectedLocal,
  serverKind,
  setActiveLocal,
  tryServer,
  type OwnModel,
} from "./local-model.js";
import type { ChoiceStorage } from "./person-choice.js";

const baseUrl = "http://localhost:11434/v1";
const own: OwnModel = { baseUrl, apiKey: "dummy", model: "model-a" };

const urlOf = (input: RequestInfo | URL) =>
  typeof input === "string"
    ? input
    : input instanceof URL
      ? input.href
      : input.url;

function memoryStorage(failing = false) {
  const items = new Map<string, string>();
  const fail = () => {
    if (failing) throw new Error("storage is off");
  };
  const storage: ChoiceStorage = {
    getItem: (key) => (fail(), items.get(key) ?? null),
    setItem: (key, value) => (fail(), void items.set(key, value)),
    removeItem: (key) => (fail(), void items.delete(key)),
  };
  return { storage, items };
}

afterEach(() => vi.unstubAllGlobals());

describe("base URLs: plain http only on this machine", () => {
  it("refuses plain http to another host, which would send the conversation unencrypted", () => {
    expect(normalizeBaseUrl("http://models.example.org/v1")).toBe("");
    expect(normalizeBaseUrl("http://192.168.1.20:8080")).toBe("");
    expect(normalizeBaseUrl("http://localhost.example.org:8080")).toBe("");
  });

  it("keeps https anywhere, and http on this machine", () => {
    expect(normalizeBaseUrl("https://models.example.org/v1")).toBe(
      "https://models.example.org/v1",
    );
    for (const host of [
      "localhost:8080",
      "127.0.0.1:8080",
      "[::1]:8080",
      "0.0.0.0:8080",
      "llama.localhost:8080",
    ])
      expect(normalizeBaseUrl(`http://${host}`)).toBe(`http://${host}/v1`);
    expect(isLocalEndpoint("http://llama.localhost:8080/v1")).toBe(true);
  });

  it("drops a kept server that answers over plain http from another host", () => {
    const { storage } = memoryStorage();
    storage.setItem(
      "gm:chat-servers:ann",
      JSON.stringify({
        active: "http://models.example.org/v1",
        own: [
          { baseUrl: "http://models.example.org/v1", apiKey: null, model: "m" },
        ],
      }),
    );
    expect(localConnections(() => storage).read("ann")).toEqual({
      active: null,
      own: [],
    });
  });
});

describe("base URLs and local discovery", () => {
  it("normalizes bases and distinguishes loopback from remote servers", () => {
    expect(normalizeBaseUrl(" localhost:11434/ ")).toBe(baseUrl);
    expect(
      normalizeBaseUrl("example.org/api/v1/chat/completions/?x=1#test"),
    ).toBe("https://example.org/api/v1");
    expect(normalizeBaseUrl("http://user:pass@example.org")).toBe("");
    expect(normalizeBaseUrl("ftp://example.org")).toBe("");
    expect(normalizeBaseUrl("http://")).toBe("");
    expect(normalizeBaseUrl("bad address")).toBe("");
    for (const host of ["localhost", "127.0.0.1", "[::1]", "0.0.0.0"])
      expect(isLocalEndpoint(normalizeBaseUrl(host + ":1234"))).toBe(true);
    expect(isLocalEndpoint("https://localhost.example.org")).toBe(false);
    expect(isLocalEndpoint("not a url")).toBe(false);
    expect(hostLabel(baseUrl)).toBe("localhost:11434");
    expect(hostLabel("not a url")).toBe("not a url");
    expect(LOCAL_SERVERS[0].baseUrl).toBe("http://127.0.0.1:8080/v1");
    expect(serverKind(baseUrl)).toBe("ollama");
    expect(serverKind("http://127.0.0.1:8080/v1")).toBe("local");
    expect(serverKind("http://[::1]:1234/v1")).toBe("lmstudio");
    expect(serverKind("https://example.org:8080/v1")).toBe("other");
    expect(serverKind("not a url")).toBe("other");
  });

  it("reads and searches model lists", () => {
    expect(
      parseModelList({ data: ["b", { model: "a" }, null, {}] }).map(
        (m) => m.id,
      ),
    ).toEqual(["a", "b"]);
    const list = parseModelList({
      models: [{ id: "model-a", name: "Chat" }, "model-b"],
    });
    expect(searchModels(list, "CHAT model")).toEqual([
      { id: "model-a", name: "Chat" },
    ]);
    expect(searchModels(list, "", 1)).toHaveLength(1);
    expect(parseModelList(null)).toEqual([]);
    expect(parseModelList({ data: [""] })).toEqual([]);
  });
});

describe("trying a server", () => {
  it("asks only /models, telling refusal, missing lists and network failure apart", async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error())
      // No pass-through is running either.
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 405 }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(Response.json({ data: [] }));
    vi.stubGlobal("fetch", send);
    expect(await tryServer(baseUrl, null)).toEqual({ problem: "unreachable" });
    expect(await tryServer(baseUrl, null)).toEqual({ problem: "refused" });
    expect(await tryServer(baseUrl, null)).toEqual({ baseUrl, listed: [] });
    expect(await tryServer(baseUrl, null)).toEqual({ baseUrl, listed: [] });
    expect(await tryServer(baseUrl, null)).toEqual({ problem: "failed" });
    expect(await tryServer(baseUrl, null)).toEqual({ baseUrl, listed: [] });
    const [url, init] = send.mock.calls[2] as [string, RequestInit];
    expect(url).toBe(baseUrl + "/models");
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).has("authorization")).toBe(false);
    expect(init.redirect).toBe("error");
  });

  it("filters a model containing the key, and sends the key only to the server", async () => {
    const send = vi.fn().mockResolvedValueOnce(
      Response.json({
        data: [
          { id: "good" },
          { id: "has-dummy-inside" },
          { id: "ok", name: "contains dummy" },
        ],
      }),
    );
    vi.stubGlobal("fetch", send);
    expect(await tryServer(baseUrl, "dummy")).toEqual({
      baseUrl,
      listed: [{ id: "good", name: "good" }],
    });
    const [url, init] = send.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(baseUrl + "/models");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer dummy");
  });

  it("reaches a local server without CORS through the pass-through, only when it fronts that server", async () => {
    const local = "http://localhost:8080/v1";
    const pass = "http://127.0.0.1:8081";
    const calls: string[] = [];
    const send = vi.fn((input: RequestInfo | URL) => {
      const url = urlOf(input);
      calls.push(url);
      if (url === local + "/models") throw new TypeError("CORS");
      if (url === pass + "/__grants-pass-through")
        return Response.json({ target: "http://127.0.0.1:8080" });
      if (url === pass + "/v1/models")
        return Response.json({ data: [{ id: "qwen" }] });
      throw new Error("unexpected");
    });
    vi.stubGlobal("fetch", send);
    expect(serverKind(local)).toBe("local");
    expect(await tryServer(local, null)).toEqual({
      baseUrl: "http://127.0.0.1:8081/v1",
      listed: [{ id: "qwen", name: "qwen" }],
      through: local,
    });
    expect(calls).toEqual([
      local + "/models",
      pass + "/__grants-pass-through",
      pass + "/v1/models",
    ]);
    calls.length = 0;

    // A pass-through that fronts another server is not used.
    const other = vi.fn((input: RequestInfo | URL) => {
      const url = urlOf(input);
      calls.push(url);
      if (url === local + "/models") throw new TypeError("CORS");
      if (url === pass + "/__grants-pass-through")
        return Response.json({ target: "http://127.0.0.1:9999" });
      throw new Error("unexpected");
    });
    vi.stubGlobal("fetch", other);
    expect(await tryServer(local, null)).toEqual({ problem: "unreachable" });
    expect(calls).toEqual([local + "/models", pass + "/__grants-pass-through"]);
    calls.length = 0;

    // The pass-through's answer is unreadable, missing, or not a target.
    for (const answer of [
      () => Promise.reject(new TypeError("down")),
      () => Promise.resolve(new Response(null, { status: 404 })),
      () => Promise.resolve(Response.json({ target: 3 })),
    ]) {
      vi.stubGlobal(
        "fetch",
        vi.fn((input: RequestInfo | URL) => {
          if (urlOf(input) === local + "/models") throw new TypeError("CORS");
          return answer();
        }),
      );
      expect(await tryServer(local, null)).toEqual({ problem: "unreachable" });
    }

    // The pass-through fronts the same host over another protocol: no match.
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        if (urlOf(input).endsWith("/models")) throw new TypeError("CORS");
        return Response.json({ target: "http://127.0.0.1:8080" });
      }),
    );
    expect(await tryServer("https://localhost:8080/v1", null)).toEqual({
      problem: "unreachable",
    });

    // The pass-through answers but the relayed server fails: the direct failure stands.
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url = urlOf(input);
        if (url === local + "/models") throw new TypeError("CORS");
        if (url === pass + "/__grants-pass-through")
          return Response.json({ target: "http://127.0.0.1:8080" });
        if (url === pass + "/v1/models")
          return new Response(null, { status: 503 });
        throw new Error("unexpected");
      }),
    );
    expect(await tryServer(local, null)).toEqual({ problem: "unreachable" });

    // A server elsewhere is never retried through the pass-through; neither is
    // an address that already is the pass-through.
    const remote = vi.fn().mockRejectedValue(new TypeError("down"));
    vi.stubGlobal("fetch", remote);
    expect(await tryServer("https://models.example/v1", null)).toEqual({
      problem: "unreachable",
    });
    expect(await tryServer("http://127.0.0.1:8081/v1", null)).toEqual({
      problem: "unreachable",
    });
    expect(remote).toHaveBeenCalledTimes(2);
  });
});

describe("ownConnection: the chat transport for a local model", () => {
  it("scopes requests and credentials to the exact endpoint and refuses a body containing the key", async () => {
    const send = vi.fn().mockResolvedValue(new Response("ok"));
    vi.stubGlobal("fetch", send);
    const chat = ownConnection(own);
    if (!chat.fetch) throw new Error("Missing chat transport");
    const url = baseUrl + "/chat/completions";
    const init = { method: "POST", body: "{}" };
    for (const other of [
      url + "?extra",
      baseUrl + "/models",
      "https://elsewhere.example/chat/completions",
    ])
      await expect(chat.fetch(other, init)).rejects.toThrow(
        "Invalid chat request",
      );
    await expect(chat.fetch(url, { body: own.apiKey })).rejects.toThrow(
      "Invalid chat request",
    );
    await expect(
      chat.fetch(url, { body: JSON.stringify({ key: own.apiKey }) }),
    ).rejects.toThrow("Invalid chat request");
    await expect(
      ownConnection({ ...own, baseUrl: "bad" }).fetch?.(url, init),
    ).rejects.toThrow("Invalid chat request");
    await chat.fetch(url, init);
    expect(send).toHaveBeenCalledOnce();
    const requestInit = send.mock.calls[0][1] as RequestInit;
    expect(requestInit.body).toBe("{}");
    expect(requestInit.credentials).toBe("omit");
    expect(requestInit.redirect).toBe("error");
    expect(requestInit.referrerPolicy).toBe("no-referrer");
    expect(new Headers(requestInit.headers).get("authorization")).toBe(
      "Bearer dummy",
    );
    // An optional key adds no header when absent.
    const anonymous = ownConnection({ ...own, apiKey: null });
    await anonymous.fetch?.(url, { method: "POST", body: "{}" });
    const second = send.mock.calls[1] as [unknown, RequestInit];
    expect(new Headers(second[1].headers).has("authorization")).toBe(false);
  });

  it("says the server could not be reached, unless the turn was aborted", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("down")));
    const chat = ownConnection({ ...own, apiKey: null });
    const url = baseUrl + "/chat/completions";
    await expect(chat.fetch?.(url, { body: "{}" })).rejects.toThrow(
      "Could not reach the model server",
    );
    const controller = new AbortController();
    class AbortError extends Error {}
    controller.abort(new AbortError("stopped"));
    await expect(
      chat.fetch?.(url, { body: "{}", signal: controller.signal }),
    ).rejects.toThrow(AbortError);
  });
});

describe("local server store: one person's servers, remembered", () => {
  it("starts empty, keeps up to five, selects and removes the active one", () => {
    expect(selectedLocal({ active: null, own: [] })).toBeNull();
    let state = keepLocal({ active: null, own: [] }, own);
    expect(selectedLocal(state)).toEqual(own);
    state = keepLocal(state, { ...own, model: "new" });
    expect(state.own).toHaveLength(1);
    expect(state.own[0]?.model).toBe("new");
    for (let i = 0; i < 7; i++)
      state = keepLocal(state, { ...own, baseUrl: "https://example.org/" + i });
    expect(state.own).toHaveLength(5);
    expect(
      selectedLocal(setActiveLocal(state, "https://example.org/0")),
    ).toBeNull();
    expect(
      selectedLocal(setActiveLocal(state, "https://example.org/2"))?.baseUrl,
    ).toBe("https://example.org/2");
    expect(setActiveLocal(state, null).active).toBeNull();
    const removed = removeLocal(state, state.active!);
    expect(removed.active).toBeNull();
    expect(removed.own).toHaveLength(4);
    expect(removeLocal(state, "https://nowhere/").active).toBe(state.active);
  });

  it("keeps each person's servers apart, remembers across a reload, and notifies", () => {
    const { storage } = memoryStorage();
    const store = localConnections(() => storage);
    let heard = 0;
    const stop = store.subscribe(() => heard++);
    expect(store.read("ann")).toEqual({ active: null, own: [] });
    expect(store.keep("ann", own)).toBe(true);
    expect(store.setActive("ann", null)).toBe(true);
    expect(store.setActive("ann", baseUrl)).toBe(true);
    expect(store.read("ann")).toEqual({ active: baseUrl, own: [own] });
    expect(store.read("bob")).toEqual({ active: null, own: [] });
    expect(localConnections(() => storage).read("ann")).toEqual({
      active: baseUrl,
      own: [own],
    });
    expect(store.remove("ann", baseUrl)).toBe(true);
    expect(store.read("ann")).toEqual({ active: null, own: [] });
    expect(heard).toBe(4);
    stop();
    store.keep("ann", own);
    expect(heard).toBe(4);
  });

  it("drops stored servers that are not valid, and keeps working without storage", () => {
    const { storage, items } = memoryStorage();
    items.set(
      "gm:chat-servers:ann",
      JSON.stringify({
        active: "http://bad",
        own: [
          { baseUrl: baseUrl, model: "ok", apiKey: null },
          { baseUrl: "bad", model: "x", apiKey: null },
          { baseUrl: "http://localhost:9000/v1", model: "", apiKey: null },
          "nope",
        ],
      }),
    );
    expect(localConnections(() => storage).read("ann")).toEqual({
      active: null,
      own: [{ baseUrl, model: "ok", apiKey: null }],
    });
    items.set("gm:chat-servers:bob", "{not json");
    expect(localConnections(() => storage).read("bob")).toEqual({
      active: null,
      own: [],
    });
    items.set("gm:chat-servers:cy", JSON.stringify({ active: null, own: "x" }));
    expect(localConnections(() => storage).read("cy")).toEqual({
      active: null,
      own: [],
    });
    const failing = memoryStorage(true);
    const store = localConnections(() => failing.storage);
    expect(store.keep("ann", own)).toBe(false);
    expect(store.read("ann")).toEqual({ active: baseUrl, own: [own] });
    const none = localConnections(() => undefined);
    expect(none.keep("ann", own)).toBe(false);
    expect(none.read("ann")).toEqual({ active: baseUrl, own: [own] });
  });

  it("drops invalid items and keeps only an active server that exists", () => {
    const { storage } = memoryStorage();
    const store = localConnections(() => storage);
    expect(
      store.save("ann", {
        active: "https://missing/v1",
        own: [
          { baseUrl, model: "ok", apiKey: null },
          { baseUrl: "bad", model: "x", apiKey: null },
          {
            baseUrl: "https://key.example/v1",
            model: "x",
            apiKey: "https://key.example/v1",
          },
        ],
      }),
    ).toBe(true);
    expect(store.read("ann")).toEqual({
      active: null,
      own: [{ baseUrl, model: "ok", apiKey: null }],
    });
  });
});
