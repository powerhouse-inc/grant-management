/**
 * What every job's action shares. A step is cut off after 30 seconds unless
 * the action says otherwise, and that is too short for a model or a source.
 * So each action allows ten minutes and three attempts.
 */
export const JOB_DEFAULTS = {
  requireReactor: "write",
  defaultTimeoutSeconds: 600,
  defaultRetry: { maxAttempts: 3 },
} as const;

/** The output fields every job shares. */
export const REFRESH_FIELDS = [
  { key: "refresh.refreshed", label: "Applications to refresh" },
  { key: "refresh.failed", label: "Applications that couldn't be refreshed" },
];
