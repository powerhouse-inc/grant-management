/**
 * Version 1 of the Grant Source model. To add version 2, copy this
 * directory to `v2`, set `version: 2` in its `definition.ts`, and list the
 * new version in `../index.ts` and in `../upgrades/index.ts`.
 */
import { grantSourceModel } from "./definition.js";
import { grantSourceSource } from "./modules/source.js";

export const grantSourceV1 = grantSourceModel.version({
  modules: [grantSourceSource],
});
