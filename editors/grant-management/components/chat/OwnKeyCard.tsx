import { Lock } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import {
  DEFAULT_MODEL,
  type KeyTestOutcome,
  type OwnKeyShown,
} from "../../kit/chat/index.js";
import { fill } from "../../lib/call/text.js";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { AutoApproveSwitch } from "./KeyCard.js";
import type { OwnKey } from "./useChatService.js";

interface Props {
  /** The key kept here, masked; undefined before one is. */
  saved: OwnKeyShown | undefined;
  ownKey: OwnKey;
  /** After a key was saved, replaced or removed. */
  onDone?: () => void;
}

/**
 * The person's own OpenRouter key, where the server doesn't run the agent for
 * them. It is tested with OpenRouter before it is kept, in this browser and for
 * this person only; the page shows only its masked hint afterwards, and the
 * agent never sees it. Once kept it also holds the model and Auto-approve.
 */
export function OwnKeyCard({ saved, ownKey, onDone }: Props) {
  const text = strings.chat.ownKey;
  const [editing, setEditing] = useState<"key" | "model" | "remove">();
  // The key stays in the field alone: a controlled field would copy it into
  // the page's HTML as the input's value attribute.
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState(false);
  const [model, setModel] = useState("");
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string>();
  const keyForm = !saved || editing === "key";

  const close = () => {
    setEditing(undefined);
    if (field.current) field.current.value = "";
    setTyped(false);
    setError(undefined);
  };
  const saveKey = async (event: FormEvent) => {
    event.preventDefault();
    setTesting(true);
    setError(undefined);
    try {
      const outcome = await ownKey.save(field.current?.value.trim() ?? "");
      if (outcome === "accepted") {
        close();
        onDone?.();
      } else {
        const messages: Record<Exclude<KeyTestOutcome, "accepted">, string> = {
          refused: text.refused,
          unreachable: text.unreachable,
        };
        setError(messages[outcome]);
      }
    } finally {
      setTesting(false);
    }
  };
  const chooseModel = (event: FormEvent) => {
    event.preventDefault();
    ownKey.setModel(model.trim());
    close();
  };
  const remove = () => {
    ownKey.remove();
    close();
    onDone?.();
  };

  return (
    <section className="gm-key" aria-label={text.title}>
      <div className="gm-key__head">
        <Lock size={16} aria-hidden />
        <span className="gm-key__title">{text.title}</span>
        {saved ? (
          <span className="gm-tag" data-tone="green">
            {text.set}
          </span>
        ) : (
          <span className="gm-tag" data-tone="slate">
            {text.notSet}
          </span>
        )}
      </div>
      {saved ? (
        <p className="gm-key__set">
          <code>{saved.hint}</code>
          <span>{text.inThisBrowser}</span>
          <span className="gm-note">
            {fill(strings.chat.keyCard.model, { model: saved.model })}
          </span>
        </p>
      ) : (
        <p className="gm-key__text">{text.text}</p>
      )}
      {keyForm ? (
        <form className="gm-key__form" onSubmit={(event) => void saveKey(event)}>
          <label className="gm-key__field">
            <span>{saved ? text.newKey : text.keyLabel}</span>
            <input
              className={error ? "is-invalid" : undefined}
              type="password"
              name="openrouter-key"
              autoComplete="off"
              spellCheck={false}
              placeholder={text.placeholder}
              ref={field}
              readOnly={testing}
              aria-invalid={error ? true : undefined}
              onChange={(event) => setTyped(event.target.value.trim() !== "")}
            />
            {error ? (
              <span className="gm-field-error" role="alert">
                {error}
              </span>
            ) : (
              <span className="gm-field-help">
                {saved ? text.helpReplace : text.helpNew}
              </span>
            )}
          </label>
          <div className="gm-key__actions">
            <Button
              type="submit"
              kind="primary"
              disabled={testing || !typed}
            >
              {testing ? text.testing : text.saveAndTest}
            </Button>
            {saved ? (
              <Button kind="quiet" disabled={testing} onClick={close}>
                {text.cancel}
              </Button>
            ) : null}
          </div>
        </form>
      ) : editing === "model" ? (
        <form className="gm-key__form" onSubmit={chooseModel}>
          <label className="gm-key__field">
            <span>{text.modelLabel}</span>
            <input
              name="openrouter-model"
              autoComplete="off"
              spellCheck={false}
              value={model}
              onChange={(event) => setModel(event.target.value)}
            />
            <span className="gm-field-help">
              {fill(text.modelHelp, { model: DEFAULT_MODEL })}
            </span>
          </label>
          <div className="gm-key__actions">
            <Button
              type="submit"
              kind="primary"
              disabled={
                model.trim() === "" || model.trim() === saved.model
              }
            >
              {text.useModel}
            </Button>
            <Button kind="quiet" onClick={close}>
              {text.cancel}
            </Button>
          </div>
        </form>
      ) : editing === "remove" ? (
        <div className="gm-key__confirm">
          <p className="gm-medium">{text.removeQuestion}</p>
          <p className="gm-small">{text.removeBody}</p>
          <div className="gm-key__actions">
            <Button kind="danger" onClick={remove}>
              {text.removeKey}
            </Button>
            <Button kind="quiet" onClick={close}>
              {text.keepIt}
            </Button>
          </div>
        </div>
      ) : (
        <div className="gm-key__actions">
          <Button onClick={() => setEditing("key")}>
            {text.replaceKey}
          </Button>
          <Button
            onClick={() => {
              setModel(saved.model);
              setEditing("model");
            }}
          >
            {text.changeModel}
          </Button>
          <Button kind="danger" onClick={() => setEditing("remove")}>
            {text.removeKey}
          </Button>
        </div>
      )}
      <p className="gm-reassure">
        <Lock size={14} aria-hidden />
        {text.reassure}
      </p>
      {saved ? <AutoApproveSwitch /> : null}
      <p className="gm-key__note">{text.adminNote}</p>
    </section>
  );
}
