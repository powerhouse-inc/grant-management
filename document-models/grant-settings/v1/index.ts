/**
 * Version 1 of the Grant Settings model. To add version 2, copy this
 * directory to `v2`, set `version: 2` in its `definition.ts`, and list the
 * new version in `../index.ts` and in `../upgrades/index.ts`.
 */
import { grantSettingsModel } from "./definition.js";
import { grantSettingsAi } from "./modules/ai.js";
import { grantSettingsPeople } from "./modules/people.js";
import { grantSettingsPrivacy } from "./modules/privacy.js";
import { grantSettingsVault } from "./modules/vault.js";

export const grantSettingsV1 = grantSettingsModel.version({
  modules: [
    grantSettingsPeople,
    grantSettingsVault,
    grantSettingsPrivacy,
    grantSettingsAi,
  ],
});
