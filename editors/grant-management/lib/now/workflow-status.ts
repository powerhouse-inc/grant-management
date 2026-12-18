import type {
  GrantsJobs,
  GrantsJobsNeed,
  GrantsJobsProblem,
  GrantsNow,
  GrantsNowItem,
} from "../grants-types.js";

/** Now's items that say the jobs can't run at all. */
const STOPPING = new Set(["JOBS_NOT_SET_UP", "AI_NOT_WORKING"]);
/** Now's items that say the jobs run, but not as they should. */
const LIMITING = new Set(["JOBS_OUT_OF_DATE", "AI_LIMIT_REACHED"]);

/** What the workflows' own problems do to the jobs. */
const JOB_PROBLEM_STATE: Record<
  GrantsJobsProblem["kind"],
  "STOPPED" | "SETUP" | "LIMITED"
> = {
  // No job starts: the schedule stopped firing, or the publisher lost access.
  TRIGGER_FAILED: "STOPPED",
  ACCESS_DENIED: "STOPPED",
  // A workflow can't do its work until someone fixes its setup.
  CONNECTION_MISSING: "SETUP",
  RUNS_FAILING: "SETUP",
  // The jobs run, but twice or as an older plan says.
  DUPLICATE: "LIMITED",
  PLAN_OUTDATED: "LIMITED",
};

export type WorkflowStudio = { slug: string | null; name: string };

/**
 * How the grant workflows stand, for the top bar:
 * - CHECKING: the server hasn't answered yet.
 * - UNKNOWN: it couldn't list its workflows, so nobody can say.
 * - READY: every planned workflow is on and nothing stops or limits them.
 * - SETUP: they are on, but a connection they use still needs something
 *   filled in or was deleted, or a workflow's runs keep failing.
 * - LIMITED: they run, but on an older version or plan, twice, or past the
 *   AI limit. `outdated` when being out of date is all that is wrong.
 * - STOPPED: some aren't set up or switched on, this server runs no
 *   workflows, a schedule stopped firing, the publisher lost access, or the
 *   AI service refuses them.
 */
export type WorkflowStatus =
  | { state: "CHECKING" | "UNKNOWN"; studios: WorkflowStudio[] }
  | {
      state: "READY" | "SETUP" | "LIMITED" | "STOPPED";
      planned: number;
      running: number;
      runtime: GrantsJobs["runtime"];
      problems: GrantsNowItem[];
      jobProblems: GrantsJobsProblem[];
      needs: GrantsJobsNeed[];
      studios: WorkflowStudio[];
      outdated: boolean;
    };

/** The top bar's workflow status, from the Now answer the app already reads. */
export function workflowStatus(now: GrantsNow | undefined): WorkflowStatus {
  if (now === undefined) return { state: "CHECKING", studios: [] };
  const { jobs } = now;
  if (!jobs.known) return { state: "UNKNOWN", studios: jobs.studios };
  const problems = now.items.filter(
    (item) => STOPPING.has(item.kind) || LIMITING.has(item.kind),
  );
  // An older server answers without these; it says nothing of them then.
  const jobProblems = jobs.problems ?? [];
  const runtime = jobs.runtime ?? "UNKNOWN";
  const jobsAre = (state: "STOPPED" | "SETUP" | "LIMITED") =>
    jobProblems.some((problem) => JOB_PROBLEM_STATE[problem.kind] === state);
  const stopped =
    jobs.running < jobs.planned ||
    runtime === "OFF" ||
    problems.some((item) => STOPPING.has(item.kind)) ||
    jobsAre("STOPPED");
  const state = stopped
    ? "STOPPED"
    : jobs.needs.length > 0 || jobsAre("SETUP")
      ? "SETUP"
      : problems.length > 0 || jobsAre("LIMITED")
        ? "LIMITED"
        : "READY";
  const outdated =
    state === "LIMITED" &&
    problems.every((item) => item.kind === "JOBS_OUT_OF_DATE") &&
    jobProblems.every((problem) => problem.kind === "PLAN_OUTDATED");
  return {
    state,
    planned: jobs.planned,
    running: jobs.running,
    runtime,
    // What stops the jobs first, then what limits them.
    problems: [
      ...problems.filter((item) => STOPPING.has(item.kind)),
      ...problems.filter((item) => LIMITING.has(item.kind)),
    ],
    jobProblems,
    needs: jobs.needs,
    studios: jobs.studios,
    outdated,
  };
}
