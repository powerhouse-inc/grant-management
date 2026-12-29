import { useReactorHalves } from "@powerhousedao/reactor-browser";
import {
  getAiSettings,
  ReactorChatAgent,
  subscribeAiSettings,
  useChatContext,
  type AiConnection,
  type AiToolsProvider,
  type ChatImage,
  type UseReactorChatResult,
} from "@powerhousedao/reactor-browser/ai";
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { alwaysAsks, type KeptConversation } from "../../kit/chat/index.js";
import { fill } from "../../lib/call/text.js";
import { strings } from "../../ui/strings.js";
import { useSwitchboards } from "../../lib/switchboards.js";

/**
 * The stack's `useReactorChat`, on a kept conversation: the same agent, the
 * same events and the same result for its `ChatPanel`, but the conversation
 * lives outside this component, so it outlasts the app closing.
 *
 * The agent asks for every write. The kept conversation approves the
 * ordinary ones itself under auto-approve, and shows the card for a
 * decision, a permission or a delete whatever auto-approve says.
 */
export function useKeptChat(
  chat: KeptConversation,
  tools: AiToolsProvider,
  options: { connection: AiConnection; instructions: string; autoApprove: boolean },
): UseReactorChatResult {
  const { connection, instructions, autoApprove } = options;
  const view = useSyncExternalStore(chat.subscribe, chat.view, chat.view);
  const settings = useSyncExternalStore(subscribeAiSettings, getAiSettings);
  const context = useChatContext();
  const switchboards = useSwitchboards();
  const reactor = useReactorHalves();
  // Read at each step: an answer still coming follows the latest, and the
  // last ones once this view has closed.
  const latest = useRef({ autoApprove, services: { switchboards, reactor } });
  useEffect(() => {
    latest.current = { autoApprove, services: { switchboards, reactor } };
  });

  const send = useCallback(
    (text: string, images: ChatImage[] = []) => {
      void chat.send(text, images, async (turn) => {
        let descriptors: Awaited<ReturnType<AiToolsProvider>>;
        try {
          descriptors = await tools();
        } catch (error) {
          throw new Error(
            fill(strings.chat.toolsLoadError, {
              detail: error instanceof Error ? error.message : String(error),
            }),
          );
        }
        if (descriptors.length === 0) throw new Error(strings.chat.noTools);
        return new ReactorChatAgent({
          settings: getAiSettings(),
          connection,
          // Never the agent's own: which writes skip the card is the kept conversation's.
          autoApprove: () => false,
          instructions,
          tools: descriptors,
          context,
          services: () => latest.current.services,
          ...turn,
        });
      }, {
        autoApprove: () => latest.current.autoApprove,
        alwaysAsks,
      });
    },
    [chat, tools, connection, instructions, context],
  );

  return useMemo(
    () => ({
      ...view,
      settings,
      configured: true,
      send,
      stop: chat.stop,
      approve: chat.approve,
      approveAll: chat.approveAll,
      reject: chat.reject,
      clear: chat.clear,
    }),
    [view, settings, send, chat],
  );
}
