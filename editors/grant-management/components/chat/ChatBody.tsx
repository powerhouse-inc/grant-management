/**
 * What the side panel shows: connecting, unreachable, the connection cards
 * (server gateway, own OpenRouter key, or a local model) and the conversation
 * the app holds, with Set-up over it while open.
 */
import { ChevronLeft } from "lucide-react";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { ChatConnecting } from "./ChatFrame.js";
import { ChatSlot, type ChatSlots } from "./ChatHolder.js";
import { ChatUnreachable } from "./ChatStates.js";
import { ConnectionPanel } from "./ConnectionPanel.js";
import type { ChatService } from "./useChatService.js";

interface Props {
  service: ChatService | undefined;
  slots: ChatSlots;
  /** Set-up (the connection cards) shows over the conversation. */
  setupOpen: boolean;
  onSetupDone: () => void;
}

export function ChatBody({
  service,
  slots,
  setupOpen,
  onSetupDone,
}: Props) {
  if (!service) return <ChatConnecting />;
  const way = service.way;
  const talking = service.connection !== undefined;
  if (!talking) {
    if (way.way === "asking") return <ChatConnecting />;
    if (way.way === "unreachable")
      return <ChatUnreachable message={way.message} />;
    return (
      <div className="gm-chat__state">
        <ConnectionPanel service={service} />
      </div>
    );
  }
  return (
    <>
      {setupOpen ? (
        <div className="gm-chat__state">
          <ConnectionPanel service={service} onDone={onSetupDone} />
          <div className="gm-key__actions">
            <Button kind="quiet" onClick={onSetupDone}>
              <ChevronLeft size={16} aria-hidden />
              {strings.chat.view.backToConversation}
            </Button>
          </div>
        </div>
      ) : null}
      <ChatSlot
        element={slots.panel}
        className="gm-chat__slot"
        hidden={setupOpen}
      />
    </>
  );
}
