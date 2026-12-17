import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Building2,
  Compass,
  FolderKanban,
  Menu,
  PanelLeft,
  Settings,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { NavId } from "../lib/routes.js";
import { Dialog } from "../ui/components.js";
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

function isSmallViewport(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(max-width: 760px)").matches;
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
 * screens, the top bar, and a drawer in a native dialog at 760 px and below.
 * Connect owns the outer rail, so none is drawn here.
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
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(isSmallViewport);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const CurrentIcon = NAV_ICONS[nav];
  const isRail = !mobile && collapsed;

  function go(dest: NavId) {
    setDrawerOpen(false);
    onNavigate(dest);
  }

  useEffect(() => {
    // A new screen starts at its top, with its heading in focus for a screen reader.
    scrollRef.current?.scrollTo(0, 0);
    if (document.querySelector("dialog[open]")) return;
    scrollRef.current
      ?.querySelector<HTMLElement>("h1")
      ?.focus({ preventScroll: true });
  }, [routeKey]);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const media = window.matchMedia("(max-width: 760px)");
    const onChange = () => {
      setMobile(media.matches);
      setDrawerOpen(false);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        if (mobile) setDrawerOpen((open) => !open);
        else setCollapsed((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobile]);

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

  const collapseLabel = isRail
    ? strings.shell.expandSidebar
    : strings.shell.collapseSidebar;

  return (
    <div
      className={
        "gm-live-shell" +
        (isRail ? " gs-collapsed" : "") +
        (chat ? " gm-live-shell--chat" : "")
      }
    >
      {!mobile && (
        <aside className="gs-side" aria-label={strings.shell.sidebarLabel}>
          <div className="gs-brand">
            <BrandMark />
            <strong>{strings.shell.brandShort}</strong>
            <button
              type="button"
              title={collapseLabel}
              aria-label={collapseLabel}
              aria-expanded={!isRail}
              onClick={() => setCollapsed((v) => !v)}
            >
              <PanelLeft aria-hidden />
            </button>
          </div>
          {navContent}
        </aside>
      )}

      {mobile && drawerOpen && (
        <Dialog title={strings.appName} close={() => setDrawerOpen(false)}>
          <div className="gs-drawer">
            <div className="gs-side">{navContent}</div>
          </div>
        </Dialog>
      )}

      <div className="gs-body">
        <header className="gs-bar">
          <div className="gs-crumb gm-row">
            {mobile ? (
              <button
                type="button"
                aria-label={strings.shell.openMenu}
                onClick={() => setDrawerOpen(true)}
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
