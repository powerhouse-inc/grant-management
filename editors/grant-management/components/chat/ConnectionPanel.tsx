import { Lock } from "lucide-react";
import { useState } from "react";
import { hostLabel } from "../../kit/chat/index.js";
import { fill } from "../../lib/call/text.js";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { AutoApproveSwitch, KeyCard } from "./KeyCard.js";
import { OwnKeyCard } from "./OwnKeyCard.js";
import { ServerCard, disclosure } from "./ServerCard.js";
import type { ChatService } from "./useChatService.js";

/**
 * The answerer and the cards for it: the server's gateway when offered, the
 * person's OpenRouter key, and models they run themselves (this computer,
 * Ollama, LM Studio or another OpenAI-compatible server). Changing the
 * connection clears the conversation and keeps the person's switches.
 */
export function ConnectionPanel({
  service,
  onDone,
}: {
  service: ChatService;
  onDone?: () => void;
}) {
  const text = strings.chat.local;
  const [editing, setEditing] = useState<"server" | "remove">();
  const [warning, setWarning] = useState(false);
  const base = service.way;
  const local = service.local;
  const active = local.active;
  const apply = (ok: boolean) => {
    setWarning(!ok);
  };
  const change = (fn: () => boolean) => {
    apply(fn());
    setEditing(undefined);
  };

  return (
    <>
      {warning && (
        <p role="alert" className="gm-field-error">
          {text.storageFailed}
        </p>
      )}
      <section className="gm-key gm-server" aria-label={text.whoAnswers}>
        <div className="gm-key__head">
          <span className="gm-key__title">{text.whoAnswers}</span>
        </div>
        <div className="gm-key__actions">
          {base.way === "server" && (
            <Button
              type="button"
              aria-pressed={!active}
              onClick={() => change(() => local.useDefault())}
            >
              {text.thisServer}
            </Button>
          )}
          {base.way === "own-key" && (
            <Button
              type="button"
              aria-pressed={!active}
              onClick={() => change(() => local.useDefault())}
            >
              {text.openRouter}
            </Button>
          )}
          {local.state.own.map((item) => (
            <Button
              key={item.baseUrl}
              type="button"
              title={item.baseUrl}
              aria-pressed={active?.baseUrl === item.baseUrl}
              onClick={() => change(() => local.select(item.baseUrl))}
            >
              {fill(text.hostModel, {
                host: hostLabel(item.baseUrl),
                model: item.model,
              })}
            </Button>
          ))}
          <Button type="button" onClick={() => setEditing("server")}>
            {text.connectOwn}
          </Button>
        </div>
        <p className="gm-key__text">{text.changingNote}</p>
      </section>
      {editing === "server" ? (
        <ServerCard
          cancel={() => setEditing(undefined)}
          save={(item) => {
            apply(local.keep(item));
            setEditing(undefined);
          }}
        />
      ) : active ? (
        editing === "remove" ? (
          <section className="gm-key" aria-label={text.removeServer}>
            <p className="gm-medium">{text.removeQuestion}</p>
            <div className="gm-key__actions">
              <Button
                kind="danger"
                onClick={() => change(() => local.remove(active.baseUrl))}
              >
                {text.removeServer}
              </Button>
              <Button kind="quiet" onClick={() => setEditing(undefined)}>
                {text.keepIt}
              </Button>
            </div>
          </section>
        ) : (
          <section className="gm-key" aria-label={active.model}>
            <div className="gm-key__head">
              <Lock size={16} aria-hidden />
              <span className="gm-key__title">{active.model}</span>
            </div>
            <p className="gm-key__set">
              <code>{active.baseUrl}</code>
            </p>
            <p className="gm-key__note">{disclosure(active.baseUrl)}</p>
            <AutoApproveSwitch />
            <div className="gm-key__actions">
              <Button kind="danger" onClick={() => setEditing("remove")}>
                {text.removeServer}
              </Button>
            </div>
          </section>
        )
      ) : base.way === "server" ? (
        <KeyCard status={base.status} gateway={service} onDone={onDone} />
      ) : base.way === "own-key" ? (
        <OwnKeyCard
          saved={base.saved}
          ownKey={service.ownKey}
          onDone={onDone}
        />
      ) : null}
    </>
  );
}
