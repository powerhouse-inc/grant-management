import { createAction, Property } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { readEvidence } from "../jobs/read-evidence.js";
import { portsFor } from "../wire.js";
import { JOB_DEFAULTS, REFRESH_FIELDS } from "./settings.js";

export const grantsReadEvidenceAction = createAction({
  auth: grantsAuth,
  name: "read-evidence",
  displayName: "Read evidence",
  description:
    "Proposes an evidence file's details and the facts it proves. It stops at a confidential or personal file. Run it when SET_FILE_TEXT is sent to an evidence document.",
  ...JOB_DEFAULTS,
  props: {
    evidenceId: Property.ShortText({
      displayName: "Evidence",
      description: "The id of the evidence document.",
      required: true,
    }),
  },
  outputSchema: {
    fields: [
      { key: "skipped", label: "Why nothing was done" },
      { key: "stopped", label: "Why no model was asked" },
      { key: "proposed", label: "Details proposed" },
      { key: "facts", label: "Facts set" },
      { key: "dropped", label: "Values dropped" },
      ...REFRESH_FIELDS,
    ],
  },
  run: (context) =>
    readEvidence(portsFor(context), context.propsValue.evidenceId),
});
