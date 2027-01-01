import { useEffect, useState } from "react";
import { isMoving } from "../../from-server.js";
import { useSwitchboards } from "../../lib/switchboards.js";

/** Where a drive is kept, as the host's directory places it. */
export type DriveHome =
  /** On a server: `base` is its address. */
  | { kind: "server"; base: string }
  /** The directory could not place it on a server. */
  | { kind: "unknown" };

type Directory = ReturnType<typeof useSwitchboards>;

const NOWHERE: DriveHome = Object.freeze({
  kind: "unknown",
});

const KEPT = "grant-management:drive-server:";
/** The server a drive was found on before, kept in this browser. */
function lastServer(driveId: string): string | undefined {
  try {
    return localStorage.getItem(KEPT + driveId) ?? undefined;
  } catch {
    return undefined;
  }
}
function keepServer(driveId: string, base: string): void {
  try {
    localStorage.setItem(KEPT + driveId, base);
  } catch {
    // Without it, the next visit asks the directory alone.
  }
}

/** Waits before each look for a drive, in milliseconds: three seconds in all, and longer while its sync is replaced. */
const WAITS_MS = [0, 100, 200, 400, 800, 1500];

/**
 * Asks the directory of the host where a drive is kept. A host that knows a
 * server only by its sync loses the drive for a moment while that sync is set
 * up anew, as when the page stops keeping copies: it is asked again before the
 * drive counts as unknown. The sync is missing, too, when the server refused or
 * could not be reached as the page loaded: then the server it was last on counts.
 */
export async function placeDrive(
  directory: Directory,
  driveId: string,
  signal?: AbortSignal,
): Promise<DriveHome> {
  if (!directory) return NOWHERE;
  try {
    for (let look = 0; look < WAITS_MS.length || isMoving(driveId); look++) {
      const wait = WAITS_MS[look] ?? 1500;
      if (wait > 0) await new Promise((done) => setTimeout(done, wait));
      if (signal?.aborted) return NOWHERE;
      const entry = await directory.locate(driveId, signal);
      if (entry) {
        keepServer(driveId, entry.base);
        return { kind: "server", base: entry.base };
      }
      const base = lastServer(driveId);
      if (base) return { kind: "server", base };
      // With servers named in its settings, the host has asked each of them.
      if (directory.list().some((each) => each.via === "backend")) break;
    }
  } catch {
    // It could not be asked: the drive counts as unknown.
  }
  return NOWHERE;
}

/** Where this drive is kept, or undefined while it is being looked up. */
export function useDriveHome(
  driveId: string | undefined,
): DriveHome | undefined {
  const directory = useSwitchboards();
  const [found, setFound] = useState<{ driveId: string; home: DriveHome }>();
  useEffect(() => {
    if (!driveId) return;
    const ask = new AbortController();
    void placeDrive(directory, driveId, ask.signal).then((home) => {
      if (!ask.signal.aborted) setFound({ driveId, home });
    });
    return () => ask.abort();
  }, [directory, driveId]);
  return driveId && found?.driveId === driveId ? found.home : undefined;
}

/** The address of the server that holds this drive, or undefined while it is being looked up. */
export function useDriveSwitchboard(
  driveId: string | undefined,
): string | undefined {
  const home = useDriveHome(driveId);
  return home?.kind === "server" ? home.base : undefined;
}
