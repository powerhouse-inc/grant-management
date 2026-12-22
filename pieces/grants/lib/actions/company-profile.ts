import { createAction, Property } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { companyProfile } from "../jobs/company-profile.js";
import { portsFor } from "../wire.js";
import { modelJob } from "./settings.js";

export const grantsCompanyProfileAction = createAction({
  auth: grantsAuth,
  name: "company-profile",
  displayName: "Company profile",
  description:
    "Reads what a company builds, has done and plans in the vault notes a model may read, and proposes it for a person to confirm. Run it when REQUEST_PROFILE is sent to a company.",
  ...modelJob(900),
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
      { key: "proposed", label: "New or corrected lines" },
    ],
  },
  run: (context) =>
    companyProfile(portsFor(context), context.propsValue.companyId, {
      asked: true,
    }),
});
