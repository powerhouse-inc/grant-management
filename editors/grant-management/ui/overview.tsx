import {
  CalendarDays,
  ChevronRight,
  ClockAlert,
  FolderKanban,
  Mail,
  MessageCircleQuestion,
} from "lucide-react";
import type { ReactNode } from "react";
import { strings } from "./strings.js";

type Shortcut = { count: number; open: () => void };
type Upcoming = {
  id: string;
  title: string;
  when: string;
  kind: string;
  open: () => void;
};
const t = strings.now;

export function OverviewTotals({
  applications,
  overdue,
  requests,
  questions,
}: {
  applications: Shortcut;
  overdue: Shortcut;
  requests: Shortcut;
  questions: Shortcut;
}) {
  const tiles: (Shortcut & {
    label: string;
    icon: typeof Mail;
    urgent?: boolean;
  })[] = [
    { label: t.activeApplications, icon: FolderKanban, ...applications },
    { label: t.overdueHeading, icon: ClockAlert, ...overdue, urgent: true },
    { label: t.funderRequests, icon: Mail, ...requests },
    { label: t.questions, icon: MessageCircleQuestion, ...questions },
  ];
  return (
    <div className="gm-totals">
      {tiles.map(({ label, icon: Icon, count, open, urgent }) => {
        const body = (
          <>
            <span className="gm-row">
              <Icon size={16} aria-hidden />
              {label}
            </span>
            <strong data-urgent={urgent && count > 0}>{count}</strong>
            {count > 0 && (
              <ChevronRight className="gm-total-arrow" size={16} aria-hidden />
            )}
          </>
        );
        return count > 0 ? (
          <button type="button" className="gm-total" key={label} onClick={open}>
            {body}
          </button>
        ) : (
          <div className="gm-total" key={label}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

export function QueueGroup({
  title,
  count,
  children,
  action,
}: {
  title: string;
  count: number;
  children: ReactNode;
  action?: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <section className="gm-queue">
      <header>
        <h2>
          {title} <span>{count}</span>
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Keep the action list first in reading order, independent of the height of the agenda. */
export function OverviewFocus({
  dates,
  children,
  aside,
}: {
  dates: Upcoming[];
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="gm-focus-grid">
      <div className="gm-work-column">{children}</div>
      {(dates.length > 0 || aside) && (
        <aside className="gm-info-column">
          {dates.length > 0 && (
            <section className="gm-agenda">
              <h2 className="gm-row">
                <CalendarDays size={17} aria-hidden />
                {t.comingUp}
              </h2>
              {dates.slice(0, 3).map((date) => (
                <button type="button" key={date.id} onClick={date.open}>
                  <strong>{date.title}</strong>
                  <span className="gm-note">
                    {date.kind} · {date.when}
                  </span>
                  <ChevronRight size={16} aria-hidden />
                </button>
              ))}
            </section>
          )}
          {aside}
        </aside>
      )}
    </div>
  );
}
