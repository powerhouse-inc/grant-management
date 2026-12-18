import {
  BookOpen,
  Download,
  Euro,
  LockKeyhole,
  Radio,
  TriangleAlert,
  Users,
} from "lucide-react";
import { useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { strings } from "../../ui/strings.js";
import { Button } from "../../ui/components.js";
import { SourcesPanel } from "./SourcesPanel.js";

const text = strings.settings;
const sections = [
  { id: "people", label: text.peopleSection, icon: Users },
  { id: "sources", label: text.sourcesSection, icon: Radio },
  { id: "ai", label: text.aiSection, icon: Euro },
  { id: "privacy", label: text.privacySection, icon: LockKeyhole },
  { id: "vault", label: text.vaultDriveHeading, icon: BookOpen },
  { id: "powerBd", label: text.powerBdHeading, icon: Download },
] as const;

type SectionId = (typeof sections)[number]["id"];

type SettingsSectionsProps = {
  driveId: string;
  /** The part shown first. People when absent. */
  initial?: SectionId;
  limitReached: boolean;
  awaitingErasure: boolean;
  panels: Record<Exclude<SectionId, "sources">, ReactNode>;
};

export function SettingsSections({
  driveId,
  initial = "people",
  limitReached,
  awaitingErasure,
  panels,
}: SettingsSectionsProps) {
  const [active, setActive] = useState<SectionId>(initial);
  const prefix = useId();
  const nav = useRef<HTMLElement>(null);

  function choose(id: SectionId) {
    setActive(id);
    nav.current?.closest(".gs-scroll")?.scrollTo(0, 0);
    // When a warning shortcut disappears, return focus to the selected control.
    if (!nav.current?.contains(document.activeElement)) {
      nav.current
        ?.querySelector<HTMLButtonElement>(`[value="${id}"]`)
        ?.focus({ preventScroll: true });
      nav.current?.querySelector("select")?.focus({ preventScroll: true });
    }
  }

  return (
    <div className="gm-settings-layout">
      <nav ref={nav} className="gm-settings-nav" aria-label={text.sectionLabel}>
        {sections.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            value={id}
            aria-current={active === id ? "true" : undefined}
            aria-controls={prefix + id}
            onClick={() => choose(id)}
          >
            <Icon aria-hidden />
            {label}
          </button>
        ))}
        <select
          aria-label={text.sectionLabel}
          value={active}
          onChange={(event) => {
            const section = sections.find(
              ({ id }) => id === event.target.value,
            );
            if (section) choose(section.id);
          }}
        >
          {sections.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </nav>

      <div className="gm-settings-content">
        {limitReached && active !== "ai" && (
          <Button className="gm-settings-alert" onClick={() => choose("ai")}>
            <TriangleAlert aria-hidden />
            {strings.now.aiLimitTitle}
          </Button>
        )}
        {awaitingErasure && active !== "privacy" && (
          <Button
            className="gm-settings-alert"
            onClick={() => choose("privacy")}
          >
            <TriangleAlert aria-hidden />
            {text.erasureHeading}
          </Button>
        )}
        {/* Keep the source query and pending edits alive even when only a warning is shown. */}
        <div
          id={prefix + "sources"}
          role={active === "sources" ? "region" : undefined}
          aria-label={active === "sources" ? text.sourcesSection : undefined}
          className={active === "sources" ? undefined : "gm-settings-shortcut"}
        >
          {driveId && (
            <SourcesPanel
              driveId={driveId}
              active={active === "sources"}
              onOpen={() => choose("sources")}
            />
          )}
        </div>
        {/* Switching sections must preserve lead selections, filters and drafts. */}
        {sections.map(({ id, label }) =>
          id === "sources" ? null : (
            <div
              key={id}
              id={prefix + id}
              role="region"
              aria-label={label}
              hidden={active !== id}
            >
              {panels[id]}
            </div>
          ),
        )}
      </div>
    </div>
  );
}
