/**
 * Version 1 of the Grant Company model. To add version 2, copy this
 * directory to `v2`, set `version: 2` in its `definition.ts`, and list the
 * new version in `../index.ts` and in `../upgrades/index.ts`.
 */
import { grantCompanyModel } from "./definition.js";
import { grantCompanyAwards } from "./modules/awards.js";
import { grantCompanyEnglish } from "./modules/english.js";
import { grantCompanyFacts } from "./modules/facts.js";
import { grantCompanyProfile } from "./modules/profile.js";
import { grantCompanySigners } from "./modules/signers.js";

export const grantCompanyV1 = grantCompanyModel.version({
  modules: [
    grantCompanyFacts,
    grantCompanyAwards,
    grantCompanySigners,
    grantCompanyEnglish,
    grantCompanyProfile,
  ],
});
