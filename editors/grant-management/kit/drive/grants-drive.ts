/**
 * Which drives are Grant Management drives (ADR 0023). A drive is one when its
 * preferred editor is this app's. That is set when the drive is made for the
 * app, it is in the drive's header, and the header is all a processor factory
 * sees, before the drive holds any document. The slug and the name are the
 * drive owner's to choose, so nothing here reads them.
 */

/** This app's editor id, as `module.ts` declares it. */
export const GRANTS_EDITOR_ID = "grant-management";

/** The part of a document header the rule reads. */
export type DriveHeaderLike =
  | { meta?: { preferredEditor?: string | null } | null }
  | null
  | undefined;

/** True when the drive was made for this app. */
export function isGrantsDrive(header: DriveHeaderLike): boolean {
  return header?.meta?.preferredEditor === GRANTS_EDITOR_ID;
}
