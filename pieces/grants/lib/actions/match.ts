import { createAction, Property } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { match, waitingForReading } from "../jobs/match.js";
import { portsFor } from "../wire.js";
import { modelJob, JOB_DEFAULTS } from "./settings.js";

export const grantsMatchAction = createAction({
  auth: grantsAuth,
  name: "match",
  displayName: "Check match",
  description:
    "Check the company against the call using its facts and the knowledge vault. Run on SET_CALL, RECORD_READING or REQUEST_MATCH.",
  ...modelJob(1800),
  props: {
    afterReading: Property.Checkbox({
      displayName: "Only if still waiting for a first check",
      required: false,
    }),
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
  run: (context) =>
    match(
      portsFor(context),
      context.propsValue.applicationId,
      context.propsValue.afterReading,
    ),
});

export const grantsWaitingAction = createAction({
  auth: grantsAuth,
  name: "waiting-for-reading",
  displayName: "List applications awaiting a match",
  description:
    "Find open applications still waiting for their first check after a call was read.",
  ...JOB_DEFAULTS,
  props: {
    callId: Property.ShortText({ displayName: "Call", required: true }),
  },
  outputSchema: { fields: [{ key: "applications", label: "Applications" }] },
  run: async (context) => ({
    applications: await waitingForReading(
      portsFor(context),
      context.propsValue.callId,
    ),
  }),
});
