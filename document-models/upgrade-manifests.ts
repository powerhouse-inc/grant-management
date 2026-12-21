/**
 * WARNING: DO NOT EDIT
 * This file is auto-generated and updated by codegen
 */
import type { UpgradeManifest } from "document-model";
import * as modelSource0 from "./grant-application/index.js";
import * as modelSource1 from "./grant-call/index.js";
import * as modelSource2 from "./grant-company/index.js";
import * as modelSource3 from "./grant-evidence/index.js";
import * as modelSource4 from "./grant-settings/index.js";
import * as modelSource5 from "./grant-source/index.js";

export const upgradeManifests: UpgradeManifest<readonly number[]>[] = [
  modelSource0.grantApplicationUpgradeManifest,
  modelSource1.grantCallUpgradeManifest,
  modelSource2.grantCompanyUpgradeManifest,
  modelSource3.grantEvidenceUpgradeManifest,
  modelSource4.grantSettingsUpgradeManifest,
  modelSource5.grantSourceUpgradeManifest,
];
