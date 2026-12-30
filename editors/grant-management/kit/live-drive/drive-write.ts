/**
 * How the app writes to its drive's server: what it refuses before anything
 * is sent. Pure: the server and the sign-in are ports, so the rules are
 * tested without a network.
 *
 * A person's change is always signed. The server signs an action that
 * arrives unsigned itself, and a reducer would then take a person's change
 * for a job's (ADR 0005), so a change made while signed out never leaves.
 * The one exception is adding the first decider while nobody may decide,
 * which the Grant Settings reducer lets anyone do: `dispatchUnsigned`.
 */
import type { Action, DocumentDispatch } from "document-model";
import type { LiveDrive } from "./live-drive.js";

type OnErrors = (errors: Error[]) => void;
type OnSuccess = Parameters<DocumentDispatch>[2];

export interface DriveWrite {
  /** Sends actions to a document on the drive's server, signed by the person; refused when signed out. */
  dispatchTo: (
    actions: Action | Action[],
    documentId: string,
    onErrors?: OnErrors,
    onSuccess?: OnSuccess,
  ) => Promise<void>;
  /**
   * Sends actions without asking for a signature. Only for adding the first
   * decider while nobody may decide, before anyone can sign as a listed person.
   */
  dispatchUnsigned: DriveWrite["dispatchTo"];
  /** A document's dispatch, as Connect hands one to an editor; the same function each time. */
  dispatcher: <A extends Action>(documentId: string) => DocumentDispatch<A>;
  /** Renames a record and its entry in the drive; throws with the reason when it is refused. */
  rename: (documentId: string, name: string) => Promise<void>;
  /** Deletes a record for everyone in the space; throws with the reason when it is refused. */
  remove: (documentId: string) => Promise<void>;
}

export interface DriveWritePorts {
  /** The drive's live copy; undefined when the drive is on no server. */
  live: Pick<LiveDrive, "write" | "syncTree"> | undefined;
  /** False for a view-only member. */
  writable: boolean;
  /** Whether a person is signed in and can sign an action now. */
  canSign: () => boolean;
  renameOnServer: (documentId: string, name: string) => Promise<void>;
  deleteOnServer: (documentId: string) => Promise<void>;
  /** An error of the server or the network, in words a person can use. */
  plainly?: (error: unknown) => Error;
  /** The sentences for each refusal. */
  say: { viewOnly: string; noServer: string; signIn: string };
}

export function makeDriveWrite(ports: DriveWritePorts): DriveWrite {
  const { live, writable, say } = ports;
  const plainly =
    ports.plainly ??
    ((e: unknown) => (e instanceof Error ? e : new Error(String(e))));

  /** Why nothing may be written now, or undefined when it may. */
  const refusal = (signed: boolean): string | undefined => {
    if (!writable) return say.viewOnly;
    if (!live) return say.noServer;
    if (signed && !ports.canSign()) return say.signIn;
    return undefined;
  };

  const sender =
    (signed: boolean): DriveWrite["dispatchTo"] =>
    async (actions, documentId, onErrors, onSuccess) => {
      const why = refusal(signed);
      if (why !== undefined || !live) {
        // Told at once; nothing is sent to be refused.
        await Promise.resolve();
        onErrors?.([new Error(why ?? say.noServer)]);
        return;
      }
      try {
        const { document, rejected } = await live.write(
          documentId,
          Array.isArray(actions) ? actions : [actions],
        );
        if (rejected.length > 0) onErrors?.(rejected);
        onSuccess?.(document, { rejected });
      } catch (e) {
        onErrors?.([plainly(e)]);
      }
    };

  const dispatchTo = sender(true);
  const dispatchers = new Map<string, DocumentDispatch<Action>>();

  /** Makes a change to the drive and reads its tree again; throws the reason, signed or not. */
  const changeDrive = async (change: () => Promise<void>) => {
    const why = refusal(false);
    if (why !== undefined) throw new Error(why);
    await change().catch((e: unknown) => {
      throw plainly(e);
    });
    // It is done. If the tree cannot be read now, the live copy brings it later.
    await live?.syncTree().catch(() => undefined);
  };

  return {
    dispatchTo,
    dispatchUnsigned: sender(false),
    dispatcher: <A extends Action>(documentId: string): DocumentDispatch<A> => {
      let d = dispatchers.get(documentId);
      if (!d) {
        d = (actions, onErrors, onSuccess) => {
          if (actions !== undefined)
            void dispatchTo(actions, documentId, onErrors, onSuccess);
        };
        dispatchers.set(documentId, d);
      }
      return d;
    },
    rename: (documentId, name) =>
      changeDrive(() => ports.renameOnServer(documentId, name)),
    remove: (documentId) => changeDrive(() => ports.deleteOnServer(documentId)),
  };
}
