import { createAction, Property } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { review } from "../jobs/review.js";
import { portsFor } from "../wire.js";
import { JOB_DEFAULTS } from "./settings.js";

export const grantsReviewAction = createAction({
  auth: grantsAuth,
  name: "review",
  displayName: "Review",
  description:
    "Has the reviewer model read the call and the package, without the files a model may not read, and stores its findings with the list of what it wasn't shown. It never stores a yes or no. Run it when REQUEST_REVIEW is sent to an application.",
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
      { key: "stopped", label: "Why nothing was stored" },
      { key: "findings", label: "Findings stored" },
      { key: "notReviewed", label: "Files the reviewer wasn't shown" },
    ],
  },
  run: (context) => review(portsFor(context), context.propsValue.applicationId),
});
