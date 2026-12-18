import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Building2,
  Compass,
  FolderKanban,
  Menu,
  PanelLeft,
  Settings,
  X,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { NavId } from "../lib/routes.js";
import { frameBand, sidebarMode, toggleSidebar } from "../lib/sidebar.js";
import type { SidebarBand, SidebarChoice } from "../lib/sidebar.js";
import { strings } from "../ui/strings.js";

const NAV_ICONS: Record<NavId, LucideIcon> = {
  Now: Zap,
  Calls: Compass,
  Applications: FolderKanban,
  Company: Building2,
  Settings,
};

const NAV_LABELS: Record<NavId, string> = {
  Now: strings.nav.now,
  Calls: strings.nav.calls,
  Applications: strings.nav.applications,
  Company: strings.nav.company,
  Settings: strings.nav.settings,
};

const MAIN_NAV: readonly NavId[] = ["Now", "Calls", "Applications", "Company"];

/** The app's mark: a sheet with a seal, drawn in the theme's own colours. */
function BrandMark() {
  return (
    <span className="gm-brand-mark" aria-hidden>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <rect width="24" height="24" rx="6" fill="var(--gm-primary)" />
        <rect
          x="7"
          y="5"
          width="8.5"
          height="12"
          rx="1.6"
          fill="var(--gm-on-primary)"
        />
        <circle
          cx="15.8"
          cy="15.4"
          r="3"
          fill="var(--gm-amber-bg)"
          stroke="var(--gm-primary)"
          strokeWidth="1.2"
        />
      </svg>
    </span>
  );
}

type AppShellProps = {
  /** The navigation entry that is lit. */
  nav: NavId;
  /** Changes when the screen changes, so the page scrolls back to its top. */
  routeKey: string;
  onNavigate: (dest: NavId) => void;
  /** The number beside an entry. Left out while it isn't known. */
  counts?: Partial<Record<NavId, number>>;
  companyName?: string;
  /** Buttons at the right of the top bar. */
  actions?: ReactNode;
  /** The docked side panel, when the chat is open beside the screen. */
  chat?: ReactNode;
  /** The full-view chat, replacing the screen content while open. */
  fullView?: ReactNode;
  children: ReactNode;
};

/**
 * The Grant Management frame inside Connect: the sidebar with the five
 * screens and the top bar. Connect owns the outer rail, so none is drawn here.
 *
 * The sidebar follows the frame's own width, not the window's: the whole
 * sidebar from a tablet up, a labelled icon rail on a tablet, and on a phone
 * a drawer opened from the menu button (lib/sidebar.ts). A press of the
 * collapse button wins while the frame stays that wide.
 */
