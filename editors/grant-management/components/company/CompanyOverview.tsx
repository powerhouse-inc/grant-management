import {
  ChevronRight,
  CircleCheck,
  Clock3,
  FileClock,
  FileQuestion,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { fill } from "../../lib/call/text.js";
import type { CompanyCounts } from "../../lib/company-view.js";
import { strings } from "../../ui/strings.js";

const text = strings.company;

export type CompanyJump = "toConfirm" | "missing" | "files";

type Tile = {
  label: string;
  value: string;
  icon: LucideIcon;
  /** The colour of the number: what still needs a person stands out. */
  tone?: "green" | "amber";
  hint?: string;
  jump?: CompanyJump;
  count: number;
};

/**
 * Four counts at the top of the Company screen: how many facts a person has
 * confirmed, how many wait for one, how many usual facts are not recorded,
 * and how many files need a look. A count with work behind it jumps there.
 */
export function CompanyOverview({
  counts,
  onJump,
}: {
  counts: CompanyCounts;
  onJump: (to: CompanyJump) => void;
}) {
  const tiles: Tile[] = [
    {
      label: text.overviewConfirmed,
      value: fill(text.overviewConfirmedValue, {
        n: counts.confirmed,
        total: counts.facts,
      }),
      icon: CircleCheck,
      tone:
        counts.facts > 0 && counts.confirmed === counts.facts
          ? "green"
          : undefined,
      count: 0,
    },
    {
      label: text.overviewToConfirm,
      value: String(counts.toConfirm),
      icon: Clock3,
      tone: counts.toConfirm > 0 ? "amber" : undefined,
      jump: "toConfirm",
      count: counts.toConfirm,
    },
    {
      label: text.overviewMissing,
      value: String(counts.missing),
      icon: FileQuestion,
      jump: "missing",
      count: counts.missing,
    },
    {
      label: text.overviewFiles,
      value: String(counts.filesToCheck),
      icon: FileClock,
      tone: counts.filesToCheck > 0 ? "amber" : undefined,
      hint: text.overviewFilesHint,
      jump: "files",
      count: counts.filesToCheck,
    },
  ];

  return (
    <section className="gm-overview" aria-label={text.overviewLabel}>
      <div className="gm-totals gm-co-totals">
        {tiles.map(({ label, value, icon: Icon, tone, hint, jump, count }) => {
          const body = (
            <>
              <span className="gm-row">
                <Icon size={16} aria-hidden />
                {label}
              </span>
              <strong data-tone={tone}>{value}</strong>
              {jump && count > 0 ? (
                <ChevronRight
                  className="gm-total-arrow"
                  size={16}
                  aria-hidden
                />
              ) : null}
            </>
          );
          return jump && count > 0 ? (
            <button
              type="button"
              className="gm-total"
              key={label}
              title={hint}
              onClick={() => onJump(jump)}
            >
              {body}
            </button>
          ) : (
            <div className="gm-total" key={label} title={hint}>
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export type CompanySection = {
  id: string;
  label: string;
  count: number;
};

/**
 * The sections of the company record with their counts. It stays at the top
 * while the page scrolls; a link moves to its section and its heading.
 */
export function SectionLinks({
  sections,
  onGo,
}: {
  sections: readonly CompanySection[];
  onGo: (id: string) => void;
}) {
  return (
    <nav className="gm-co-nav" aria-label={text.sectionsLabel}>
      <ul>
        {sections.map((section) => (
          <li key={section.id}>
            <button type="button" onClick={() => onGo(section.id)}>
              {section.label}
              <span className="gm-co-count">{section.count}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
