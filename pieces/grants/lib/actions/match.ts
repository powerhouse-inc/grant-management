import { createAction, Property } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { match } from "../jobs/match.js";
import { portsFor } from "../wire.js";
import { modelJob } from "./settings.js";

export const grantsMatchAction = createAction({
  auth: grantsAuth,
  name: "match",
  displayName: "Check match",
  description:
    "Check the company against the call using its facts and the knowledge vault. Run on SET_CALL or REQUEST_MATCH.",
  ...modelJob(1800),
  props: {
    applicationId: Property.ShortText({
      displayName: "Application",
      description: "The id of the application document.",
      required: true,
    }),
  },
  outputSchema: {
    fields: [
      { key: "skipped", label: "Why nothing was done" },
      { key: "verdict", label: "Match" },
      { key: "failed", label: "The check failed" },
    ],
  },
  run: (context) => match(portsFor(context), context.propsValue.applicationId),
});
