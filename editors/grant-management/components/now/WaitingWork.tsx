/**
 * What people asked the server for that it hasn't answered, on Now: the
 * requests something stops, with the reason said once for all of them, and
 * the ones still running. Now never reads "nothing waiting" while the
 * server can't do what was asked.
 */
import { ChevronRight, Hourglass, OctagonAlert } from "lucide-react";
import type { JobRequestKind } from "../../lib/call/requests.js";
import { fill } from "../../lib/call/text.js";
import { formatDayTime } from "../../lib/dates.js";
import { routeOf } from "../../lib/now/waiting.js";
import type { StoppedGroup, Waiting } from "../../lib/now/waiting.js";
import { blockText } from "../../lib/now/wording.js";
import type { Route } from "../../lib/routes.js";
import { Button, Callout } from "../../ui/components.js";
import { QueueGroup } from "../../ui/overview.js";
import { strings } from "../../ui/strings.js";

const t = strings.now;

const titleOf = (request: Waiting) =>
  request.title ??
  (request.kind === "FACTS"
    ? t.words.untitledCompany
    : request.kind === "FILE_READING"
      ? t.words.untitledFile
      : t.words.untitledCall);

/** A notice's title when it stops one request. */
const STOPPED_TITLE: Record<JobRequestKind, string> = {
  ...strings.call.requestBlocked,
  FACTS: t.factsBlocked,
  FILE_READING: t.fileReadingBlocked,
  WRITE_BACK: t.writeBackBlocked,
};

/** The requests a reason stops, each with a way to open it. */
export function WaitingList({
  requests,
  go,
}: {
  requests: readonly Waiting[];
  go: (route: Route) => void;
}) {
  return (
    <ul className="gm-plain-list">
      {requests.map((request) => {
        const route = routeOf(request);
        const task = t.retryTask[request.kind];
        return (
          <li key={request.key}>
            <div className="gm-row gm-wrap-row">
              <span>
                {task} · “{titleOf(request)}”
              </span>
              {route && (
                <Button
                  kind="quiet"
                  aria-label={`${t.actions.open} · ${task} · ${titleOf(request)}`}
                  onClick={() => go(route)}
                >
                  {t.actions.open}
                  <ChevronRight size={15} aria-hidden />
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** One notice for each reason that stops requests and that Now shows nowhere else. */
export function StoppedRequests({
  groups,
  go,
}: {
  groups: readonly StoppedGroup[];
  go: (route: Route) => void;
}) {
  return groups.map((group) => {
    const [first] = group.requests;
    // A group always holds at least one request.
    const title =
      group.requests.length === 1
        ? STOPPED_TITLE[first.kind]
        : fill(t.waitingStoppedMany, { count: String(group.requests.length) });
    return (
      <Callout
        key={group.key}
        tone="red"
        role="alert"
        icon={<OctagonAlert size={18} aria-hidden />}
        title={title}
      >
        <p>{blockText(group.block)}</p>
        <WaitingList requests={group.requests} go={go} />
      </Callout>
    );
  });
}

/** The requests still within their time, and how long they have waited. */
export function InProgress({
  requests,
  go,
}: {
  requests: readonly Waiting[];
  go: (route: Route) => void;
}) {
  return (
    <QueueGroup title={t.inProgress} count={requests.length}>
      {requests.map((request) => {
        const route = routeOf(request);
        const task = t.retryTask[request.kind];
        const asked = fill(t.words.askedAt, {
          at: formatDayTime(request.askedAt),
        });
        return (
          <article key={request.key} className="gm-queue-row">
            <div className="gm-row-copy">
              <div className="gm-row gm-wrap-row gm-task-meta">
                <span className="gm-task-kind" data-tone="blue">
                  <Hourglass size={14} aria-hidden />
                  {task}
                </span>
              </div>
              <h3>{titleOf(request)}</h3>
              <p className="gm-note">
                {request.state === "SLOW"
                  ? `${asked} ${t.inProgressSlow}`
                  : asked}
              </p>
            </div>
            {route && (
              <div className="gm-actions">
                <Button
                  kind="quiet"
                  aria-label={`${t.actions.open} · ${task} · ${titleOf(request)}`}
                  onClick={() => go(route)}
                >
                  {t.actions.open}
                  <ChevronRight size={15} aria-hidden />
                </Button>
              </div>
            )}
          </article>
        );
      })}
    </QueueGroup>
  );
}
