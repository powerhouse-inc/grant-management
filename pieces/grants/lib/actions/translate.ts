import { createAction } from "@powerhousedao/pieces-framework";
import { grantsAuth } from "../auth.js";
import { translate } from "../jobs/translate.js";
import { portsFor } from "../wire.js";
import { modelJob } from "./settings.js";

export const grantsTranslateAction = createAction({
  auth: grantsAuth,
  name: "translate",
  displayName: "Translate",
  description:
    "Has a model translate into English the calls and the company descriptions that aren't in English, so ranking can compare a call in any language. Only for drives whose suggesting is on, and never a call kept from models. Run it before Suggest.",
  ...modelJob(600),
  props: {},
  outputSchema: {
    fields: [
      { key: "off", label: "Drives with suggesting off" },
      { key: "calls", label: "Calls translated" },
      { key: "companies", label: "Companies translated" },
      { key: "left", label: "Calls left for the next run" },
      { key: "stopped", label: "Why translating stopped" },
      { key: "failed", label: "What couldn't be translated" },
    ],
  },
  run: (context) => translate(portsFor(context)),
});
