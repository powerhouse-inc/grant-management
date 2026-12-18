import type { DriveHeaderLike } from "../../kit/drive/grants-drive.js";
import {
  ambientRenownSigner,
  useRenownAuth,
  useSwitchboards,
} from "@powerhousedao/reactor-browser";
import type { Action, DocumentDispatch, PHDocument } from "document-model";
import {
  createContext,
  use,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { VIEW_ONLY } from "../../kit/access/access.js";
import {
  createLiveDrive,
  type LiveDrive,
} from "../../kit/live-drive/live-drive.js";
import {
  makeDriveWrite,
  type DriveWrite,
} from "../../kit/live-drive/drive-write.js";
import { strings } from "../../ui/strings.js";
import { askMayChange } from "../access/accessApi.js";
import { setOpenDriveServer } from "../../lib/server.js";
import { placeDrive, type DriveHome } from "../access/useDriveSwitchboard.js";
import {
  addFolderOnServer,
  createOnServer,
  deleteOnServer,
  renameOnServer,
  serverDriveSource,
  startLiveFeed,
} from "../serverWrites.js";

/**
 * Where the open drive's data comes from, for every view and record.
 *
 * Grant Management keeps every drive on a Switchboard server: it reads from
 * and writes to that server only, with its own live copy of the drive. It
 * never falls back to Connect's copy or a browser-local drive.
 */
export type DriveBackend = {
  kind: "server";
  base: string;
  driveId: string;
  live: LiveDrive;
  ready: Promise<void>;
};

const BackendContext = createContext<DriveBackend | undefined>(undefined);
/** Whether the person may change the drive: false for a view-only member; undefined until known. */
const WritableContext = createContext<boolean | undefined>(undefined);

/** How often the server is read again while its change feed is down, and while it is up. */
const FEED_DOWN_MS = 60_000;
const SAFETY_NET_MS = 5 * 60_000;

const homes = new WeakMap<object, Map<string, Promise<DriveHome>>>();
const NO_DIRECTORY = {};
/** One lookup per directory and drive, so `use` meets the same promise on every render. */
function homeOf(
  directory: Parameters<typeof placeDrive>[0],
  driveId: string,
): Promise<DriveHome> {
  const key = directory ?? NO_DIRECTORY;
  let byDrive = homes.get(key);
  if (!byDrive)
    homes.set(key, (byDrive = new Map<string, Promise<DriveHome>>()));
  let home = byDrive.get(driveId);
  if (!home) byDrive.set(driveId, (home = placeDrive(directory, driveId)));
  return home;
}

const lives = new Map<string, DriveBackend>();
/** One live copy per server and drive for the page, read once when first asked for. */
function serverBackend(base: string, driveId: string): DriveBackend {
  const key = `${base}\n${driveId}`;
  let backend = lives.get(key);
  if (!backend) {
    const live = createLiveDrive(driveId, serverDriveSource(base, driveId));
    backend = { kind: "server", base, driveId, live, ready: live.refresh() };
    lives.set(key, backend);
  }
  return backend;
}

/** Keeps a server drive's live copy current: the change feed, and a read on a slow clock as a safety net. */
function useKeptCurrent(backend: DriveBackend | undefined) {
  useEffect(() => {
    if (!backend) return;
    const { base, driveId, live } = backend;
    let down = false;
    let lastRead = Date.now();
    const read = () => {
      lastRead = Date.now();
      void live.refresh();
    };
    const listen = () =>
      startLiveFeed(base, driveId, live, {
        onEvent: () => {
          down = false;
        },
        onDown: (error) => {
          down = true;
          console.warn(
            "Grant Management: live updates paused; checking the server every minute.",
            error,
          );
        },
      });
    let stop = listen();
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastRead >= (down ? FEED_DOWN_MS : SAFETY_NET_MS))
        read();
    }, 15_000);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (down) {
        stop();
        stop = listen();
      }
      if (Date.now() - lastRead >= FEED_DOWN_MS) read();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [backend]);
}

/** Decides where the drive's data comes from and keeps its live copy current. */
export function DriveDataProvider({
  driveId,
  children,
}: {
  driveId: string;
  children: ReactNode;
}) {
  const directory = useSwitchboards();
  const home = use(homeOf(directory, driveId));
  const backend = useMemo(
    () =>
      home.kind === "server" ? serverBackend(home.base, driveId) : undefined,
    [home, driveId],
  );
  // Queries and call writes go to the server that holds this drive. Said
  // while rendering, so the screens' first queries already go there.
  setOpenDriveServer(backend?.base);
  useKeptCurrent(backend);
  const writable = useMayChange(backend);
  if (!backend) {
    return (
      <main className="gm-entry">
        <div className="gm-first-run">
          <header className="gm-stack">
            <h1 tabIndex={-1}>{strings.drive.unavailableTitle}</h1>
            <p>{strings.drive.unavailableBody}</p>
          </header>
        </div>
      </main>
    );
  }
  return (
    <BackendContext value={backend}>
      <WritableContext value={writable}>{children}</WritableContext>
    </BackendContext>
  );
}

/**
 * Whether the person may change a server drive, asked once per person (again
 * when they sign in or out).
 */
