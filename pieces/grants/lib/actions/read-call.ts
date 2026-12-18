import { createAction, Property } from "@powerhousedao/pieces-framework";
import { CLAIM_LASTS_SECONDS } from "../../../../document-models/grant-call/v1/modules/reading.js";
import { grantsAuth } from "../auth.js";
import { readCall } from "../jobs/read-call.js";
import { portsFor } from "../wire.js";
import { modelJob, REFRESH_FIELDS } from "./settings.js";

export const grantsReadCallAction = createAction({
  auth: grantsAuth,
  name: "read-call",
  displayName: "Read call",
  description:
    "Reads a call's files into its rule on AI, its details and dates, and its numbered items. It does nothing unless a reading is asked for and every file has arrived or failed. Run it when REQUEST_READING or SET_FILE_COPY is sent to a call.",
  // A step outlived by its claim would leave the call "being read" after
  // the runtime cut it off; one this long ends as the claim may be taken.
  ...modelJob(CLAIM_LASTS_SECONDS),
  props: {
    callId: Property.ShortText({
      displayName: "Call",
      description: "The id of the call document.",
      required: true,
    }),
  },
  outputSchema: {
    fields: [
      { key: "skipped", label: "Why nothing was done" },
      { key: "stopped", label: "Why the reading ended without items" },
      { key: "reading", label: "The call's reading afterwards" },
      { key: "aiRule", label: "The rule on AI" },
      { key: "items", label: "Items read" },
      { key: "dropped", label: "Values dropped" },
      { key: "dates", label: "Dates found" },
      { key: "keptHeld", label: "Items kept that this reading didn't give" },
      { key: "leftOut", label: "Files not read whole" },
      { key: "refused", label: "Writes the call refused" },
      { key: "missed", label: "Quotes thrown away, and why" },
      ...REFRESH_FIELDS,
    ],
  },
  run: (context) =>
    readCall(portsFor(context), context.propsValue.callId, context.run.id),
});
