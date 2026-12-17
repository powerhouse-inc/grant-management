/**
 * Version 1 of the Grant Call model. To add version 2, copy this
 * directory to `v2`, set `version: 2` in its `definition.ts`, and list the
 * new version in `../index.ts` and in `../upgrades/index.ts`.
 */
import { grantCallModel } from "./definition.js";
import { grantCallDates } from "./modules/dates.js";
import { grantCallDetails } from "./modules/details.js";
import { grantCallFiles } from "./modules/files.js";
import { grantCallHistory } from "./modules/history.js";
import { grantCallRanking } from "./modules/ranking.js";
import { grantCallReading } from "./modules/reading.js";

export const grantCallV1 = grantCallModel.version({
  modules: [
    grantCallDetails,
    grantCallDates,
    grantCallFiles,
    grantCallReading,
    grantCallRanking,
    grantCallHistory,
  ],
});
