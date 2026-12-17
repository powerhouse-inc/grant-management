import { driveIconToSet } from "./app-icon.js";
import { planDriveSetup, type NodeLike } from "./drive-plan.js";

/** A drive as the place that keeps it holds it. */
export interface DriveSnapshot {
  nodes: readonly NodeLike[];
  icon: string | null | undefined;
}

/** What the set-up needs: the app passes the server's own reads and writes. */
export interface SetupDeps {
  /** The drive as its server holds it, never a copy still filling up. */
  loadDrive: () => Promise<DriveSnapshot>;
  /** Adds these folders at the drive's top level, in one change. */
  addFolders: (names: readonly string[]) => Promise<unknown>;
  addDocument: (name: string, documentType: string) => Promise<unknown>;
  /** Gives an icon-less drive the app's own icon. */
  setIcon?: (icon: string) => Promise<unknown>;
}

/** Runs in flight, per drive, so a second call joins the first. */
const running = new Map<string, Promise<number>>();

/**
 * Creates what a Grant Management drive is missing and returns how many
 * things it made. It decides from the drive as its server holds it, read
 * afresh for each run, so neither a stale copy nor one still arriving can
 * cause duplicates; when the server can't be read, nothing is made. Calls
 * made while a run is in flight share that run. A failed run is forgotten,
 * so the next call tries again from a fresh read.
 */
export function setUpDrive(
  driveId: string,
  deps: SetupDeps,
  planOf: (nodes: DriveSnapshot["nodes"]) => {
    folders: string[];
    singletons: readonly { name: string; documentType: string }[];
  } = planDriveSetup,
): Promise<number> {
  const existing = running.get(driveId);
  if (existing) return existing;
  const run = (async () => {
    const drive = await deps.loadDrive();
    const plan = planOf(drive.nodes);
    if (plan.folders.length > 0) await deps.addFolders(plan.folders);
    for (const s of plan.singletons)
      await deps.addDocument(s.name, s.documentType);
    const icon = deps.setIcon && driveIconToSet(drive.icon);
    // The tile's look is not worth failing the set-up for: a refusal leaves the default.
    if (icon) await deps.setIcon?.(icon).catch(() => undefined);
    return plan.folders.length + plan.singletons.length;
  })().finally(() => running.delete(driveId));
  running.set(driveId, run);
  return run;
}

/** Where the drive's set-up stands in this session. */
export type SetUpState = "idle" | "done" | "failed";

/**
 * The set-up state once the drive is seen again. A finished set-up goes back
 * to idle once nothing is missing, so if the drive later loses a folder or
 * its settings document, set-up runs again. One that finished while something
 * is still missing stays done, so it doesn't run over and over.
 */
export function setUpStateNow(
  state: SetUpState,
  needsSetUp: boolean,
): SetUpState {
  return state === "done" && !needsSetUp ? "idle" : state;
}
