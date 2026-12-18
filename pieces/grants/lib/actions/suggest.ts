import { createAction } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { suggest } from "../jobs/suggest.js";
import { portsFor } from "../wire.js";
import { modelJob, REFRESH_FIELDS } from "./settings.js";

export const grantsSuggestAction = createAction({
  auth: grantsAuth,
  name: "suggest",
  displayName: "Suggest",
  description:
    "Ranks the calls that are new or changed for each company, asks for the ten best unread calls to be read, and creates applications from calls already read until five wait for a decision. It does none of this for a drive whose suggesting is off. Last, it refreshes every open application by code. Run it once a day.",
  ...modelJob(3600),
  props: {},
  outputSchema: {
    fields: [
      { key: "off", label: "Drives with suggesting off" },
      { key: "ranked", label: "Fits recorded" },
      { key: "refined", label: "Fits a model adjusted" },
      { key: "unranked", label: "Calls left for the next run" },
      { key: "stopped", label: "Why no model ranked" },
      { key: "readingsAsked", label: "Readings asked for" },
      { key: "noReadings", label: "Why no reading was asked for" },
      { key: "suggested", label: "Applications suggested" },
      { key: "failed", label: "Suggestions that couldn't be created" },
      ...REFRESH_FIELDS,
      { key: "failures", label: "Steps that failed, and on what" },
    ],
  },
  run: (context) => suggest(portsFor(context)),
});
