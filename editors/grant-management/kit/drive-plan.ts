/**
 * What a Grant Management drive must hold, and what is missing from one.
 * Pure: it reads a list of the drive's nodes and returns a plan, so it needs
 * no React and no server.
 */

/** The parts of a drive node this module reads. */
export interface NodeLike {
  id: string;
  name: string;
  kind: string;
  parentFolder?: string | null;
  documentType?: string;
}

/**
 * Folders at the drive's top level, in the order they are created.
 * Companies make their own folder when they are added, so none are fixed.
 */
export const FOLDER_NAMES: readonly string[] = [];

/** Records the drive holds exactly one of. */
export const SINGLETONS = [
  { name: "Grant Settings", documentType: "grant-management/settings" },
] as const;

export type Singleton = (typeof SINGLETONS)[number];

export interface DrivePlan {
  folders: string[];
  singletons: Singleton[];
}

const norm = (name: string) => name.trim().toLowerCase();

/** The folders and single records that the drive does not have yet. */
export function planDriveSetup(nodes: readonly NodeLike[]): DrivePlan {
  const topFolders = new Set(
    nodes
      .filter(
        (n) => n.kind.toLowerCase() === "folder" && n.parentFolder == null,
      )
      .map((n) => norm(n.name)),
  );
  const types = new Set(
    nodes
      .filter((n) => n.kind.toLowerCase() === "file")
      .map((n) => n.documentType),
  );
  return {
    folders: FOLDER_NAMES.filter((name) => !topFolders.has(norm(name))),
    singletons: SINGLETONS.filter((s) => !types.has(s.documentType)),
  };
}

/** The id of a top-level folder by its name (any letter case), if the drive has it. */
export function topFolderId(
  nodes: readonly NodeLike[],
  name: string,
): string | undefined {
  return nodes.find(
    (n) =>
      n.kind.toLowerCase() === "folder" &&
      !n.parentFolder &&
      norm(n.name) === norm(name),
  )?.id;
}
