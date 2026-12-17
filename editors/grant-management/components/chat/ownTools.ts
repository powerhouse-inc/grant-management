/**
 * The tools Grant Management brings to the chat itself, on the client that
 * holds the drive: its Switchboard, read and written with the person's own
 * identity like the rest of the app, and Connect for a drive held elsewhere.
 */
import { getPHStore } from "@powerhousedao/reactor-browser";
import { reactorTools, toMcpTool } from "@powerhousedao/reactor-mcp/tools";
import {
  grantHistoryTools,
  historySource,
  serverToolClient,
  type HistoryClient,
  type ModelLookups,
  type OwnTools,
} from "../../kit/chat/index.js";
import { strings } from "../../ui/strings.js";
import type { DriveBackend } from "../data/driveData.js";
import { serverClient } from "../serverWrites.js";

/**
 * Connect's reactor client, for what `needs` names. Its type lists fewer reads
 * than it has (Connect's own tools call the model and relationship reads on
 * it), so each one used is checked here rather than assumed.
 */
function connectClient<T extends object>(needs: readonly (keyof T)[]): T {
  const client = getPHStore()?.reactorClient as Partial<T> | undefined;
  if (!client || needs.some((name) => typeof client[name] !== "function"))
    throw new Error(strings.chat.reactorUnavailable);
  return client as T;
}

const MODEL_READS = [
  "getDocumentModelModules",
  "getDocumentModelModule",
  "getDocumentModelModuleForDocument",
] as const satisfies readonly (keyof ModelLookups)[];
const HISTORY_READS = ["get", "getOutgoingRelationships", "getOperations"] as const satisfies readonly (keyof HistoryClient)[];

/** Grant Management's own tools for the open drive; resolved at each message, so the latest names apply. */
export function ownTools(
  backend: DriveBackend | undefined,
  driveId: string,
  nameFor: (address: string) => string | undefined,
): OwnTools {
  if (backend) {
    const server = serverClient(backend.base);
    const client = serverToolClient(server, connectClient<ModelLookups>(MODEL_READS));
    return {
      reactor: reactorTools().map((tool) => toMcpTool(tool, { client })),
      grant: grantHistoryTools(historySource(server, driveId, nameFor), driveId),
    };
  }
  const connect = connectClient<HistoryClient>(HISTORY_READS);
  return {
    grant: grantHistoryTools(historySource(connect, driveId, nameFor), driveId),
  };
}
