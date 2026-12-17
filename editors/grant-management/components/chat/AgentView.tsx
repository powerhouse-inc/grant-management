import { MoreHorizontal, PanelRight, X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { hostLabel, type OwnModel } from "../../kit/chat/index.js";
import { fill } from "../../lib/call/text.js";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { AgentMark, ChatConnecting } from "./ChatFrame.js";
import { ChatSlot, useHeldChat } from "./ChatHolder.js";
import { ChatSetup } from "./ChatSetup.js";
import { ChatUnreachable, NoKeyYet, NoOwnKeyYet } from "./ChatStates.js";
import { useChatPlaces } from "./useChatPlaces.js";

interface Props {
  driveId: string;
  /** Moves the chat beside the screen the person came from. */
  onBeside: () => void;
  onOpenSettings: () => void;
}

function modelLabel(service: NonNullable<ReturnType<typeof useHeldChat>["service"]>) {
  const local: OwnModel | null = service.local.active;
  if (local)
    return fill(strings.chat.local.hostModel, {
      host: hostLabel(local.baseUrl),
      model: local.model,
    });
  return service.way.way === "server"
    ? service.way.status.model
    : service.way.way === "own-key"
      ? service.way.saved?.model
      : undefined;
}

/**
 * The chat in full view: the conversation fills the view, its composer fixed
 * at the foot, with Set-up in a pane beside it; where two panes don't fit,
 * Set-up opens as a sheet from the ⋯ in the conversation's header. The
 * conversation is the one the app holds, so leaving the view ends nothing.
 */
export function AgentView({ driveId, onBeside, onOpenSettings }: Props) {
  const { slots, service } = useHeldChat();
  const { reads } = useChatPlaces(driveId);
  const [sheet, setSheet] = useState(false);
  const way = service?.way;
  const text = strings.chat;
  const talking = service?.connection !== undefined;
  const hasSetup =
    service !== undefined &&
    (way?.way === "server" ||
      way?.way === "own-key" ||
      service.local.active !== null);
  const model = service ? modelLabel(service) : undefined;

  const body = talking ? (
    <ChatSlot element={slots.panel} className="gm-chat__slot" />
  ) : !way || way.way === "asking" ? (
    <ChatConnecting />
  ) : way.way === "unreachable" ? (
    <ChatUnreachable message={way.message} />
  ) : way.way === "server" ? (
    <NoKeyYet onAddKey={() => setSheet(true)} />
  ) : (
    <NoOwnKeyYet onAddKey={() => setSheet(true)} />
  );

  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.stopPropagation();
    setSheet(false);
  };

  return (
    <div className={hasSetup ? "gm-chat-view" : "gm-chat-view gm-chat-view--single"}>
      <section className="gm-chat-view__main" aria-label={text.title}>
        <div className="gm-chat__head gm-chat-view__head">
          <span className="gm-chat__title">
            <AgentMark />
            {text.title}
          </span>
          {talking ? (
            <span className="gm-chat-view__ready">
              <span className="gm-dot gm-dot--green" />
              {text.view.ready}
              <span className="gm-note gm-chat-view__model">{model}</span>
            </span>
          ) : null}
          <div className="gm-chat__head-end">
            {talking ? (
              <ChatSlot element={slots.clear} className="gm-chat__slot-clear" />
            ) : null}
            <Button
              kind="quiet"
              aria-label={text.view.openBeside}
              title={text.view.openBesideTitle}
              onClick={onBeside}
            >
              <PanelRight size={15} aria-hidden />
              <span className="gm-chat-view__switch-label">
                {text.view.openBeside}
              </span>
            </Button>
            {hasSetup ? (
              <Button
                iconOnly
                kind="quiet"
                className="gm-chat-view__more"
                aria-label={text.view.openSetUp}
                aria-haspopup="dialog"
                aria-expanded={sheet}
                title={text.view.setUpTitle}
                onClick={() => setSheet(true)}
              >
                <MoreHorizontal size={16} aria-hidden />
              </Button>
            ) : null}
          </div>
        </div>
        <div className="gm-chat-view__body">{body}</div>
      </section>
      {service &&
      (way?.way === "server" ||
        way?.way === "own-key" ||
        service.local.active !== null) ? (
        <aside
          className={
            sheet ? "gm-chat-view__side is-open" : "gm-chat-view__side"
          }
          aria-label={text.view.setUpTitle}
          onKeyDown={closeOnEscape}
        >
          <div className="gm-chat-view__side-head">
            <span className="gm-chat-view__side-title">
              {text.view.setUpTitle}
            </span>
            <Button
              iconOnly
              kind="quiet"
              className="gm-chat-view__side-close"
              aria-label={text.view.closeSetUp}
              title={strings.common.close}
              onClick={() => setSheet(false)}
            >
              <X size={16} aria-hidden />
            </Button>
          </div>
          <ChatSetup
            service={service}
            reads={reads}
            onOpenSettings={onOpenSettings}
          />
        </aside>
      ) : null}
    </div>
  );
}
