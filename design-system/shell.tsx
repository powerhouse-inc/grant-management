import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  Building2,
  ChevronRight,
  Compass,
  FolderKanban,
  Globe,
  Maximize2,
  Menu,
  Minimize2,
  PanelLeft,
  PanelsTopLeft,
  Plus,
  Settings,
  SquarePlus,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Button, Dialog, Segment } from "./components.js";
import { AgentMark } from "./chat.js";
import { strings } from "./strings.js";

export type ScreenId = "Now" | "Calls" | "Applications" | "Company" | "Settings";

// Only the offline design browser owns this rail. Connect supplies it live.
const connectApps = [
  ["PH Atelier", ""],
  ["Vault workflows", "assets/workflows.svg"],
  ["Power BD", "assets/power-bd.svg"],
  ["PH Knowledge", "assets/vault.png"],
  ["Billing", "assets/billing.svg"],
  [strings.appName, "app-icon.svg"],
] as const;

function Tile({ index }: { index: number }) {
  const [, src] = connectApps[index];
  return src ? (
    <img alt="" src={src} width="32" height="32" />
  ) : (
    <span className="gs-atelier" aria-hidden>
      <PanelsTopLeft />
    </span>
  );
}

export type Preview = {
  expanded: boolean;
  expand: (state: boolean) => void;
  mode: string;
  theme: (value: string) => void;
};

type RailProps = Pick<Preview, "mode" | "theme"> & {
  actor: string;
  actorRole: string;
  initials: string;
  home: () => void;
};

function ConnectRail({ actor, actorRole, initials, home, theme, mode }: RailProps) {
  const [panel, setPanel] = useState("");
  const close = () => setPanel("");

  function launch(name: string) {
    if (name === strings.appName) {
      close();
      home();
    } else {
      setPanel(name);
    }
  }

  return (
    <nav className="gs-rail" aria-label={strings.shell.connectLabel}>
      {connectApps.map(([name], index) => (
        <button
          key={name}
          type="button"
          title={name}
          aria-label={name}
          aria-current={name === strings.appName ? "page" : undefined}
          onClick={() => launch(name)}
        >
          <Tile index={index} />
        </button>
      ))}
      <button
        type="button"
        title={strings.shell.createDrive}
        aria-label={strings.shell.createDrive}
        onClick={() => setPanel(strings.shell.createDrive)}
      >
        <SquarePlus />
      </button>
      <div />
      <button
        type="button"
        title={strings.shell.connectHome}
        aria-label={strings.shell.connectHome}
        onClick={() => setPanel(strings.shell.connectHome)}
      >
        <Globe />
      </button>
      <button
        type="button"
        title={actor}
        aria-label={`${actor} · ${strings.shell.renownProfile}`}
        onClick={() => setPanel(strings.shell.renownProfile)}
      >
        <span className="gs-avatar" data-initials={initials} />
      </button>
      <button
        type="button"
        title={strings.shell.connectSettings}
        aria-label={strings.shell.connectSettings}
        onClick={() => setPanel(strings.shell.connectSettings)}
      >
        <Settings />
      </button>
      {panel && (
        <Dialog title={panel} close={close}>
          <div className="gm-stack">
            {panel === strings.shell.connectHome ? (
              connectApps.map(([name], index) => (
                <button
                  key={name}
                  type="button"
                  className="gs-launch"
                  onClick={() => launch(name)}
                >
                  <Tile index={index} />
                  {name}
                  <ChevronRight />
                </button>
              ))
            ) : panel === strings.shell.renownProfile ? (
              <>
                <h3>{actor}</h3>
                <p className="gm-note">{actorRole} · Preview identity</p>
              </>
            ) : panel === strings.shell.connectSettings ? (
              <>
                <h3>{strings.shell.appearance}</h3>
                <Segment
                  label="Connect appearance"
                  value={mode}
                  items={["System", "Light", "Dark"]}
                  change={theme}
                />
              </>
            ) : (
              <>
                <p>
                  {panel === strings.shell.createDrive
                    ? strings.shell.newDriveNote
                    : panel + strings.shell.otherAppSuffix}{" "}
                  {strings.shell.otherAppNote}
                </p>
                <Button onClick={close}>{strings.shell.backToApp}</Button>
              </>
            )}
          </div>
        </Dialog>
      )}
    </nav>
  );
}

const navIcons: Record<ScreenId, LucideIcon> = {
  Now: Zap,
  Calls: Compass,
  Applications: FolderKanban,
  Company: Building2,
  Settings,
};

const primaryNav: ScreenId[] = ["Now", "Calls", "Applications", "Company"];
const smallMedia = matchMedia("(max-width: 760px)");

