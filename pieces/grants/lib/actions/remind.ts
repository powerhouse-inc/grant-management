import { createAction } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { remind } from "../jobs/remind.js";
import { portsFor } from "../wire.js";
import { JOB_DEFAULTS } from "./settings.js";

/**
 * A piece can't call another piece. So this step sends nothing itself: it
 * returns the mails as `outbox`, and the workflow loops over them with the
 * mail piece's "send email" step.
 */
export const grantsRemindAction = createAction({
  auth: grantsAuth,
  name: "remind",
  displayName: "Remind",
  description:
    "Marks applications whose deadline passed as missed, looks for changes that were taken back, and prepares one mail for each company drive where something needs a person. It sends nothing itself: loop over the output's outbox with a send-email step. Run it once a day.",
  ...JOB_DEFAULTS,
  props: {},
  outputSchema: {
    fields: [
      { key: "missed", label: "Applications marked as missed" },
      { key: "drives", label: "What needs a person, by drive" },
      { key: "mails", label: "Mails to send" },
      { key: "outbox", label: "The mails: from, to, subject, body" },
      { key: "failed", label: "Applications or drives that failed" },
      { key: "sentToday", label: "Already mailed today" },
    ],
  },
  run: async (context) => {
    const ports = portsFor(context);
    const result = await remind(ports);
    return { ...result, outbox: ports.outbox };
  },
});
