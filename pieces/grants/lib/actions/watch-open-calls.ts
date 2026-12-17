import { createAction } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { refetchOpenCalls } from "../jobs/watch.js";
import { portsFor } from "../wire.js";
import { JOB_DEFAULTS } from "./settings.js";

/** The last step of Watch, after every source was read. */
export const grantsWatchOpenCallsAction = createAction({
  auth: grantsAuth,
  name: "watch-open-calls",
  displayName: "Watch: fetch files of open applications' calls",
  description:
    "Asks for the files of every call with an open application to be fetched again, also for a call a person added by hand.",
  ...JOB_DEFAULTS,
  props: {},
  outputSchema: {
    fields: [
      { key: "asked", label: "Calls asked" },
      { key: "failed", label: "Calls that couldn't be asked" },
    ],
  },
  run: (context) => refetchOpenCalls(portsFor(context)),
});
