import type {
  AiGatewayStatus,
  UseAiGatewayResult,
} from "@powerhousedao/reactor-browser/ai";
import { AlertCircle, CheckCircle2, Clock, Lock, Shield } from "lucide-react";
import { useMemo } from "react";
import { agentFault } from "../../kit/chat/index.js";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { KeyCard } from "./KeyCard.js";
import { OwnKeyCard } from "./OwnKeyCard.js";
import type { OwnKey } from "./useChatService.js";

type Met = "ok" | "bad" | "open";
const ICON = { ok: CheckCircle2, bad: AlertCircle, open: Clock };
const TONE: Record<Met, string> = { ok: " is-ok", bad: " is-bad", open: "" };

/** One prerequisite of the agent, met or not, with who can meet it. */
function Need({ met, label, detail }: { met: Met; label: string; detail?: string }) {
  const Icon = ICON[met];
  return (
    <li className={`gm-checks__item${TONE[met]}`}>
      <Icon size={14} aria-hidden />
      {label}
      {detail ? <span className="gm-checks__detail">{detail}</span> : null}
    </li>
  );
}

/**
 * Where the server doesn't run the agent for the person (no service, or not
 * theirs to use): their own key stands in, which they add where `where` says.
 */
function OwnKeyChecks({ where }: { where: string }) {
  const text = strings.chat.states;
  return (
    <ul className="gm-checks">
      <Need met="open" label={text.onServer} detail={text.notHere} />
      <Need met="bad" label={text.ownKey} detail={where} />
    </ul>
  );
}

/**
 * The full view before the person's own key: why, what is met, and the way
 * to Set-up, a sheet on a narrow screen.
 */
export function NoOwnKeyYet({ onAddKey }: { onAddKey: () => void }) {
  const text = strings.chat.states;
  return (
    <div className="gm-chat-view__empty">
      <Lock size={28} aria-hidden />
      <p className="gm-chat-view__empty-title">{text.ownKeyTitle}</p>
      <p>{text.ownKeyBody}</p>
      <OwnKeyChecks where={text.addInSetup} />
      <Button kind="primary" onClick={onAddKey}>
        {text.addKey}
      </Button>
    </div>
  );
}

/** The side panel before the person's own key: what is met, then the key card. */
export function OwnKeyNeeded({ ownKey }: { ownKey: OwnKey }) {
  const text = strings.chat.states;
  return (
    <div className="gm-chat__state">
      <OwnKeyChecks where={text.addBelow} />
      <OwnKeyCard saved={undefined} ownKey={ownKey} />
    </div>
  );
}

/** The server answered with a fault; asking again happens by itself. */
export function ChatUnreachable({ message }: { message: string }) {
  const text = strings.chat;
  const why = useMemo(() => agentFault(message, "reach the agent"), [message]);
  return (
    <div className="gm-chat__state">
      <p className="gm-chat__state-title">{text.unreachableTitle}</p>
      <p className="gm-chat__state-text">{why}</p>
      <p className="gm-chat__waiting" role="status">
        <Clock size={15} aria-hidden />
        {text.unreachableRetry}
      </p>
    </div>
  );
}

/**
 * The full view before the key: what is met, and where the key goes. On a
 * narrow screen Set-up is a sheet, so the action opens it.
 */
export function NoKeyYet({ onAddKey }: { onAddKey: () => void }) {
  const text = strings.chat.states;
  return (
    <div className="gm-chat-view__empty">
      <Shield size={28} aria-hidden />
      <p className="gm-chat-view__empty-title">{text.noKeyTitle}</p>
      <p>{text.noKeyBody}</p>
      <ul className="gm-checks">
        <Need met="ok" label={text.onServer} />
        <Need met="bad" label={text.key} detail={text.addInSetup} />
      </ul>
      <Button kind="primary" onClick={onAddKey}>
        {text.addAdminKey}
      </Button>
    </div>
  );
}

/** An admin, before the key: what is met, then the key card. */
export function KeyNeeded({
  status,
  gateway,
}: {
  status: AiGatewayStatus;
  gateway: UseAiGatewayResult;
}) {
  const text = strings.chat;
  return (
    <div className="gm-chat__state">
      <ul className="gm-checks">
        <Need met="ok" label={text.states.onServer} />
        <Need met="bad" label={text.states.key} detail={text.states.addBelow} />
      </ul>
      <KeyCard status={status} gateway={gateway} />
    </div>
  );
}
