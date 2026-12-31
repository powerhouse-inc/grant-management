import type {
  AiGatewayStatus,
  UseAiGatewayResult,
} from "@powerhousedao/reactor-browser/ai";
import { Lock, Shield } from "lucide-react";
import { useState, type FormEvent } from "react";
import { agentFault } from "../../kit/chat/index.js";
import { fill } from "../../lib/call/text.js";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { useAutoApprove } from "./useChatChoices.js";

/** "Tue 17 Nov" for when the key was set. */
const setOn = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(iso));

interface Props {
  status: AiGatewayStatus;
  gateway: UseAiGatewayResult;
  /** After a key was saved, replaced or removed. */
  onDone?: () => void;
}

/**
 * The server's OpenRouter key, for an admin. The key goes from this field to
 * the server, which tests it and keeps it encrypted; the page shows only its
 * masked hint afterwards, and the agent never sees it. Once a key is set it
 * also holds Auto-approve, each person's own choice, off until they turn it on.
 */
export function KeyCard({ status, gateway, onDone }: Props) {
  const text = strings.chat.keyCard;
  const [replacing, setReplacing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const showForm = !status.configured || replacing;

  const run = async (action: () => Promise<void>, what: string) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
      setValue("");
      setReplacing(false);
      setRemoving(false);
      onDone?.();
    } catch (failure) {
      setError(agentFault(failure, what));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(() => gateway.setKey(value.trim()), "save the key");
  };

  return (
    <section className="gm-key" aria-label={text.title}>
      <div className="gm-key__head">
        <Shield size={16} aria-hidden />
        <span className="gm-key__title">{text.title}</span>
        {status.configured ? (
          <span className="gm-tag" data-tone="green">
            {text.set}
          </span>
        ) : (
          <span className="gm-tag" data-tone="slate">
            {text.notSet}
          </span>
        )}
      </div>
      {status.configured ? (
        <p className="gm-key__set">
          <code>{status.keyHint}</code>
          {status.keySetAt ? (
            <span>{fill(text.setOn, { day: setOn(status.keySetAt) })}</span>
          ) : null}
          <span className="gm-note">
            {fill(text.model, { model: status.model })}
          </span>
        </p>
      ) : (
        <p className="gm-key__text">{text.text}</p>
      )}
      {showForm && status.demoKeyAvailable ? (
        <div className="gm-key__actions">
          <Button
            kind="primary"
            disabled={busy}
            onClick={() => void run(gateway.setDemoKey, "save the key")}
          >
            {busy ? text.testing : text.demoKey}
          </Button>
          <span className="gm-key__or">{text.orAddOwn}</span>
        </div>
      ) : null}
      {showForm ? (
        <form className="gm-key__form" onSubmit={submit}>
          <label className="gm-key__field">
            <span>{status.configured ? text.newKey : text.keyLabel}</span>
            <input
              className={error ? "is-invalid" : undefined}
              type="password"
              name="openrouter-key"
              autoComplete="off"
              spellCheck={false}
              placeholder={text.placeholder}
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
            {error ? (
              <span className="gm-field-error" role="alert">
                {error}
              </span>
            ) : (
              <span className="gm-field-help">{text.help}</span>
            )}
          </label>
          <div className="gm-key__actions">
            <Button
              type="submit"
              kind="primary"
              disabled={busy || value.trim() === ""}
            >
              {busy ? text.testing : text.saveAndTest}
            </Button>
            {replacing ? (
              <Button
                kind="quiet"
                disabled={busy}
                onClick={() => {
                  setReplacing(false);
                  setValue("");
                  setError(undefined);
                }}
              >
                {text.cancel}
              </Button>
            ) : null}
          </div>
          <p className="gm-reassure">
            <Lock size={14} aria-hidden />
            {text.reassure}
          </p>
        </form>
      ) : removing ? (
        <div className="gm-key__confirm">
          <p className="gm-medium">{text.removeQuestion}</p>
          <p className="gm-small">{text.removeBody}</p>
          {error ? (
            <p className="gm-field-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="gm-key__actions">
            <Button
              kind="danger"
              disabled={busy}
              onClick={() => void run(gateway.resetKey, "remove the key")}
            >
              {text.removeKey}
            </Button>
            <Button
              kind="quiet"
              disabled={busy}
              onClick={() => setRemoving(false)}
            >
              {text.keepIt}
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="gm-key__actions">
            <Button onClick={() => setReplacing(true)}>
              {text.replaceKey}
            </Button>
            <Button kind="danger" onClick={() => setRemoving(true)}>
              {text.removeKey}
            </Button>
          </div>
          <p className="gm-reassure">
            <Lock size={14} aria-hidden />
            {text.removeInfo}
          </p>
        </>
      )}
      {status.configured ? <AutoApproveSwitch /> : null}
    </section>
  );
}

/** Auto-approve, each person's own choice, off until they turn it on. */
export function AutoApproveSwitch() {
  const text = strings.chat.keyCard;
  const [autoApprove, setAutoApprove] = useAutoApprove();
  return (
    <div className="gm-key__auto">
      <label className="gm-choice">
        <input
          type="checkbox"
          role="switch"
          checked={autoApprove}
          onChange={(event) => setAutoApprove(event.target.checked)}
        />
        {text.autoApprove}
      </label>
      <p className="gm-reassure">
        <Lock size={14} aria-hidden />
        {text.autoHelp}
      </p>
    </div>
  );
}
