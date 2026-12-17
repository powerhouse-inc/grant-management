import { Cloud, FileText, FolderKanban, Lock, Sparkles, X } from "lucide-react";
import type { ReactNode } from "react";
import { fill } from "../../lib/call/text.js";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

/** The agent's mark: the gradient, which means the agent and nothing else. */
export function AgentMark() {
  return (
    <span className="gm-agent-mark" aria-hidden>
      <Sparkles size={14} />
    </span>
  );
}

/** What the agent reads: this drive, and the vault named in Settings. */
export interface ChatReads {
  drive: string;
  /** The vault's name, or null when Settings names none. */
  vault: string | null;
  /** The vault refused this person: the agent does not read it. */
  vaultLocked: boolean;
}

interface Props {
  reads: ChatReads;
  onClose: () => void;
  /** Buttons before Close, for the view inside. */
  actions?: ReactNode;
  children: ReactNode;
}

/** The panel's head, the line of what it reads, and the body below. */
export function ChatFrame({ reads, onClose, actions, children }: Props) {
  const text = strings.chat;
  return (
    <>
      <div className="gm-chat__head">
        <span className="gm-chat__title">
          <AgentMark />
          {text.title}
        </span>
        <div className="gm-chat__head-end">
          {actions}
          <Button
            iconOnly
            kind="quiet"
            aria-label={text.closeAgent}
            title={strings.common.close}
            onClick={onClose}
          >
            <X size={16} aria-hidden />
          </Button>
        </div>
      </div>
      <div className="gm-chat__reads">
        <span>
          <FolderKanban size={13} aria-hidden />
          {fill(text.readsDrive, { drive: reads.drive })}
        </span>
        <span>
          {reads.vault !== null && reads.vaultLocked ? (
            <Lock size={13} aria-hidden />
          ) : (
            <FileText size={13} aria-hidden />
          )}
          {reads.vault === null
            ? text.readsVaultNone
            : reads.vaultLocked
              ? fill(text.readsVaultLocked, { vault: reads.vault })
              : fill(text.readsVaultAnd, { vault: reads.vault })}
        </span>
      </div>
      <div className="gm-chat__body">{children}</div>
    </>
  );
}

/** While the agent's service answers. */
export function ChatConnecting() {
  return (
    <div className="gm-chat__state">
      <p className="gm-chat__waiting" role="status">
        <Cloud size={16} aria-hidden />
        {strings.chat.connecting}
      </p>
    </div>
  );
}