export function AppShell({
  nav,
  routeKey,
  onNavigate,
  counts,
  companyName,
  actions,
  chat,
  fullView,
  children,
}: AppShellProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const drawerId = useId();
  const menuId = useId();
  // Unmeasured, the frame keeps the whole sidebar; it is measured before the first paint.
  const [band, setBand] = useState<SidebarBand>("full");
  const [choice, setChoice] = useState<SidebarChoice>();
  // The screen the drawer was opened on: it stays open only there.
  const [drawerOn, setDrawerOn] = useState<string | null>(null);

  const mode = sidebarMode(band, choice);
  const drawerOpen = mode === "drawer" && drawerOn === routeKey;
  const CurrentIcon = NAV_ICONS[nav];

  function go(dest: NavId) {
    setDrawerOn(null);
    onNavigate(dest);
  }

  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    // Only a change of band re-renders, not every pixel of a resize.
    const measure = (width: number) => {
      const next = frameBand(width);
      setBand(next);
      // A frame wider than a phone has no drawer, and it doesn't reopen when the frame narrows again.
      if (next !== "drawer") setDrawerOn(null);
    };
    measure(frame.getBoundingClientRect().width);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) measure(entry.contentRect.width);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // A new screen starts at its top, with its heading in focus for a screen reader.
    scrollRef.current?.scrollTo(0, 0);
    if (document.querySelector("dialog[open]")) return;
    scrollRef.current
      ?.querySelector<HTMLElement>("h1")
      ?.focus({ preventScroll: true });
  }, [routeKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        if (band === "drawer") setDrawerOn(routeKey);
        else setChoice((current) => toggleSidebar(band, current));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [band, routeKey]);

  function renderNavItem(id: NavId) {
    const Icon = NAV_ICONS[id];
    const label = NAV_LABELS[id];
    const given = counts?.[id];
    const count = given !== undefined && given > 0 ? given : undefined;
    return (
      <button
        key={id}
        type="button"
        className="gm-nav"
        aria-label={label}
        aria-description={
          count !== undefined
            ? `${count} ${strings.shell.itemsSuffix}`
            : undefined
        }
        title={label}
        aria-current={id === nav ? "page" : undefined}
        onClick={() => go(id)}
      >
        <Icon aria-hidden />
        <span>{label}</span>
        {count !== undefined && <small aria-hidden data-count={count} />}
      </button>
    );
  }

  const navContent = (
    <>
      <nav aria-label={strings.shell.pagesLabel}>
        {MAIN_NAV.map(renderNavItem)}
      </nav>
      <div className="gs-foot">{renderNavItem("Settings")}</div>
    </>
  );

  const toggleLabel =
    mode === "rail"
      ? strings.shell.expandSidebar
      : strings.shell.collapseSidebar;

  return (
    <div
      ref={frameRef}
      data-sidebar={mode}
      className={
        "gm-live-shell" +
        (mode === "rail" ? " gs-collapsed" : "") +
        (chat ? " gm-live-shell--chat" : "")
      }
    >
      {mode !== "drawer" && (
        <aside className="gs-side" aria-label={strings.shell.sidebarLabel}>
          <div className="gs-brand">
            <BrandMark />
            <strong>{strings.shell.brandShort}</strong>
            <button
              type="button"
              title={toggleLabel}
              aria-label={toggleLabel}
              aria-expanded={mode === "full"}
              onClick={() =>
                setChoice((current) => toggleSidebar(band, current))
              }
            >
              <PanelLeft aria-hidden />
            </button>
          </div>
          {navContent}
        </aside>
      )}

      {drawerOpen && (
        <SidebarDrawer
          id={drawerId}
          menuId={menuId}
          close={() => setDrawerOn(null)}
        >
          {navContent}
        </SidebarDrawer>
      )}

      <div className="gs-body">
        <header className="gs-bar">
          <div className="gs-crumb gm-row">
            {mode === "drawer" ? (
              <button
                id={menuId}
                type="button"
                aria-label={strings.shell.openMenu}
                title={strings.shell.openMenu}
                aria-haspopup="dialog"
                aria-expanded={drawerOpen}
                aria-controls={drawerOpen ? drawerId : undefined}
                onClick={() => setDrawerOn(routeKey)}
              >
                <Menu aria-hidden />
              </button>
            ) : (
              <CurrentIcon aria-hidden />
            )}
            <span>{NAV_LABELS[nav]}</span>
          </div>
          <div className="gs-bar-company gm-note">
            {companyName ?? strings.shell.noCompanyYet}
          </div>
          <div className="gs-actions">{actions}</div>
        </header>

        <div
          className={"gs-scroll" + (fullView ? " gs-scroll--fill" : "")}
          ref={scrollRef}
        >
          {fullView ?? <section className="ds-content">{children}</section>}
        </div>
      </div>
      {chat}
    </div>
  );
}

/** Whether a press at this point fell outside the box, on the backdrop. */
function outside(
  box: HTMLElement,
  event: { clientX: number; clientY: number },
): boolean {
  const rect = box.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

/**
 * The phone's sidebar: a native modal dialog from the left edge, so the page
 * behind can't be reached while it is open. Focus moves to the screen that is
 * lit; Escape, the close button or a press outside closes it, and focus goes
 * back to the menu button (picking a screen moves it to that screen's heading).
 */
function SidebarDrawer({
  id,
  menuId,
  close,
  children,
}: {
  id: string;
  /** The menu button that opened it, which takes focus back. */
  menuId: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
    return () => {
      if (dialog.open) dialog.close();
      // Gone when a wider frame closed it: the screen's heading takes focus instead.
      const back =
        document.getElementById(menuId) ??
        document.querySelector<HTMLElement>(".gs-scroll h1");
      back?.focus({ preventScroll: true });
    };
  }, [menuId]);

  return (
    <dialog
      ref={ref}
      id={id}
      className="gs-side-drawer"
      aria-label={strings.shell.menuLabel}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      // A browser may close it without asking first (Escape pressed twice): keep up.
      // The event comes a moment later, so a dialog shown again since then stays.
      onClose={(event) => {
        if (!event.currentTarget.open) close();
      }}
      onMouseDown={(event) => {
        pressedOutside.current =
          event.target === event.currentTarget &&
          outside(event.currentTarget, event);
      }}
      onClick={(event) => {
        if (
          pressedOutside.current &&
          event.target === event.currentTarget &&
          outside(event.currentTarget, event)
        )
          close();
        pressedOutside.current = false;
      }}
    >
      <div className="gs-side">
        <div className="gs-brand">
          <BrandMark />
          <strong>{strings.shell.brandShort}</strong>
          <button
            type="button"
            title={strings.shell.closeMenu}
            aria-label={strings.shell.closeMenu}
            onClick={close}
          >
            <X aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
