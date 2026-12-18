import type {
  GrantsJobsNeed,
  GrantsNow,
  GrantsNowItem,
} from "../grants-types.js";

/** Now's items that say the jobs can't run at all. */
const STOPPING = new Set(["JOBS_NOT_SET_UP", "AI_NOT_WORKING"]);
/** Now's items that say the jobs run, but not as they should. */
const LIMITING = new Set(["JOBS_OUT_OF_DATE", "AI_LIMIT_REACHED"]);

export type WorkflowStudio = { slug: string | null; name: string };

/**
 * How the grant workflows stand, for the top bar:
 * - CHECKING: the server hasn't answered yet.
 * - UNKNOWN: it couldn't list its workflows, so nobody can say.
 * - READY: every planned workflow is on and nothing stops or limits them.
 * - SETUP: they are on, but a connection they use still needs something
 *   filled in, such as the model key, so the jobs that use it fail.
 * - LIMITED: they run, but on an older version or past the AI limit.
 * - STOPPED: some aren't set up or switched on, or the AI service refuses them.
 */
export type WorkflowStatus =
  | { state: "CHECKING" | "UNKNOWN"; studios: WorkflowStudio[] }
  | {
      state: "READY" | "SETUP" | "LIMITED" | "STOPPED";
      planned: number;
      running: number;
      problems: GrantsNowItem[];
      needs: GrantsJobsNeed[];
      studios: WorkflowStudio[];
    };

/** The top bar's workflow status, from the Now answer the app already reads. */
export function workflowStatus(now: GrantsNow | undefined): WorkflowStatus {
  if (now === undefined) return { state: "CHECKING", studios: [] };
  const { jobs } = now;
  if (!jobs.known) return { state: "UNKNOWN", studios: jobs.studios };
  const problems = now.items.filter(
    (item) => STOPPING.has(item.kind) || LIMITING.has(item.kind),
  );
  const stopped =
    jobs.running < jobs.planned ||
    problems.some((item) => STOPPING.has(item.kind));
  const state = stopped
    ? "STOPPED"
    : jobs.needs.length > 0
      ? "SETUP"
      : problems.length > 0
        ? "LIMITED"
        : "READY";
  return {
    state,
    planned: jobs.planned,
    running: jobs.running,
    // What stops the jobs first, then what limits them.
    problems: [
      ...problems.filter((item) => STOPPING.has(item.kind)),
      ...problems.filter((item) => LIMITING.has(item.kind)),
    ],
    needs: jobs.needs,
    studios: jobs.studios,
  };
}
