import { strings } from "../../ui/strings.js";
import { AgentMark } from "./ChatFrame.js";

/**
 * "Ask the agent", at the end of the top bar: opens the chat the way the
 * person last chose, full view or beside, and is pressed while it shows.
 */
export function ChatEntry({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const text = strings.chat;
  return (
    <button
      type="button"
      className="gm-chat-entry"
      aria-pressed={open}
      aria-label={text.entry}
      title={open ? text.closeAgent : text.entry}
      onClick={onToggle}
    >
      <AgentMark />
      <span className="gm-chat-entry__label">{text.entry}</span>
    </button>
  );
}
