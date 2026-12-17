import { ChevronRight, FileText, FolderKanban, Lock } from "lucide-react";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import type { ChatReads } from "./ChatFrame.js";
import { ConnectionPanel } from "./ConnectionPanel.js";
import type { ChatService } from "./useChatService.js";

interface Props {
  service: ChatService;
  reads: ChatReads;
  onOpenSettings: () => void;
}

/**
 * Set-up, beside the conversation in the full view: the connection cards
 * (the server's, the person's own OpenRouter key, or a local model), and what
 * the agent reads. The vault is chosen in Settings.
 */
export function ChatSetup({ service, reads, onOpenSettings }: Props) {
  const text = strings.chat.setup;
  return (
    <div className="gm-chat-setup">
      <ConnectionPanel service={service} />
      <section className="gm-chat-setup__card" aria-label={text.whatReads}>
        <p className="gm-chat-setup__title">{text.whatReads}</p>
        <ul className="gm-chat-setup__reads">
          <li>
            <FolderKanban size={16} aria-hidden />
            <span className="gm-truncate">{reads.drive}</span>
            <span className="gm-note">{text.thisDrive}</span>
          </li>
          <li>
            {reads.vault !== null && reads.vaultLocked ? (
              <Lock size={16} aria-hidden />
            ) : (
              <FileText size={16} aria-hidden />
            )}
            {reads.vault === null ? (
              <span>{text.noVault}</span>
            ) : (
              <>
                <span className="gm-truncate">{reads.vault}</span>
                <span className="gm-note">
                  {reads.vaultLocked ? text.noAccess : text.vaultLabel}
                </span>
              </>
            )}
          </li>
        </ul>
        {reads.vault !== null && reads.vaultLocked ? (
          <p className="gm-reassure">
            <Lock size={14} aria-hidden />
            {text.lockedNote}
          </p>
        ) : null}
        {reads.vault === null ? (
          <p className="gm-reassure">
            <FileText size={14} aria-hidden />
            {text.noVaultNote}
          </p>
        ) : null}
        <div className="gm-key__actions">
          <Button onClick={onOpenSettings}>
            {text.openSettings}
            <ChevronRight size={15} aria-hidden />
          </Button>
        </div>
      </section>
    </div>
  );
}
