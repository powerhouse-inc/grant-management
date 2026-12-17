/**
 * The one drive the server works for. The processors index, the `grants`
 * subgraph answers for and the jobs watch, read and remind in the drive whose
 * slug is `grant-management` (ADR 0004, 0017, 0018). This app opens on any
 * drive, so a drive with another slug is told plainly that the server's half
 * of the app does not run there.
 */
export const INDEXED_DRIVE_SLUG = "grant-management";

/** True when the drive is the one the server indexes; unknown counts as yes, so nothing flickers while loading. */
export function isIndexedDrive(slug: string | null | undefined): boolean {
  return slug === undefined || slug === null || slug === INDEXED_DRIVE_SLUG;
}
