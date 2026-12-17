/**
 * The app's icon for its drive tile. Connect draws a drive's tile from the
 * drive's own `icon` (an image URL); an app cannot declare one, so the app
 * gives its drive this icon on open. The SVG is the design system's
 * `app-icon.svg`; a test keeps the two identical.
 */
const APP_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512" id="grant-management-app-icon">\n  <title>Grant Management</title>\n  <defs>\n    <linearGradient id="gm-tile" x1="0" y1="0" x2="1" y2="1">\n      <stop offset="0" stop-color="#1ea070"/>\n      <stop offset="1" stop-color="#0f6148"/>\n    </linearGradient>\n  </defs>\n  <rect width="512" height="512" rx="68" fill="url(#gm-tile)"/>\n  <g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="22">\n    <path stroke="#ffffff" d="M312 108H146c-14 0-24 10-24 24v248c0 14 10 24 24 24h92"/>\n    <path stroke="#ffffff" d="M312 108v64h64l-64-64Z"/>\n    <path stroke="#ffffff" d="M376 172v58"/>\n    <path stroke="#ffffff" d="M174 218h108M174 274h74"/>\n    <circle cx="332" cy="336" r="66" stroke="#ffd25c"/>\n    <path stroke="#ffd25c" d="M303 336l20 20 39-40"/>\n  </g>\n</svg>';

/** The icon as a self-contained image URL, so it works on any host. */
export const APP_ICON_URL = `data:image/svg+xml,${encodeURIComponent(APP_ICON_SVG)}`;

/** Every version of the app's icon carries this id, so a newer one can replace it. */
const MARK = encodeURIComponent('id="grant-management-app-icon"');

/**
 * The icon to give a drive: the app's when it has none or has an earlier
 * version of the app's own; nothing when it has an icon someone chose.
 */
export function driveIconToSet(
  current: string | null | undefined,
): string | null {
  if (!current?.trim()) return APP_ICON_URL;
  const ours =
    current.startsWith("data:image/svg+xml,") && current.includes(MARK);
  return ours && current !== APP_ICON_URL ? APP_ICON_URL : null;
}
