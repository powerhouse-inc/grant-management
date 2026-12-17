import { Maximize2, MoreHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { ChatBody } from "./ChatBody.js";
import { ChatFrame } from "./ChatFrame.js";
import { ChatSlot, useHeldChat } from "./ChatHolder.js";
import { useChatPlaces } from "./useChatPlaces.js";

interface Props {
  driveId: string;
  onClose: () => void;
  /** Moves the chat to the full view. */
  onFull: () => void;
}

/**
 * The chat as a side panel: docked on the right beside the current screen,
 * floating where the screen is narrow. It shows the conversation the app
 * holds, so closing it or moving it to the full view ends nothing.
 */
export function ChatDock({ driveId, onClose, onFull }: Props) {
  const { reads } = useChatPlaces(driveId);
  const { slots, service } = useHeldChat();
  const [setupOpen, setSetupOpen] = useState(false);
  const talking = service?.connection !== undefined;
  const text = strings.chat.view;

  // Esc closes it from anywhere inside, the held composer too: React's events
  // follow the component tree, which the held conversation is not under here.
  const panel = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const element = panel.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close.current();
    };
    element?.addEventListener("keydown", onKey);
    return () => element?.removeEventListener("keydown", onKey);
  }, []);

  const actions = (
    <>
      {talking && !setupOpen ? (
        <ChatSlot element={slots.clear} className="gm-chat__slot-clear" />
      ) : null}
      <Button
        iconOnly
        kind="quiet"
        aria-label={text.openFull}
        title={text.openFull}
        onClick={onFull}
      >
        <Maximize2 size={15} aria-hidden />
      </Button>
      {talking ? (
        <Button
          iconOnly
          kind="quiet"
          aria-pressed={setupOpen}
          aria-label={setupOpen ? text.backToConversation : text.openSetUp}
          title={setupOpen ? text.backToConversation : text.openSetUpTitle}
          onClick={() => setSetupOpen((on) => !on)}
        >
          <MoreHorizontal size={16} aria-hidden />
        </Button>
      ) : null}
    </>
  );

  return (
    <aside ref={panel} className="gm-chat" aria-label={strings.chat.title}>
      <ChatFrame reads={reads} onClose={onClose} actions={actions}>
        <ChatBody
          service={service}
          slots={slots}
          setupOpen={setupOpen}
          onSetupDone={() => setSetupOpen(false)}
        />
      </ChatFrame>
    </aside>
  );
}
