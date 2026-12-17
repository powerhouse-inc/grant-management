import { useEffect, useRef, useState } from "react";
import {
  LOCAL_SERVERS,
  hostLabel,
  isLocalEndpoint,
  normalizeBaseUrl,
  searchModels,
  serverKind,
  tryServer,
  type ListedModel,
  type OwnModel,
} from "../../kit/chat/index.js";
import { fill } from "../../lib/call/text.js";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

const text = strings.chat.local;

function pageOrigin() {
  try {
    return new URL(window.location.href).origin;
  } catch {
    return "http://localhost:6292";
  }
}

/** The server's origin, as the pass-through's `--target` takes it. */
function passThroughTarget(url: string) {
  try {
    return new URL(url).origin;
  } catch {
    return "http://127.0.0.1:8080";
  }
}

function ServerHint({ url }: { url: string }) {
  const kind = serverKind(url);
  const hint = text.hint;
  return (
    <div className="gm-key__note">
      {hint.check}{" "}
      {kind === "ollama" ? (
        <>
          {hint.ollamaBefore}
          <code>
            OLLAMA_ORIGINS="{pageOrigin()}" ollama serve
          </code>
        </>
      ) : kind === "lmstudio" ? (
        hint.lmstudio
      ) : (
        <>
          {hint.corsBefore}
          <code>{pageOrigin()}</code>
          {hint.corsAfter}{" "}
          <code>
            node scripts/local-model-proxy.mjs --target {passThroughTarget(url)}{" "}
            --origin {pageOrigin()}
          </code>
        </>
      )}
    </div>
  );
}

/** Honest disclosure: where the person's messages and readable data go. */
export function disclosure(url: string) {
  return isLocalEndpoint(url)
    ? text.disclosureLocal
    : fill(text.disclosureRemote, { host: hostLabel(url) });
}

export function ServerCard({
  save,
  cancel,
}: {
  save: (item: OwnModel) => void;
  cancel: () => void;
}) {
  const [address, setAddress] = useState<string>(LOCAL_SERVERS[0].baseUrl);
  const field = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [listed, setListed] = useState<ListedModel[]>();
  const [query, setQuery] = useState("");
  const [model, setModel] = useState("");
  // The address the person gave, when Grant Management reaches it by the pass-through.
  const [through, setThrough] = useState<string>();
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const url = normalizeBaseUrl(address);
  const matches = searchModels(listed ?? [], query);

  function reset() {
    setListed(undefined);
    setError(undefined);
    setQuery("");
    setModel("");
    setThrough(undefined);
  }
  function change(value: string) {
    if (field.current) field.current.value = "";
    setAddress(value);
    reset();
  }
  async function submit() {
    if (busy) return;
    const apiKey = field.current?.value.trim() || null;
    if (listed) {
      if (model.trim() && !(apiKey && model.includes(apiKey)))
        save({ baseUrl: url, apiKey, model: model.trim() });
      else setError(text.errors.model);
      return;
    }
    setBusy(true);
    const controller = new AbortController();
    pending.current = controller;
    const result = await tryServer(address, apiKey, controller.signal);
    if (controller.signal.aborted) return;
    setBusy(false);
    if ("problem" in result) {
      setError(result.problem);
      return;
    }
    setError(undefined);
    setAddress(result.baseUrl);
    setThrough(result.through);
    setListed(result.listed);
    setModel(result.listed[0]?.id ?? "");
  }

  return (
    <form
      className="gm-key gm-server"
      aria-label={text.connectOwn}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <strong>{text.yourOwnModel}</strong>
      <div className="gm-key__actions">
        {LOCAL_SERVERS.map((server) => (
          <Button
            type="button"
            key={server.id}
            disabled={busy}
            aria-pressed={address === server.baseUrl}
            onClick={() => change(server.baseUrl)}
          >
            {server.label}
          </Button>
        ))}
        <Button type="button" disabled={busy} onClick={() => change("")}>
          {text.other}
        </Button>
      </div>
      <label className="gm-key__field">
        <span>{text.baseUrl}</span>
        <input
          aria-label={text.baseUrlAria}
          value={address}
          readOnly={busy}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => change(event.target.value)}
        />
      </label>
      <label className="gm-key__field">
        <span>{text.apiKeyOptional}</span>
        <input
          aria-label={text.apiKeyAria}
          ref={field}
          type="password"
          autoComplete="off"
          readOnly={busy}
          onChange={reset}
        />
      </label>
      <p className="gm-key__note">{text.tryNote}</p>
      {error && (
        <div role="alert" className="gm-field-error">
          {error === "unreachable"
            ? text.errors.unreachable
            : error === "refused"
              ? text.errors.refused
              : error === "invalid"
                ? text.errors.invalid
                : error === "failed"
                  ? text.errors.failed
                  : error}
        </div>
      )}
      {error === "unreachable" && <ServerHint url={url} />}
      {listed && (
        <>
          {listed.length > 10 && (
            <label className="gm-key__field">
              <span>{text.searchModels}</span>
              <input
                aria-label={text.searchModels}
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setModel(
                    searchModels(listed, event.target.value)[0]?.id ?? "",
                  );
                }}
              />
            </label>
          )}
          {listed.length ? (
            <label className="gm-key__field">
              <span>{text.modelLabel}</span>
              <select
                aria-label={text.serverModelAria}
                value={model}
                onChange={(event) => setModel(event.target.value)}
              >
                {!matches.length && <option value="">No matches</option>}
                {matches.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name === item.id
                      ? item.id
                      : item.name + " · " + item.id}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="gm-key__field">
              <span>{text.noModels}</span>
              <input
                aria-label={text.serverModelIdAria}
                value={model}
                onChange={(event) => setModel(event.target.value)}
              />
            </label>
          )}
          {through && (
            <p className="gm-key__note">
              {fill(text.throughNote, {
                host: hostLabel(through),
                local: hostLabel(url),
              })}
            </p>
          )}
          <p className="gm-key__note">{disclosure(url)}</p>
        </>
      )}
      <p className="gm-key__note">{text.toolNote}</p>
      <div className="gm-key__actions">
        <Button
          type="submit"
          kind="primary"
          disabled={busy || (listed ? !model.trim() : !address.trim())}
        >
          {busy ? text.trying : listed ? text.connect : text.try}
        </Button>
        <Button type="button" kind="quiet" onClick={cancel}>
          {text.cancel}
        </Button>
      </div>
    </form>
  );
}
