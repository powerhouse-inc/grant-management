/**
 * Where the sidebar sits, from the width of the app's own frame (not the
 * window: Connect's rail takes 58 px of it from 640 px up) and the person's
 * press of the collapse button. The same breakpoints as the knowledge vault.
 */

/** Below this frame width the sidebar is a drawer behind a menu button (a phone). */
export const DRAWER_BELOW = 640;
/** Below this frame width the sidebar is a labelled icon rail (a tablet). */
export const RAIL_BELOW = 900;

/** The whole sidebar, a labelled icon rail, or a drawer opened from the top bar. */
export type SidebarMode = "full" | "rail" | "drawer";

/** The mode a frame of a given width gets by itself. */
export type SidebarBand = SidebarMode;

/**
 * The person's last press of the collapse button: the mode they chose, and
 * the band they chose it in. It holds only while the frame stays in that band.
 */
export type SidebarChoice = {
  readonly mode: "full" | "rail";
  readonly band: "full" | "rail";
};

/** The band for a frame this wide. An unmeasured frame (0) keeps the full sidebar. */
export function frameBand(frameWidth: number): SidebarBand {
  if (!(frameWidth > 0)) return "full";
  if (frameWidth < DRAWER_BELOW) return "drawer";
  if (frameWidth < RAIL_BELOW) return "rail";
  return "full";
}

/**
 * What shows. A phone always gets the drawer. Elsewhere the person's choice
 * wins while the frame is in the band they made it in; in another band the
 * frame decides again, so narrowing the window still minimises the sidebar.
 */
export function sidebarMode(
  band: SidebarBand,
  choice: SidebarChoice | undefined,
): SidebarMode {
  if (band === "drawer") return "drawer";
  return choice?.band === band ? choice.mode : band;
}

/** What a press of the collapse button chooses. On a phone it chooses nothing. */
export function toggleSidebar(
  band: SidebarBand,
  choice: SidebarChoice | undefined,
): SidebarChoice | undefined {
  if (band === "drawer") return choice;
  return {
    mode: sidebarMode(band, choice) === "rail" ? "full" : "rail",
    band,
  };
}