function useMayChange(backend: DriveBackend | undefined): boolean | undefined {
  const me = useRenownAuth().address;
  const [answer, setAnswer] = useState<{
    key: string;
    may: boolean | undefined;
  }>();
  const key = backend ? `${backend.base}\n${backend.driveId}\n${me ?? ""}` : "";
  useEffect(() => {
    if (!backend) return;
    let live = true;
    void askMayChange(backend.base, backend.driveId).then((may) => {
      if (live) setAnswer({ key, may });
    });
    return () => {
      live = false;
    };
  }, [backend, key]);
  if (!backend) return undefined;
  return answer?.key === key ? answer.may : undefined;
}

/** Whether the person may change the open drive; true until the server says otherwise. */
export function useDriveWritable(): boolean {
  return useContext(WritableContext) !== false;
}

/** The open drive's backend; undefined outside the app (a record opened on its own). */
export function useDriveBackend(): DriveBackend | undefined {
  return useContext(BackendContext);
}

const noSubscribe = () => () => undefined;
const nothing = () => undefined;
function useLiveSnapshot(backend: DriveBackend | undefined) {
  const live = backend?.live;
  return useSyncExternalStore(
    live ? live.subscribe : noSubscribe,
    live ? live.getSnapshot : nothing,
  );
}

/** The drive's tree, or undefined until known. */
export function useDriveNodes() {
  const backend = useDriveBackend();
  const snapshot = useLiveSnapshot(backend);
  return snapshot?.nodes;
}

/**
 * The open drive's records. It suspends while they first load and stays live;
 * a record the server refuses or no longer has is left out.
 */
export function useDriveDocuments(): readonly PHDocument[] | undefined {
  const backend = useDriveBackend();
  const snapshot = useLiveSnapshot(backend);
  if (backend && (!snapshot || snapshot.status === "loading")) {
    use(backend.ready);
  }
  return snapshot?.documents;
}

/** Whether the server drive's last read failed, and why. */
export function useDriveProblem(): string | undefined {
  const snapshot = useLiveSnapshot(useDriveBackend());
  return snapshot?.error;
}

/** Reads the server drive again; a failure keeps what was already shown. */
export function useRefreshDrive(): () => void {
  const backend = useDriveBackend();
  return useCallback(() => {
    void backend?.live.refresh();
  }, [backend]);
}

/** One record, without waiting: undefined until it is held. */
export function useRecordSafe(id: string | undefined): PHDocument | undefined {
  const snapshot = useLiveSnapshot(useDriveBackend());
  return id ? snapshot?.byId.get(id) : undefined;
}

/** The drive's slug, as its server keeps it; undefined until read. */
/** The drive's header, or undefined while the drive loads. */
export function useDriveHeader(): DriveHeaderLike | undefined {
  const snapshot = useLiveSnapshot(useDriveBackend());
  return snapshot?.drive?.header;
}

/** The drive's icon as kept. */
export function useDriveIcon(): string | null | undefined {
  const snapshot = useLiveSnapshot(useDriveBackend());
  return (
    snapshot?.drive?.state as { global?: { icon?: string | null } } | undefined
  )?.global?.icon;
}

export type { DriveWrite } from "../../kit/live-drive/drive-write.js";

function writesFor(
  backend: DriveBackend | undefined,
  writable: boolean,
): DriveWrite {
  return makeDriveWrite({
    live: backend?.live,
    writable,
    canSign: () => ambientRenownSigner() !== undefined,
    renameOnServer: (documentId, name) =>
      renameOnServer(
        backend?.base ?? "",
        backend?.driveId ?? "",
        documentId,
        name,
      ),
    deleteOnServer: (documentId) =>
      deleteOnServer(backend?.base ?? "", documentId),
    say: {
      viewOnly: VIEW_ONLY,
      noServer: strings.drive.noServer,
      signIn: strings.errors.signInRequired,
    },
  });
}

/** How the open drive is written to: always its server. */
export function useDriveWrite(): DriveWrite {
  const backend = useDriveBackend();
  const writable = useDriveWritable();
  return useMemo(() => writesFor(backend, writable), [backend, writable]);
}

/** Creates records and folders directly on the drive's server. */
export function useDriveCreate() {
  const backend = useDriveBackend();
  const writable = useDriveWritable();

  const createDocument = useCallback(
    async (
      name: string,
      documentType: string,
      folderId?: string | null,
    ): Promise<string> => {
      if (!writable) throw new Error(VIEW_ONLY);
      if (!backend) throw new Error(strings.drive.noServer);
      const id = await createOnServer(
        backend.base,
        backend.driveId,
        name,
        documentType,
        folderId ?? undefined,
      );
      await backend.live.syncTree();
      return id;
    },
    [backend, writable],
  );

  const createFolder = useCallback(
    async (name: string): Promise<string> => {
      if (!writable) throw new Error(VIEW_ONLY);
      if (!backend) throw new Error(strings.drive.noServer);
      const id = await addFolderOnServer(backend.base, backend.driveId, name);
      await backend.live.syncTree();
      return id;
    },
    [backend, writable],
  );

  return { createDocument, createFolder };
}

/**
 * A record editor's document and dispatch. Inside the app the live copy's
 * document is fresher, and the dispatch writes to the drive's server.
 */
export function useEditorRecord<D extends PHDocument, A extends Action>(
  document: D,
): [D, DocumentDispatch<A>] {
  const live = useRecordSafe(document.header.id) as D | undefined;
  const write = useDriveWrite();
  const dispatch = useMemo(
    () => write.dispatcher<A>(document.header.id),
    [write, document.header.id],
  );
  return [live ?? document, dispatch];
}