type ShellProps = Preview & {
  page: ScreenId;
  navigate: (dest: ScreenId) => void;
  counts: Partial<Record<ScreenId, number>>;
  companyName: string;
  actor: string;
  actorRole: string;
  initials: string;
  onAddCall: () => void;
  /** Whether the chat shows (full view or side panel). */
  chatOpen?: boolean;
  /** Opens or closes the chat the way the person last chose. */
  onChat?: () => void;
  /** The docked side panel, when the chat is open beside the screen. */
  chat?: ReactNode;
  /** The full-view chat, replacing the screen content while open. */
  fullView?: ReactNode;
  children: ReactNode;
};

export function GrantShell({
  page,
  navigate,
  counts,
  companyName,
  actor,
  actorRole,
  initials,
  onAddCall,
  chatOpen = false,
  onChat,
  chat,
  fullView,
  children,
  expanded,
  expand,
  ...preview
}: ShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(smallMedia.matches);
  const [drawer, setDrawer] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const CurrentIcon = navIcons[page];
  const isRail = !mobile && collapsed;

  function go(dest: ScreenId) {
    setDrawer(false);
    navigate(dest);
    scrollRef.current?.scrollTo(0, 0);
  }

  useEffect(() => {
    const measure = () => {
      setMobile(smallMedia.matches);
      setDrawer(false);
    };
    smallMedia.addEventListener("change", measure);
    return () => smallMedia.removeEventListener("change", measure);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector("dialog[open]")) return;
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        if (mobile) setDrawer(true);
        else setCollapsed((v) => !v);
      }
      if (e.key === "Escape" && expanded) {
        expand(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobile, expanded, expand]);

  function navItem(name: ScreenId) {
    const Icon = navIcons[name];
    const count = counts[name];
    return (
      <button
        key={name}
        type="button"
        className="gm-nav"
        aria-label={name}
        aria-description={count !== undefined ? `${count} items` : undefined}
        title={name}
        aria-current={name === page ? "page" : undefined}
        onClick={() => go(name)}
      >
        <Icon />
        <span>{name}</span>
        {count !== undefined && <small aria-hidden data-count={count} />}
      </button>
    );
  }

  const navContent = (
    <>
      <nav aria-label={strings.shell.pagesLabel}>
        {primaryNav.map(navItem)}
      </nav>
      <div className="gs-foot">{navItem("Settings")}</div>
    </>
  );

  const rail = (
    <ConnectRail
      actor={actor}
      actorRole={actorRole}
      initials={initials}
      mode={preview.mode}
      theme={preview.theme}
      home={() => go("Now")}
    />
  );

  const collapseLabel = isRail
    ? strings.shell.expandSidebar
    : strings.shell.collapseSidebar;
  const expandLabel = expanded
    ? strings.shell.exitFullView
    : strings.shell.fullView;

  return (
    <div
      className={
        "ds-app" +
        (isRail ? " gs-collapsed" : "") +
        (chat ? " gm-live-shell--chat" : "")
      }
    >
      {!mobile && rail}
      {!mobile && (
        <aside className="gs-side" aria-label={strings.shell.sidebarLabel}>
          <div className="gs-brand">
            <img src="app-icon.svg" alt="" width="24" height="24" />
            <strong>Grants</strong>
            <button
              type="button"
              title={collapseLabel}
              aria-label={collapseLabel}
              aria-expanded={!isRail}
              onClick={() => setCollapsed((v) => !v)}
            >
              <PanelLeft />
            </button>
          </div>
          {navContent}
        </aside>
      )}
      {mobile && drawer && (
        <Dialog title={strings.appName} close={() => setDrawer(false)}>
          <div className="gs-drawer">
            {rail}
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
                onClick={() => setDrawer(true)}
              >
                <Menu />
              </button>
            ) : (
              <CurrentIcon />
            )}
            <span>{page}</span>
          </div>
          <div className="gs-bar-company gm-note">{companyName}</div>
          <div className="gs-actions">
            <button
              type="button"
              className="gs-create"
              title={strings.shell.addCall}
              aria-label={strings.shell.addCall}
              onClick={onAddCall}
            >
              <Plus />
              <span>{strings.shell.addCall}</span>
            </button>
            {onChat ? (
              <button
                type="button"
                className="gm-chat-entry"
                aria-pressed={chatOpen}
                aria-label={strings.chat.entry}
                title={chatOpen ? strings.chat.closeAgent : strings.chat.entry}
                onClick={onChat}
              >
                <AgentMark />
                <span className="gm-chat-entry__label">{strings.chat.entry}</span>
              </button>
            ) : null}
            <button
              type="button"
              title={expandLabel}
              aria-label={expandLabel}
              onClick={() => expand(!expanded)}
            >
              {expanded ? <Minimize2 /> : <Maximize2 />}
            </button>
          </div>
        </header>
        <div
          className={"gs-scroll" + (fullView ? " gs-scroll--fill" : "")}
          ref={scrollRef}
        >
          {fullView ?? children}
        </div>
      </div>
      {chat}
    </div>
  );
}
