import type {
  AiConnection,
  UseAiGatewayResult,
} from "@powerhousedao/reactor-browser/ai";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  browserKeyStore,
  chatWay,
  localConnections,
  openRouterConnection,
  ownConnection,
  selectedLocal,
  testOpenRouterKey,
  type ChatWay,
  type KeyTestOutcome,
  type LocalConnections,
  type OwnModel,
} from "../../kit/chat/index.js";
import { useChatGateway } from "./useChatGateway.js";
import { browserStorage, usePerson } from "./useChatChoices.js";

const keys = browserKeyStore(browserStorage);
const localStore = localConnections(browserStorage);

/** What the key card may do with the person's own key. It never hands the key back. */
export interface OwnKey {
  /** Tests the key with OpenRouter and keeps it here only when accepted. */
  save: (key: string) => Promise<KeyTestOutcome>;
  setModel: (model: string) => void;
  remove: () => void;
}

/** The local model servers saved for this person, and the choice of which answers. */
export interface LocalControls {
  state: LocalConnections;
  active: OwnModel | null;
  select: (baseUrl: string) => boolean;
  useDefault: () => boolean;
  keep: (item: OwnModel) => boolean;
  remove: (baseUrl: string) => boolean;
}

/**
 * The person's own OpenRouter key in this browser, and the connection made
 * from it. The key goes from the store into the connection's fetch and
 * nowhere else.
 */
function useOwnKey() {
  const person = usePerson();
  const kept = useSyncExternalStore(
    keys.subscribe,
    () => keys.read(person),
    () => undefined,
  );
  const connection = useMemo(
    () =>
      kept
        ? openRouterConnection(kept, { page: window.location.origin })
        : undefined,
    [kept],
  );
  const save = useCallback(
    async (key: string) => {
      const outcome = await testOpenRouterKey(key);
      if (outcome === "accepted") keys.save(person, key);
      return outcome;
    },
    [person],
  );
  const setModel = useCallback(
    (model: string) => keys.setModel(person, model),
    [person],
  );
  const remove = useCallback(() => keys.remove(person), [person]);
  const controls = useMemo<OwnKey>(
    () => ({ save, setModel, remove }),
    [save, setModel, remove],
  );
  return { kept, connection, controls };
}

/** The agent's service for the person: the server's, their own key's, or a local model. */
export interface ChatService extends UseAiGatewayResult {
  /** Which way the chat works without a local model, and what Set-up shows for it. */
  way: ChatWay;
  /** The connection the conversation talks through, once it may start. */
  connection: AiConnection | undefined;
  ownKey: OwnKey;
  local: LocalControls;
}

/**
 * The server's assistant service when it is the person's to use, otherwise
 * their own OpenRouter key, or a model they run themselves when chosen.
 */
export function useChatService(driveId: string): ChatService {
  const {
    gateway,
    connection: serverConnection,
    setKey,
    setDemoKey,
    resetKey,
  } = useChatGateway(driveId);
  const person = usePerson();
  const localState = useSyncExternalStore(
    localStore.subscribe,
    () => localStore.read(person),
    () => localStore.read(person),
  );
  const local = useMemo(() => selectedLocal(localState), [localState]);
  const localConnection = useMemo(
    () => (local ? ownConnection(local) : undefined),
    [local],
  );
  const own = useOwnKey();
  const way = useMemo(() => chatWay(gateway, own.kept), [gateway, own.kept]);
  const connection =
    localConnection ??
    (way.way === "server"
      ? serverConnection
      : way.way === "own-key"
        ? own.connection
        : undefined);
  const localControls = useMemo<LocalControls>(
    () => ({
      state: localState,
      active: local,
      select: (baseUrl) => localStore.setActive(person, baseUrl),
      useDefault: () => localStore.setActive(person, null),
      keep: (item) => localStore.keep(person, item),
      remove: (baseUrl) => localStore.remove(person, baseUrl),
    }),
    [localState, local, person],
  );
  return useMemo(
    () => ({
      gateway,
      connection,
      setKey,
      setDemoKey,
      resetKey,
      way,
      ownKey: own.controls,
      local: localControls,
    }),
    [
      gateway,
      connection,
      setKey,
      setDemoKey,
      resetKey,
      way,
      own.controls,
      localControls,
    ],
  );
}
