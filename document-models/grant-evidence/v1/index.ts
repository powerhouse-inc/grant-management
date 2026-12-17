/**
 * Version 1 of the Grant Evidence model. To add version 2, copy this
 * directory to `v2`, set `version: 2` in its `definition.ts`, and list the
 * new version in `../index.ts` and in `../upgrades/index.ts`.
 */
import { grantEvidenceModel } from "./definition.js";
import { grantEvidenceDetails } from "./modules/details.js";
import { grantEvidenceFile } from "./modules/file.js";

export const grantEvidenceV1 = grantEvidenceModel.version({
  modules: [grantEvidenceFile, grantEvidenceDetails],
});
