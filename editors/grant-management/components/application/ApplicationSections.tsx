import {
  CalendarX2,
  ClipboardCheck,
  FileText,
  LibraryBig,
  ListChecks,
  Mail,
  Package,
  Wallet,
} from "lucide-react";
import { blockers, openCount } from "../../lib/application/findings.js";
import { countRows } from "../../lib/application/rows.js";
import { fill } from "../../lib/application/text.js";
import type { ApplicationState } from "../../lib/application/types.js";
import type { WriteBackStatus } from "../../lib/application/write-back-status.js";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { jumpTo } from "./parts.js";

const t = strings.application;
const labels = t.sections;

/** Use the same visibility gates as the panels, including lessons on closed applications. */
export function ApplicationSections({
  state,
  writeBack,
  showRows,
  showChecks,
  showPackage,
  showAfter,
  showLessonsOnly,
}: {
  state: ApplicationState;
  /** Where the write-back stands, or null where its panel doesn't show. */
  writeBack: Exclude<WriteBackStatus["kind"], "HIDDEN"> | null;
  showRows: boolean;
  showChecks: boolean;
  showPackage: boolean;
  showAfter: boolean;
  showLessonsOnly: boolean;
}) {
  const { confirmed, remaining } = countRows(state.rows);
  const blocking = openCount(blockers(state.findings));
  const current = state.packages.filter((each) => !each.outdated).length;
  const sections = [
    {
      id: "gm-app-missed",
      label: labels.missed,
      icon: CalendarX2,
      visible: state.stage === "MISSED",
    },
    {
      id: "gm-app-brief",
      label: labels.brief,
      icon: FileText,
      visible: true,
      detail:
        state.brief?.confirmedBy != null ? strings.common.confirmed : undefined,
    },
    {
      id: "gm-app-rows",
      label: labels.rows,
      icon: ListChecks,
      visible: showRows,
      detail:
        confirmed + remaining > 0
          ? fill(labels.confirmed, { confirmed, total: confirmed + remaining })
          : undefined,
    },
    {
      id: "gm-app-budget",
      label: t.budgetHeading,
      icon: Wallet,
      visible: showRows,
    },
    {
      id: "gm-app-checks",
      label: labels.checks,
      icon: ClipboardCheck,
      visible: showChecks,
      detail:
        blocking > 0 ? fill(labels.blocking, { count: blocking }) : undefined,
      alert: blocking > 0,
    },
    {
      id: "gm-app-package",
      label: labels.package,
      icon: Package,
      visible: showPackage,
      detail:
        current > 0
          ? fill(labels.current, { count: current })
          : state.packages.length > 0
            ? t.packageOutdated
            : undefined,
    },
    {
      id: "gm-app-after",
      label: showLessonsOnly ? t.lessonsHeading : labels.after,
      icon: Mail,
      visible: showAfter || showLessonsOnly,
    },
    {
      id: "gm-app-write-back",
      label: t.writeBack.heading,
      icon: LibraryBig,
      visible: writeBack !== null,
      detail: writeBack === null ? undefined : labels.writeBack[writeBack],
      alert: writeBack === "FAILED",
    },
  ].filter((section) => section.visible);

  if (sections.length < 2) return null;
  return (
    <nav className="gm-app-index" aria-label={labels.label}>
      {sections.map(({ id, label, icon: Icon, detail, alert }) => (
        <Button key={id} kind="quiet" onClick={() => jumpTo(id)}>
          <Icon aria-hidden />
          {label}
          {detail && (
            <span className="gm-note" data-alert={alert}>
              {detail}
            </span>
          )}
        </Button>
      ))}
    </nav>
  );
}
