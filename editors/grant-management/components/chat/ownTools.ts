/**
 * The tools Grant Management brings to the chat itself, on the client that
 * holds the drive: its Switchboard, read and written with the person's own
 * identity like the rest of the app, and Connect for a drive held elsewhere.
 */
import { getPHStore } from "@powerhousedao/reactor-browser";
import { reactorTools, toMcpTool } from "@powerhousedao/reactor-mcp/tools";
import {
  CHAT_ACTION_TYPES,
  grantHistoryTools,
  historySource,
  serverToolClient,
  type FoundRecord,
  type HistoryClient,
  type ModelLookups,
  type OwnTools,
} from "../../kit/chat/index.js";
import { strings } from "../../ui/strings.js";
import type { DriveBackend } from "../data/driveData.js";
import { serverClient, serverDriveSource } from "../serverWrites.js";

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
const HISTORY_READS = [
  "get",
  "getOutgoingRelationships",
  "getOperations",
] as const satisfies readonly (keyof HistoryClient)[];

function foundRecord({
  header,
  state,
}: {
  header: { id: string; documentType: string };
  state?: unknown;
}): FoundRecord {
  const global =
    state && typeof state === "object" && "global" in state
      ? state.global
      : undefined;
  return { id: header.id, documentType: header.documentType, global };
}

/** A record by id or slug, on the client that holds the drive; null when it has none. */
function finder(client: Pick<HistoryClient, "get">) {
  return async (identifier: string): Promise<FoundRecord | null> => {
    try {
      return foundRecord(await client.get(identifier));
    } catch {
      return null;
    }
  };
}

/**
 * Grant Management's own tools for the open drive; resolved at each message,
 * so the latest names apply. `writeRefusal` says why nothing may be written
 * now (nobody, or someone else, signed in).
 */
export function ownTools(
  backend: DriveBackend | undefined,
  driveId: string,
  nameFor: (address: string) => string | undefined,
  writeRefusal: () => string | null,
): OwnTools {
  if (backend) {
    const server = serverClient(backend.base);
    const source = serverDriveSource(backend.base, driveId, server);
    const client = serverToolClient(
      server,
      connectClient<ModelLookups>(MODEL_READS),
      writeRefusal,
    );
    return {
      // The reactor refuses any other operation too (UNDO, REDO, PRUNE, the drive's).
      reactor: reactorTools({ allowedActionTypes: CHAT_ACTION_TYPES }).map(
        (tool) => toMcpTool(tool, { client }),
      ),
      grant: grantHistoryTools(
        historySource(server, driveId, nameFor),
        driveId,
      ),
      resolve: finder(server),
      readMany: async (ids) => (await source.getMany(ids)).map(foundRecord),
    };
  }
  const connect = connectClient<HistoryClient>(HISTORY_READS);
  return {
    grant: grantHistoryTools(historySource(connect, driveId, nameFor), driveId),
    resolve: finder(connect),
  };
}
