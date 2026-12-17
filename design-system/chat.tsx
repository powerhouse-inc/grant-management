/**
 * The offline design-system preview of the chat interface. It uses the same
 * gm-chat/gm-key/gm-chat-view classes and ph-chat-* hooks as the live app,
 * with fictional messages and no AI call. The live app's chat lives in
 * editors/grant-management/components/chat/.
 */
import {
  CheckCircle2,
  FileText,
  FolderKanban,
  Lock,
  Maximize2,
  MoreHorizontal,
  PanelRight,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "./components.js";
import { strings } from "./strings.js";

export function AgentMark() {
  return (
    <span className="gm-agent-mark" aria-hidden>
      <Sparkles size={14} />
    </span>
  );
}

export interface ChatPreviewMessage {
  id: string;
  role: "user" | "assistant";
  text?: string;
  tool?: boolean;
  showApproval?: boolean;
}

export const INITIAL_CHAT_MESSAGES: ChatPreviewMessage[] = [
  { id: "u-1", role: "user", text: strings.chat.preview.question },
  {
    id: "a-1",
    role: "assistant",
    text: strings.chat.preview.answer,
    tool: true,
    showApproval: true,
  },
];

export type ChatApproval = "waiting" | "approved" | "rejected";

interface ChatProps {
  mode: "full" | "side";
  messages: readonly ChatPreviewMessage[];
  approval: ChatApproval;
  autoApprove: boolean;
  onAutoApprove: (on: boolean) => void;
  onSend: (text: string) => void;
  onClear: () => void;
  onApproval: (decision: "approved" | "rejected") => void;
  onClose: () => void;
  onFull: () => void;
  onBeside: () => void;
  onOpenSettings: () => void;
}

function Reads() {
  const text = strings.chat;
  return (
    <div className="gm-chat__reads">
      <span>
        <FolderKanban size={13} aria-hidden />
        {text.preview.drive}
      </span>
      <span>
        <FileText size={13} aria-hidden />
        {text.readsVaultAnd.replace("{vault}", text.preview.vault)}
      </span>
    </div>
  );
}

function AutoApproveChoice({
  autoApprove,
  onAutoApprove,
}: {
  autoApprove: boolean;
  onAutoApprove: (on: boolean) => void;
}) {
  const text = strings.chat.keyCard;
  return (
    <div className="gm-key__auto">
      <label className="gm-choice">
        <input
          type="checkbox"
          role="switch"
          checked={autoApprove}
          onChange={(event) => onAutoApprove(event.target.checked)}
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

function KeyCard({
  autoApprove,
  onAutoApprove,
}: {
  autoApprove: boolean;
  onAutoApprove: (on: boolean) => void;
}) {
  const text = strings.chat.keyCard;
  const preview = strings.chat.preview;
  return (
    <section className="gm-key" aria-label={text.title}>
      <div className="gm-key__head">
        <Lock size={16} aria-hidden />
        <span className="gm-key__title">{text.title}</span>
        <span className="gm-tag" data-tone="green">
          {text.set}
        </span>
      </div>
      <p className="gm-key__set">
        <code>{preview.keySet}</code>
        <span className="gm-note">
          {text.model.replace("{model}", preview.keyModel)}
        </span>
      </p>
      <p className="gm-reassure">
        <Lock size={14} aria-hidden />
        {text.reassure}
      </p>
      <AutoApproveChoice
        autoApprove={autoApprove}
        onAutoApprove={onAutoApprove}
      />
    </section>
  );
}

function SetupCard({ onOpenSettings }: { onOpenSettings: () => void }) {
  const text = strings.chat.setup;
  const preview = strings.chat.preview;
  return (
    <section className="gm-chat-setup__card" aria-label={text.whatReads}>
      <p className="gm-chat-setup__title">{text.whatReads}</p>
      <ul className="gm-chat-setup__reads">
        <li>
          <FolderKanban size={16} aria-hidden />
          <span className="gm-truncate">{preview.drive}</span>
          <span className="gm-note">{text.thisDrive}</span>
        </li>
        <li>
          <FileText size={16} aria-hidden />
          <span className="gm-truncate">{preview.vault}</span>
          <span className="gm-note">{text.vaultLabel}</span>
        </li>
      </ul>
      <div className="gm-key__actions">
        <Button onClick={onOpenSettings}>
          {text.openSettings}
        </Button>
      </div>
    </section>
  );
}

function CitationRow() {
  const preview = strings.chat.preview;
  return (
    <>
      <h6>From the vault</h6>
      <ul>
        <li>
          <a href="#vault-note" onClick={(event) => event.preventDefault()}>
            <code>1</code>
            <code>{preview.citationKind}</code>
            <em>{preview.citationTitle}</em>
          </a>
        </li>
      </ul>
      <p>{preview.citationFound}</p>
    </>
  );
}

function Composer({ onSend }: { onSend: (text: string) => void }) {
  const preview = strings.chat.preview;
  const [value, setValue] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = value.trim();
    if (!text) return;
    onSend(text);
    setValue("");
  };
  return (
    <form className="ph-chat-composer" onSubmit={submit}>
      <div className="ph-chat-compose-row">
        <textarea
          className="ph-chat-input"
          rows={1}
          value={value}
          placeholder={preview.placeholder}
          aria-label={preview.placeholder}
          onChange={(event) => setValue(event.target.value)}
        />
        <button
          type="submit"
          className="ph-chat-send"
          aria-label={preview.send}
          title={preview.send}
          disabled={value.trim() === ""}
        >
          <Send size={15} aria-hidden />
        </button>
      </div>
    </form>
  );
}

function Thread({
  messages,
  approval,
  onSend,
  onApproval,
  autoApprove,
}: Pick<
  ChatProps,
  "messages" | "approval" | "onSend" | "onApproval" | "autoApprove"
>) {
  const preview = strings.chat.preview;
  return (
    <div className="gm-chat__held">
      <div className="ph-chat">
        <div className="ph-chat-list">
          {messages.map((message) =>
            message.role === "user" ? (
              <div key={message.id} className="ph-chat-user">
                <div className="ph-chat-bubble">{message.text}</div>
              </div>
            ) : (
              <div key={message.id} className="ph-chat-assistant">
                {message.tool ? (
                  <div className="ph-chat-tool">
                    <button type="button">
                      <CheckCircle2 size={13} aria-hidden />
                      <span>{preview.toolName}</span>
                    </button>
                    <pre>{preview.toolArgs}</pre>
                  </div>
                ) : null}
                <div>
                  <p>
                    {message.text}{" "}
                    <a
                      href="#vault-note"
                      onClick={(event) => event.preventDefault()}
                    >
                      <code>1</code>
                    </a>
                  </p>
                  {message.tool ? <CitationRow /> : null}
                </div>
                {message.showApproval ? (
                  <div className="ph-chat-approval">
                    <p>{preview.approvalTitle}</p>
                    <pre>{preview.approvalDetail}</pre>
                    <div>
                      <button
                        type="button"
                        className="ph-chat-approve"
                        disabled={approval !== "waiting"}
                        onClick={() => onApproval("approved")}
                      >
                        <CheckCircle2 size={14} aria-hidden />
                        {preview.approve}
                      </button>
                      <button
                        type="button"
                        className="ph-chat-reject"
                        disabled={approval !== "waiting"}
                        onClick={() => onApproval("rejected")}
                      >
                        <X size={14} aria-hidden />
                        {preview.reject}
                      </button>
                      {!autoApprove ? (
                        <button
                          type="button"
                          className="ph-chat-approve-all"
                          disabled={approval !== "waiting"}
                          onClick={() => onApproval("approved")}
                        >
                          {preview.approveAll}
                        </button>
                      ) : null}
                    </div>
                    {approval !== "waiting" ? (
                      <p className="gm-note">
                        {approval === "approved"
                          ? preview.approved
                          : preview.rejected}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ),
          )}
        </div>
        <Composer onSend={onSend} />
      </div>
      <div className="gm-chat__foot">
        <p className="gm-reassure">
          {autoApprove ? (
            <FileText size={14} aria-hidden />
          ) : (
            <Lock size={14} aria-hidden />
          )}
          {autoApprove ? strings.chat.autoOn : strings.chat.autoOff}
        </p>
      </div>
    </div>
  );
}

/**
 * One chat interface in either presentation: full view with Set-up beside it,
 * or the docked side panel. Both render the same fictional conversation.
 */
export function ChatMock({
  mode,
  messages,
  approval,
  autoApprove,
  onAutoApprove,
  onSend,
  onClear,
  onApproval,
  onClose,
  onFull,
  onBeside,
  onOpenSettings,
}: ChatProps) {
  const [setupOpen, setSetupOpen] = useState(false);
  const text = strings.chat;
  const view = text.view;

  const clearButton = (
    <button
      type="button"
      className="gm-btn"
      data-kind="quiet"
      disabled={messages.length === 0}
      onClick={onClear}
    >
      {text.clear}
    </button>
  );

  if (mode === "side") {
    return (
      <aside
        className="gm-chat"
        aria-label={text.title}
      >
        <div className="gm-chat__head">
          <span className="gm-chat__title">
            <AgentMark />
            {text.title}
          </span>
          <div className="gm-chat__head-end">
            {clearButton}
            <Button
              iconOnly
              kind="quiet"
              aria-label={view.openFull}
              title={view.openFull}
              onClick={onFull}
            >
              <Maximize2 size={15} aria-hidden />
            </Button>
            <Button
              iconOnly
              kind="quiet"
              aria-pressed={setupOpen}
              aria-label={setupOpen ? view.backToConversation : view.openSetUp}
              title={setupOpen ? view.backToConversation : view.openSetUpTitle}
              onClick={() => setSetupOpen((on) => !on)}
            >
              <MoreHorizontal size={16} aria-hidden />
            </Button>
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
        <Reads />
        <div className="gm-chat__body">
          {setupOpen ? (
            <div className="gm-chat__state">
              <KeyCard
                autoApprove={autoApprove}
                onAutoApprove={onAutoApprove}
              />
              <div className="gm-key__actions">
                <Button kind="quiet" onClick={() => setSetupOpen(false)}>
                  {view.backToConversation}
                </Button>
              </div>
            </div>
          ) : (
            <Thread
              messages={messages}
              approval={approval}
              autoApprove={autoApprove}
              onSend={onSend}
              onApproval={onApproval}
            />
          )}
        </div>
      </aside>
    );
  }

  return (
    <div className="gm-chat-view">
      <section className="gm-chat-view__main" aria-label={text.title}>
        <div className="gm-chat__head gm-chat-view__head">
          <span className="gm-chat__title">
            <AgentMark />
            {text.title}
          </span>
          <span className="gm-chat-view__ready">
            <span className="gm-dot gm-dot--green" />
            {view.ready}
            <span className="gm-note gm-chat-view__model">
              {strings.chat.keyCard.model.replace(
                "{model}",
                text.preview.keyModel,
              )}
            </span>
          </span>
          <div className="gm-chat__head-end">
            {clearButton}
            <Button
              kind="quiet"
              aria-label={view.openBeside}
              title={view.openBesideTitle}
              onClick={onBeside}
            >
              <PanelRight size={15} aria-hidden />
              <span className="gm-chat-view__switch-label">
                {view.openBeside}
              </span>
            </Button>
          </div>
        </div>
        <div className="gm-chat-view__body">
          <Thread
            messages={messages}
            approval={approval}
            autoApprove={autoApprove}
            onSend={onSend}
            onApproval={onApproval}
          />
        </div>
      </section>
      <aside className="gm-chat-view__side" aria-label={view.setUpTitle}>
        <div className="gm-chat-view__side-head">
          <span className="gm-chat-view__side-title">{view.setUpTitle}</span>
        </div>
        <div className="gm-chat-setup">
          <KeyCard autoApprove={autoApprove} onAutoApprove={onAutoApprove} />
          <SetupCard onOpenSettings={onOpenSettings} />
          <p className="gm-reassure">
            <Lock size={14} aria-hidden />
            {strings.chat.preview.invented}
          </p>
        </div>
      </aside>
    </div>
  );
}
