import { createAction, Property } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { refreshApplication } from "../jobs/refresh-application.js";
import { portsFor } from "../wire.js";
import { JOB_DEFAULTS } from "./settings.js";

export const grantsRefreshApplicationAction = createAction({
  auth: grantsAuth,
  name: "refresh-application",
  displayName: "Refresh application",
  description:
    "Brings one application up to date with its call and its company: the funder's ban on AI, the rows, the deadline, the judgements code can make and the coded checks. Where AI may judge, a model judges the conditions nobody has judged. Run it when SET_CALL or REQUEST_REFRESH is sent to an application.",
  ...JOB_DEFAULTS,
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
      { key: "banned", label: "The funder bans AI" },
      { key: "synced", label: "Rows or deadline matched to the call" },
      { key: "judgedByCode", label: "Conditions judged by code" },
      { key: "judgedByModel", label: "Conditions judged by a model" },
      { key: "stopped", label: "Why no model judged" },
      { key: "findings", label: "Faults the coded checks found" },
    ],
  },
  run: (context) =>
    refreshApplication(portsFor(context), context.propsValue.applicationId),
});
