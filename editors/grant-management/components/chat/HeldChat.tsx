/**
 * The agent's service and the person's conversation, loaded with the stack's
 * chat when a view first shows it. The conversation renders into the
 * holder's slots, whichever view shows them, or none (ChatHolder.tsx). It is
 * kept outside the app (keptChats.ts), so it is there again when the person
 * comes back, and after a reload.
 */
import {
  ChatPanel,
  type AiConnection,
} from "@powerhousedao/reactor-browser/ai";
import { Info, Lock, Shield } from "lucide-react";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { hasAiNotice } from "../../kit/chat/ai-reads.js";
import { Callout } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import type { ChatSlots } from "./ChatHolder.js";
import { agentRequests } from "../../kit/chat/index.js";
import { keptChats } from "./keptChats.js";
import { useChatPlaces } from "./useChatPlaces.js";
import { useAutoApprove, usePerson } from "./useChatChoices.js";
import { useChatService, type ChatService } from "./useChatService.js";
import { useChatSetup } from "./useChatSetup.js";
import { useCitationClicks, useCitedChat } from "./useCitedChat.js";
import { useKeptChat } from "./useKeptChat.js";

interface Props {
  driveId: string;
  slots: ChatSlots;
  onService: (service: ChatService | undefined) => void;
}

/**
 * Asks the agent's service for the tab, and shows the person's conversation
 * once it may go on: on the server's service, or on the person's own key.
 * Each person has their own conversation in each drive.
 */
export default function HeldService({ driveId, slots, onService }: Props) {
  const service = useChatService(driveId);
  const person = usePerson();
  useEffect(() => onService(service), [onService, service]);
  useEffect(() => () => onService(undefined), [onService]);
  // Changing the answerer clears the conversation, as Billing does, and so
  // does a kept copy another answerer gave, after a reload too; the person's
  // switches (auto-approve, view, spot) stay.
  const connectionId = service.connection
    ? `${service.connection.baseUrl}|${service.connection.model}`
    : undefined;
  useEffect(() => {
    if (connectionId !== undefined)
      keptChats.of(driveId, person).answeredBy(connectionId);
  }, [driveId, person, connectionId]);
  // The service answered and is no longer this person's (their key removed):
  // an answer still coming stops. The conversation stays for when it is back.
  const gone =
    (service.way.way === "server" || service.way.way === "own-key") &&
    !service.connection;
  useEffect(() => {
    if (gone) keptChats.of(driveId, person).stop();
  }, [gone, driveId, person]);
  return service.connection ? (
    <HeldConversation
      key={`${service.way.way} ${person}`}
      connection={service.connection}
      driveId={driveId}
      person={person}
      slots={slots}
    />
  ) : null;
}

/** What shows before the first question, with the mode it works in. */
function Welcome({
  userName,
  autoApprove,
  vaultLocked,
  hasVault,
}: {
  userName?: string;
  autoApprove: boolean;
  /** The vault refused this person: the agent reads the drive only. */
  vaultLocked: boolean;
  hasVault: boolean;
}) {
  const text = strings.chat.welcome;
  const reads = vaultLocked
    ? text.readsLocked
    : hasVault
      ? text.reads
      : text.readsNoVault;
  return (
    <div className="gm-chat__welcome">
      <p className="gm-chat__welcome-title">
        {userName ? text.hi.replace("{name}", userName) : ""}
        {hasVault && !vaultLocked ? text.ask : text.askLocked}
      </p>
      <p className="gm-chat__welcome-text">
        {reads} {autoApprove ? text.autoOn : text.autoOff}
      </p>
      <ul className="gm-chat__promises">
        <li className="gm-reassure">
          <Lock size={14} aria-hidden />
          {text.promise}
        </li>
        <li className="gm-reassure">
          <Lock size={14} aria-hidden />
          {text.kept}
        </li>
      </ul>
    </div>
  );
}

/**
 * The person's conversation, on the stack's chat panel. It outlives this
 * component: closing the app leaves it as it is (an answer still coming keeps
 * coming, an approval keeps waiting), and only Clear ends it.
 */
function HeldConversation({
  connection,
  driveId,
  person,
  slots,
}: {
  connection: AiConnection;
  driveId: string;
  person: string;
  slots: ChatSlots;
}) {
  const { reads, vaultDriveId } = useChatPlaces(driveId);
  const [autoApprove] = useAutoApprove();
  const { tools, instructions, userName } = useChatSetup(
    driveId,
    reads.drive,
    vaultDriveId,
    autoApprove,
    reads.vaultLocked,
  );
  const kept = useKeptChat(keptChats.of(driveId, person), tools, {
    connection,
    instructions,
    autoApprove,
  });
  // Shown with the vault's documents cited by title, each opening in the vault app.
  const chat = useCitedChat(kept, vaultDriveId, reads.vaultLocked);
  useCitationClicks(slots.panel);
  // A request a page made is sent once the conversation may go on.
  const { send } = chat;
  useEffect(() => {
    const sendWaiting = () => {
      const text = agentRequests.take();
      if (text) send(text);
    };
    sendWaiting();
    return agentRequests.subscribe(sendWaiting);
  }, [send]);

  const text = strings.chat;
  const withheld = chat.messages.some((message) =>
    message.parts.some(
      (part) => part.type === "tool" && hasAiNotice(part.result),
    ),
  );
  return (
    <>
      {createPortal(
        <button
          type="button"
          className="gm-btn"
          data-kind="quiet"
          disabled={chat.messages.length === 0}
          onClick={chat.clear}
        >
          {text.clear}
        </button>,
        slots.clear,
      )}
      {createPortal(
        <>
          <ChatPanel
            chat={chat}
            suggestions={text.suggestions}
            emptyState={
              <Welcome
                userName={userName}
                autoApprove={autoApprove}
                vaultLocked={reads.vaultLocked}
                hasVault={reads.vault !== null}
              />
            }
          />
          <div className="gm-chat__foot">
            {withheld ? (
              <Callout
                tone="amber"
                role="status"
                icon={<Lock size={16} aria-hidden />}
              >
                {text.aiWithheld}
              </Callout>
            ) : null}
            {autoApprove ? (
              <p className="gm-reassure">
                <Info size={14} aria-hidden />
                {text.autoOn}
              </p>
            ) : (
              <p className="gm-reassure">
                <Shield size={14} aria-hidden />
                {text.autoOff}
              </p>
            )}
          </div>
        </>,
        slots.panel,
      )}
    </>
  );
}
