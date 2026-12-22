/**
 * The grants piece: the jobs of Grant Management, as blocks a workflow runs.
 * `README.md` says how the folder is laid out and how to add a job.
 */
import { createPiece } from "@powerhousedao/pieces-framework";
import { grantsCleanUpAction } from "./lib/actions/clean-up.js";
import { grantsDraftAction } from "./lib/actions/draft.js";
import { grantsCompanyProfileAction } from "./lib/actions/company-profile.js";
import { grantsFindFactsAction } from "./lib/actions/find-facts.js";
import { grantsMatchAction, grantsWaitingAction } from "./lib/actions/match.js";
import { grantsReadCallAction } from "./lib/actions/read-call.js";
import { grantsReadEvidenceAction } from "./lib/actions/read-evidence.js";
import { grantsRefreshApplicationAction } from "./lib/actions/refresh-application.js";
import { grantsRemindAction } from "./lib/actions/remind.js";
import { grantsResultsAction } from "./lib/actions/results.js";
import { grantsReviewAction } from "./lib/actions/review.js";
import { grantsSuggestAction } from "./lib/actions/suggest.js";
import { grantsTranslateAction } from "./lib/actions/translate.js";
import { grantsWatchOpenCallsAction } from "./lib/actions/watch-open-calls.js";
import { grantsWatchSourceAction } from "./lib/actions/watch-source.js";
import { grantsWatchSourcesAction } from "./lib/actions/watch-sources.js";
import { grantsWriteBackAction } from "./lib/actions/write-back.js";
import { grantsAuth } from "./lib/auth.js";
import { GRANTS_LOGO } from "./lib/logo.js";

export const grants = createPiece({
  displayName: "Grants",
  description:
    "Run the Grant Management jobs: watch sources, read, translate and suggest calls, check matches, keep applications current, draft and review them, find results, give what was learned back to the vault, remind people and delete personal files that are due.",
  auth: grantsAuth,
  minimumSupportedRelease: "0.30.0",
  logoUrl: GRANTS_LOGO,
  authors: [],
  actions: [
    grantsFindFactsAction,
    grantsCompanyProfileAction,
    grantsReadEvidenceAction,
    grantsWatchSourcesAction,
    grantsWatchSourceAction,
    grantsWatchOpenCallsAction,
    grantsReadCallAction,
    grantsTranslateAction,
    grantsSuggestAction,
    grantsRefreshApplicationAction,
    grantsMatchAction,
    grantsWaitingAction,
    grantsDraftAction,
    grantsReviewAction,
    grantsResultsAction,
    grantsWriteBackAction,
    grantsRemindAction,
    grantsCleanUpAction,
  ],
  triggers: [],
});

export default grants;
