import { keptConversations } from "../../kit/chat/index.js";
import { browserStorage, SIGNED_OUT } from "./useChatChoices.js";

/**
 * The page's conversations with the agent: each person's in each drive,
 * outside React, so leaving the app and coming back finds them as they were,
 * and, for a signed-in person, kept in the browser's storage for a reload
 * (kept-conversation.ts).
 */
export const keptChats = keptConversations({
  storage: browserStorage,
  keeps: (person) => person !== SIGNED_OUT,
});
