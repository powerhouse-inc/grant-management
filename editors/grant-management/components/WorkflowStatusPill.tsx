import { setSelectedDrive } from "@powerhousedao/reactor-browser";
import { ExternalLink, Workflow } from "lucide-react";
import { useId, useRef } from "react";
import { fill } from "../lib/application/text.js";
import type {
  GrantsJobsNeed,
  GrantsJobsProblem,
  GrantsNow,
  GrantsNowItem,
} from "../lib/grants-types.js";
import { aiAdminText, serviceText, workflowNames } from "../lib/now/wording.js";
import { workflowStatus } from "../lib/now/workflow-status.js";
import type { WorkflowStatus } from "../lib/now/workflow-status.js";
import { strings } from "../ui/strings.js";

const t = strings.workflows;

/** The pill's colour per state. Its words say the state, so it has one icon. */
const TONE = {
  CHECKING: "slate",
  UNKNOWN: "slate",
  READY: "green",
  SETUP: "amber",
  LIMITED: "amber",
  STOPPED: "red",
} as const;

/**
 * The top bar's word on the grant workflows: ready, or what needs an admin.
 * Opens a short panel with the reason and the way to Workflow Studio. It
 * reads the Now answer the app already polls, so it asks the server nothing
 * more; that answer carries the runtime's state too (ADR 0036).
 */
export function WorkflowStatusPill({ now }: { now: GrantsNow | undefined }) {
  const status = workflowStatus(now);
  const tone = TONE[status.state];
  const label =
    "outdated" in status && status.outdated
      ? t.pill.OUTDATED
      : t.pill[status.state];
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // The panel opens in the top layer, so it is placed under the pill by hand.
  const place = (event: React.ToggleEvent<HTMLDivElement>) => {
    if (event.newState !== "open" || !button.current || !panel.current) return;
    const at = button.current.getBoundingClientRect();
    panel.current.style.top = `${Math.round(at.bottom + 6)}px`;
    panel.current.style.right = `${Math.max(8, Math.round(window.innerWidth - at.right))}px`;
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="gm-flow-pill"
        data-tone={tone}
        popoverTarget={panelId}
        title={t.title}
        aria-label={`${t.title}: ${label}`}
      >
        <Workflow size={15} aria-hidden />
        <span className="gm-flow-pill__label">{label}</span>
      </button>
      <div
        ref={panel}
        id={panelId}
        popover="auto"
        className="gm-flow-panel"
        onToggle={place}
      >
        <h2 className="gm-flow-panel__title">{t.title}</h2>
        {status.state === "READY" || status.state === "CHECKING" ? (
          <StatusBody status={status} />
        ) : (
          <p>{summary(status)}</p>
        )}
        {status.state === "READY" && (
          <StudioLinks
            status={status}
            close={() => panel.current?.hidePopover()}
          />
        )}
        {status.state !== "CHECKING" && status.state !== "READY" && (
          <details>
            <summary>{t.forAdmin}</summary>
            {"problems" in status && <StatusBody status={status} />}
            <StudioLinks
              status={status}
              close={() => panel.current?.hidePopover()}
            />
          </details>
        )}
      </div>
    </>
  );
}

function summary(status: WorkflowStatus) {
  if (!("problems" in status)) return t.unknown;
  if (status.runtime === "OFF") return t.runtimeOff;
  const issue = status.problems.at(0);
  if (issue?.kind === "AI_LIMIT_REACHED") return strings.now.words.aiLimit;
  if (issue) return serviceText(issue);
  if (status.state === "LIMITED") return t.limited;
  return fill(strings.now.words.jobsPaused, {
    names: workflowNames(
      status.jobProblems.flatMap((problem) => problem.workflows),
    ),
  });
}

/** The Now title of a problem the pill shows. */
function problemTitle(kind: GrantsNowItem["kind"]): string {
  const kinds = strings.now.kinds;
  switch (kind) {
    case "JOBS_NOT_SET_UP":
      return kinds.JOBS_NOT_SET_UP;
    case "JOBS_OUT_OF_DATE":
      return kinds.JOBS_OUT_OF_DATE;
    case "AI_NOT_WORKING":
      return kinds.AI_NOT_WORKING;
    default:
      return kinds.AI_LIMIT_REACHED;
  }
}

function StatusBody({ status }: { status: WorkflowStatus }) {
  if (!("problems" in status)) {
    return <p>{status.state === "CHECKING" ? t.checking : t.unknown}</p>;
  }
  const counts = {
    planned: String(status.planned),
    running: String(status.running),
  };
  if (status.state === "READY") return <p>{fill(t.ready, counts)}</p>;
  if (status.state === "SETUP" && status.needs.length > 0) {
    return (
      <>
        <p>{t.needsIntro}</p>
        <NeedList needs={status.needs} />
        <JobProblemList problems={status.jobProblems} />
        <p className="gm-note">{t.needsFix}</p>
      </>
    );
  }
  return (
    <>
      <p>{status.runtime === "OFF" ? t.runtimeOff : fill(t.running, counts)}</p>
      {status.problems.length > 0 && (
        <ul className="gm-flow-panel__problems">
          {status.problems.map((item) => (
            <li key={item.key}>
              <strong>{problemTitle(item.kind)}</strong>
              <span>
                {item.kind === "AI_LIMIT_REACHED"
                  ? strings.now.words.aiLimit
                  : item.kind === "AI_NOT_WORKING"
                    ? aiAdminText(item)
                    : serviceText(item)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <JobProblemList problems={status.jobProblems} />
      {status.needs.length > 0 && <NeedList needs={status.needs} />}
      <p className="gm-note">{t.adminSteps}</p>
    </>
  );
}

/** The workflows' own problems, each naming the workflows it is about. */
function JobProblemList({ problems }: { problems: GrantsJobsProblem[] }) {
  if (problems.length === 0) return null;
  return (
    <ul className="gm-flow-panel__problems">
      {problems.map((problem) => {
        const words = t.jobProblems[problem.kind];
        const workflows =
          problem.workflows
            .filter((name) => /^Grants: [a-z ,’-]+$/i.test(name))
            .join(", ") || t.automatic;
        return (
          <li key={`${problem.kind}:${problem.workflows.join("|")}`}>
            <strong>{words.title}</strong>
            <span>
              {fill(words.text, {
                workflows,
              })}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Each connection that still needs something, and what its check said. */
function NeedList({ needs }: { needs: GrantsJobsNeed[] }) {
  return (
    <ul className="gm-flow-panel__problems">
      {needs.map((need) => (
        <li key={need.name}>
          <strong>{fill(t.needName, { name: need.name })}</strong>
          <span>{t.needUnchecked}</span>
        </li>
      ))}
    </ul>
  );
}

function StudioLinks({
  status,
  close,
}: {
  status: WorkflowStatus;
  close: () => void;
}) {
  if (status.state === "CHECKING") return null;
  if (status.studios.length === 0)
    return <p className="gm-note">{t.noStudio}</p>;
  return (
    <div className="gm-actions">
      {status.studios.map((studio) => (
        <button
          key={studio.slug ?? studio.name}
          type="button"
          className="gm-link-button"
          disabled={studio.slug === null}
          onClick={() => {
            if (studio.slug === null) return;
            close();
            setSelectedDrive(studio.slug);
          }}
        >
          <ExternalLink size={14} aria-hidden />
          {fill(t.openStudio, { name: studio.name })}
        </button>
      ))}
    </div>
  );
}
