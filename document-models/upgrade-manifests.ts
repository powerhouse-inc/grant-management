/**
 * WARNING: DO NOT EDIT
 * This file is auto-generated and updated by codegen
 */
import type { UpgradeManifest } from "document-model";
import * as codeFirstSource0 from "./grant-application/index.js";
import * as codeFirstSource1 from "./grant-call/index.js";
import * as codeFirstSource2 from "./grant-company/index.js";
import * as codeFirstSource3 from "./grant-evidence/index.js";
import * as codeFirstSource4 from "./grant-settings/index.js";
import * as codeFirstSource5 from "./grant-source/index.js";

export const upgradeManifests: UpgradeManifest<readonly number[]>[] = [
  codeFirstSource0.grantApplicationUpgradeManifest,
  codeFirstSource1.grantCallUpgradeManifest,
  codeFirstSource2.grantCompanyUpgradeManifest,
  codeFirstSource3.grantEvidenceUpgradeManifest,
  codeFirstSource4.grantSettingsUpgradeManifest,
  codeFirstSource5.grantSourceUpgradeManifest,
];
