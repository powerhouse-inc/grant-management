import { createAction } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { cleanUp } from "../jobs/clean-up.js";
import { portsFor } from "../wire.js";
import { JOB_DEFAULTS } from "./settings.js";

export const grantsCleanUpAction = createAction({
  auth: grantsAuth,
  name: "clean-up",
  displayName: "Clean up",
  description:
    "Deletes the personal files that are due and asks the server to erase them. A file an open application uses is never deleted, and after a win the file is kept until the contract's date is known and has passed. No model is asked. Run it once a day.",
  ...JOB_DEFAULTS,
  props: {},
  outputSchema: {
    fields: [
      { key: "deleted", label: "Personal files deleted" },
      { key: "erasureAsked", label: "Files the server was asked to erase" },
      { key: "eraseByHand", label: "Deleted files an admin must have erased" },
      {
        key: "askContractDate",
        label: "Applications that need the contract's date",
      },
      { key: "kept", label: "Personal files kept" },
      { key: "failed", label: "Files that could not be cleaned up" },
    ],
  },
  run: (context) => cleanUp(portsFor(context)),
});
