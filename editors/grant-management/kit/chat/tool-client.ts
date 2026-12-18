/**
 * The stack's reactor tools (`@powerhousedao/reactor-mcp/tools`) on a drive's
 * Switchboard. Connect builds them on its own client, which for a drive it
 * keeps a copy of reads that copy and sends changes as sync batches the
 * Switchboard may refuse. Grant Management reads and writes its server-only
 * drive on its Switchboard (components/data/driveData.tsx); this gives the
 * agent's tools the same client, signed with the person's own identity.
 *
 * The Switchboard's client lacks a few reads and writes the tools' client
 * type names; this fills them from what it has. The document models come
 * from Connect, which knows every package's.
 */
import type {
  IDriveWriteClient,
  IReactorClient,
  IReactorWriteClient,
  WriteHandle,
  WriteReceipt,
} from "@powerhousedao/reactor";
import type { ReactorToolClient } from "@powerhousedao/reactor-mcp/tools";
import { moveNode } from "@powerhousedao/shared/document-drive";
import { inOrder } from "../live-drive/in-order.js";

/** What the Switchboard's client offers (reactor-browser's `GraphQLReactorClient`). */
export type ServerClient = Pick<
  IReactorClient,
  | "get"
  | "find"
  | "getOperations"
  | "getOutgoingRelationships"
  | "getIncomingRelationships"
  | "getOutgoingRelationshipEdges"
  | "getIncomingRelationshipEdges"
  | "newDocument"
> & {
  readonly write: Pick<
    IReactorWriteClient,
    "create" | "execute" | "deleteDocument"
  >;
};

/** Where the document models are looked up: Connect's client. */
export type ModelLookups = Pick<
  IReactorClient,
  | "getDocumentModelModules"
  | "getDocumentModelModule"
  | "getDocumentModelModuleForDocument"
>;

/** A method of `target`, bound to it, with its own type (generics included). */
function bound<T extends object, K extends keyof T>(target: T, key: K): T[K] {
  return (target[key] as (...args: unknown[]) => unknown).bind(target) as T[K];
}

/**
 * Files a new document in a drive: the server puts it at the top, and a move
 * takes it into `parentFolder`. The handle is readable once it is filed.
 */
function addFileOn(server: ServerClient): IDriveWriteClient["addFile"] {
  return async (driveIdentifier, document, parentFolder, signal) => {
    const created = await server.write.create(
      document,
      driveIdentifier,
      signal,
    );
    if (!parentFolder) return created;
    let filed: Promise<WriteReceipt> | undefined;
    const fileIt = () =>
      (filed ??= created.readable.then(async (receipt) => {
        const moved = await server.write.execute(
          driveIdentifier,
          created.branch,
          [
            moveNode({
              srcFolder: created.documentId,
              targetParentFolder: parentFolder,
            }),
          ],
          signal,
        );
        await moved.readable;
        return receipt;
      }));
    const handle: WriteHandle = {
      jobId: created.jobId,
      documentId: created.documentId,
      branch: created.branch,
      get written() {
        return created.written;
      },
      get readable() {
        return fileIt();
      },
      document: bound(created, "document"),
    };
    return handle;
  };
}

/**
 * The reactor tools' client, on the Switchboard's client and Connect's models.
 *
 * A change is sent only while `writeRefusal` gives none: the server signs an
 * unsigned action itself, and a reducer would take the agent's change for a
 * job's (ADR 0005), so nothing is written while signed out, nor by anyone
 * other than the person the turn began with. The actions of one write keep
 * the order the agent gave (`inOrder`).
 */
export function serverToolClient(
  server: ServerClient,
  models: ModelLookups,
  writeRefusal: () => string | null = () => null,
): ReactorToolClient {
  /** Throws why nothing may be written now. */
  const mayWrite = () => {
    const why = writeRefusal();
    if (why) throw new Error(why);
  };
  const guarded =
    <A extends unknown[], R>(write: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      mayWrite();
      return write(...args);
    };
  return {
    get: bound(server, "get"),
    find: bound(server, "find"),
    getOperations: bound(server, "getOperations"),
    getOutgoingRelationships: bound(server, "getOutgoingRelationships"),
    getIncomingRelationships: bound(server, "getIncomingRelationships"),
    getOutgoingRelationshipEdges: bound(server, "getOutgoingRelationshipEdges"),
    getIncomingRelationshipEdges: bound(server, "getIncomingRelationshipEdges"),
    newDocument: bound(server, "newDocument"),
    resolveIdOrSlug: async (identifier, view, signal) =>
      (await server.get(identifier, view, signal)).header.id,
    getDocumentModelModules: bound(models, "getDocumentModelModules"),
    getDocumentModelModule: bound(models, "getDocumentModelModule"),
    getDocumentModelModuleForDocument: bound(
      models,
      "getDocumentModelModuleForDocument",
    ),
    write: {
      create: guarded(bound(server.write, "create")),
      execute: guarded((documentIdentifier, branch, actions, signal) =>
        server.write.execute(
          documentIdentifier,
          branch,
          inOrder(actions),
          signal,
        ),
      ),
      deleteDocument: guarded(bound(server.write, "deleteDocument")),
      createEmpty: guarded(async (documentModelType, options, signal) =>
        server.write.create(
          await server.newDocument(documentModelType, options, signal),
          options?.parentIdentifier,
          signal,
        ),
      ),
      drives: { addFile: guarded(addFileOn(server)) },
    },
  };
}
