import { createAction, Property } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { watchSource } from "../jobs/watch.js";
import { portsFor } from "../wire.js";
import { JOB_DEFAULTS, REFRESH_FIELDS } from "./settings.js";

/**
 * One source is one step, so each has its own ten minutes. The step never
 * fails for a source that fails: it records the failure on the source and
 * returns it, so the loop goes on to the next one.
 */
export const grantsWatchSourceAction = createAction({
  auth: grantsAuth,
  name: "watch-source",
  displayName: "Watch: read one source",
  description:
    "Reads one source, adds and updates its calls, and records the check on the source. A failing or empty source is recorded as failed and doesn't fail the step.",
  ...JOB_DEFAULTS,
  props: {
    sourceId: Property.ShortText({
      displayName: "Source",
      description: "The id of the source document.",
      required: true,
    }),
  },
  outputSchema: {
    fields: [
      { key: "skipped", label: "Why nothing was done" },
      { key: "problem", label: "What failed at the source" },
      { key: "stopped", label: "Why no model was asked" },
      { key: "error", label: "What else went wrong" },
      { key: "found", label: "Calls listed" },
      { key: "added", label: "Calls added" },
      { key: "changed", label: "Calls changed" },
      { key: "failed", label: "Calls that couldn't be written" },
      ...REFRESH_FIELDS,
    ],
  },
  run: (context) => watchSource(portsFor(context), context.propsValue.sourceId),
});
