/**
 * What a job's action shares when it asks no model. A step is cut off after
 * 30 seconds unless the action says otherwise, and that is too short for a
 * source. So each allows ten minutes and three attempts.
 */
export const JOB_DEFAULTS = {
  requireReactor: "write",
  defaultTimeoutSeconds: 600,
  defaultRetry: { maxAttempts: 3 },
} as const;

/**
 * What a job's action shares when it asks a model. The model adapter tries a
 * failed ask again itself, and the job stops with MODEL_FAILED when the
 * service stays down. The step is never run again from the start: that
 * would pay again for every ask before the failure, and a reading's claim
 * would make the second attempt stop anyway. The step gets as long as its
 * job can take, such as a long call read in six parts, twice.
 */
export function modelJob(timeoutSeconds: number) {
  return {
    requireReactor: "write",
    defaultTimeoutSeconds: timeoutSeconds,
    defaultRetry: { maxAttempts: 1 },
  } as const;
}

/** The output fields every job shares. */
export const REFRESH_FIELDS = [
  { key: "refresh.refreshed", label: "Applications to refresh" },
  { key: "refresh.failed", label: "Applications that couldn't be refreshed" },
];
