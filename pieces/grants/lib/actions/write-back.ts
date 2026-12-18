import { createAction, Property } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { writeBack } from "../jobs/write-back.js";
import { portsFor } from "../wire.js";

export const grantsWriteBackAction = createAction({
  auth: grantsAuth,
  name: "write-back",
  displayName: "Give back to the vault",
  description:
    "Sends the write-back a person approved on a decided application to the knowledge vault's own intake, as a source, after checking again that nothing private is in it. Records the source's id, or why it couldn't be sent. Asks no model. Run it when APPROVE_WRITE_BACK is sent to an application.",
  requireReactor: "write",
  defaultTimeoutSeconds: 300,
  // Never run again from the start: a send the vault took but we couldn't
  // record would reach the vault twice. A person approves again instead.
  defaultRetry: { maxAttempts: 1 },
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
      { key: "sent", label: "The vault source it became" },
      { key: "confirmed", label: "Whether the vault read it back" },
      { key: "failed", label: "Why it wasn't sent" },
    ],
  },
  run: (context) =>
    writeBack(portsFor(context), context.propsValue.applicationId),
});
