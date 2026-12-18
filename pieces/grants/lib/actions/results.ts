import { createAction } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { results } from "../jobs/results.js";
import { portsFor } from "../wire.js";
import { JOB_DEFAULTS } from "./settings.js";

export const grantsResultsAction = createAction({
  auth: grantsAuth,
  name: "results",
  displayName: "Results",
  description:
    "Reads the lists of winners, proposes a result on each submitted application it finds there, and keeps the fifty closest past awards on each open call. No model is asked. Run it once a day.",
  ...JOB_DEFAULTS,
  props: {},
  outputSchema: {
    fields: [
      { key: "skipped", label: "Why nothing was done" },
      { key: "sources", label: "Lists of winners checked" },
      { key: "proposed", label: "Applications with a proposed result" },
      { key: "callsUpdated", label: "Calls whose past awards changed" },
      { key: "callsLeft", label: "Calls left for the next run" },
      { key: "failed", label: "Drives, sources or calls that failed" },
    ],
  },
  run: (context) => results(portsFor(context)),
});
