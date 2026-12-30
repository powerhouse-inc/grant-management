/**
 * Links to documents in this Connect, such as a vault's notes and sources.
 * They open in this tab through Connect's own navigation: Connect holds the
 * vault's drive, where a fresh tab on a protected host may not reach the
 * document, and Back returns to Grant Management as it was. A modified or
 * middle click is the browser's: a new tab.
 */
import {
  extractDriveSlugFromPath,
  extractNodeSlugFromPath,
  getNodeTarget,
  getTargetHref,
  isFileNodeKind,
  makeDriveSlug,
  useDocumentLinkProps,
  useLinkProps,
  type LinkProps,
  type PHNavigationTarget,
  type useDrives,
} from "@powerhousedao/reactor-browser";

type Drive = NonNullable<ReturnType<typeof useDrives>>[number];

/** Where a link in this Connect opens, as a drive and an entry; undefined for any other link. */
export function inAppTarget(href: string): PHNavigationTarget | undefined {
  let url: URL;
  try {
    url = new URL(href, window.location.origin);
  } catch {
    return undefined;
  }
  if (url.origin !== window.location.origin) return undefined;
  const driveSlug = extractDriveSlugFromPath(url.pathname);
  const nodeSlug = extractNodeSlugFromPath(url.pathname);
  if (!driveSlug || !nodeSlug) return undefined;
  try {
    return {
      driveSlug: decodeURIComponent(driveSlug),
      nodeSlug: decodeURIComponent(nodeSlug),
    };
  } catch {
    return undefined;
  }
}

/**
 * The files a drive lists. Connect's list also holds drives of other kinds,
 * such as an account, which have no nodes at all.
 */
export function filesIn(drive: Drive | undefined) {
  const nodes = drive?.state.global.nodes as
    | Drive["state"]["global"]["nodes"]
    | undefined;
  return (nodes ?? []).filter(isFileNodeKind);
}

/** The address of a document in a drive, by the drive's id or slug, for a link in text. */
export function documentHref(
  drives: readonly Drive[] | undefined,
  driveRef: string,
  documentId: string,
): string {
  const drive = drives?.find(
    (each) => each.header.id === driveRef || each.header.slug === driveRef,
  );
  const entry = filesIn(drive).find((node) => node.id === documentId);
  const target: PHNavigationTarget = (drive &&
    entry &&
    getNodeTarget(entry, drive)) || {
    driveSlug: drive ? makeDriveSlug(drive) : driveRef,
    nodeSlug: documentId,
  };
  return new URL(getTargetHref(target), window.location.origin).href;
}

/**
 * Props for an `<a>` that opens a vault document in this tab: through the
 * loaded drive that lists it, or by the vault's id while Connect hasn't
 * loaded it. Undefined without a vault or a document.
 */
export function useVaultLinkProps(
  vaultDriveId: string | null,
  documentId: string | null | undefined,
): LinkProps | undefined {
  const listed = useDocumentLinkProps(documentId);
  const byId = useLinkProps(
    vaultDriveId && documentId
      ? { driveSlug: vaultDriveId, nodeSlug: documentId }
      : undefined,
  );
  if (!vaultDriveId || !documentId) return undefined;
  return listed ?? byId;
}
