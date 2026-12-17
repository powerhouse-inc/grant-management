import { createAction, Property } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { draft } from "../jobs/draft.js";
import { portsFor } from "../wire.js";
import { JOB_DEFAULTS } from "./settings.js";

export const grantsDraftAction = createAction({
  auth: grantsAuth,
  name: "draft",
  displayName: "Draft",
  description:
    "Fills the open rows of an application from its confirmed brief, the company's facts, and the evidence and vault notes a model may read, or asks one question for a row. Every statement keeps its source. It writes nothing unless a decider allowed AI, and nothing when the funder bans it. Run it when REQUEST_DRAFT is sent to an application.",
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
      { key: "stopped", label: "Why no model wrote, or why it stopped early" },
      { key: "drafted", label: "Rows drafted" },
      { key: "asked", label: "Rows that got a question" },
      { key: "left", label: "Rows left as they were" },
      { key: "dropped", label: "Statements dropped" },
    ],
  },
  run: (context) => draft(portsFor(context), context.propsValue.applicationId),
});
