import { createAction, Property } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { findFacts } from "../jobs/find-facts.js";
import { portsFor } from "../wire.js";
import { JOB_DEFAULTS, REFRESH_FIELDS } from "./settings.js";

export const grantsFindFactsAction = createAction({
  auth: grantsAuth,
  name: "find-facts",
  displayName: "Find facts",
  description:
    "Looks for a company's missing facts in the evidence and vault notes a model may read. Run it when REQUEST_FACTS is sent to a company.",
  ...JOB_DEFAULTS,
  props: {
    companyId: Property.ShortText({
      displayName: "Company",
      description: "The id of the company document.",
      required: true,
    }),
  },
  outputSchema: {
    fields: [
      { key: "skipped", label: "Why nothing was done" },
      { key: "stopped", label: "Why no model was asked" },
      { key: "set", label: "Facts set" },
      { key: "dropped", label: "Facts dropped" },
      ...REFRESH_FIELDS,
    ],
  },
  run: (context) => findFacts(portsFor(context), context.propsValue.companyId),
});
