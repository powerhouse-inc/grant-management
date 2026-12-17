import { createAction } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { listSources } from "../jobs/watch.js";
import { portsFor } from "../wire.js";
import { JOB_DEFAULTS } from "./settings.js";

/** The first step of Watch. A loop then runs `watch-source` once for each id. */
export const grantsWatchSourcesAction = createAction({
  auth: grantsAuth,
  name: "watch-sources",
  displayName: "Watch: list sources",
  description:
    "Lists the sources Watch reads: the active ones that list calls and have a reader. Loop over the result with Watch: read one source.",
  ...JOB_DEFAULTS,
  props: {},
  outputSchema: { fields: [{ key: "sources", label: "Source ids" }] },
  run: async (context) => ({ sources: await listSources(portsFor(context)) }),
});
