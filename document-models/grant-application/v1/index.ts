/**
 * Version 1 of the Grant Application model. To add version 2, copy this
 * directory to `v2`, set `version: 2` in its `definition.ts`, and list the
 * new version in `../index.ts` and in `../upgrades/index.ts`.
 */
import { grantApplicationModel } from "./definition.js";
import { grantApplicationAfter } from "./modules/after.js";
import { grantApplicationBrief } from "./modules/brief.js";
import { grantApplicationBudget } from "./modules/budget.js";
import { grantApplicationChecking } from "./modules/checking.js";
import { grantApplicationGiveBack } from "./modules/give-back.js";
import { grantApplicationJudging } from "./modules/judging.js";
import { grantApplicationMatching } from "./modules/matching.js";
import { grantApplicationRows } from "./modules/rows.js";
import { grantApplicationSending } from "./modules/sending.js";
import { grantApplicationSetup } from "./modules/setup.js";

export const grantApplicationV1 = grantApplicationModel.version({
  modules: [
    grantApplicationSetup,
    grantApplicationJudging,
    grantApplicationMatching,
    grantApplicationBrief,
    grantApplicationRows,
    grantApplicationBudget,
    grantApplicationChecking,
    grantApplicationSending,
    grantApplicationAfter,
    grantApplicationGiveBack,
  ],
});
