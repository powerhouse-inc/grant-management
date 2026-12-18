/**
 * Whether the server's half of the app works for this drive. The processors
 * index, the `grants` subgraph answers for and the jobs watch, read and remind
 * in every drive made for this app (ADR 0023), whatever its slug or name. This
 * app can still be opened on another drive, which is then told plainly that the
 * server does not work there.
 */
import {
  isGrantsDrive,
  type DriveHeaderLike,
} from "../kit/drive/grants-drive.js";

/** True when the server works for the drive; unknown counts as yes, so nothing flickers while loading. */
export function isIndexedDrive(header: DriveHeaderLike | undefined): boolean {
  return header === undefined || isGrantsDrive(header);
}
