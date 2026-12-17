/**
 * The Grant Settings document model. Each version is a named export, and
 * `GrantSettings` is the latest one.
 */
import { defineDocumentModelFamily, materialize } from "document-model";
import { grantSettingsUpgradeManifest as declaredUpgradeManifest } from "./upgrades/index.js";
import { grantSettingsV1 } from "./v1/index.js";

const family = materialize(
  defineDocumentModelFamily({
    versions: [grantSettingsV1],
    upgradeManifest: declaredUpgradeManifest,
  }),
);

export const GrantSettingsV1 = family.at(1);

export const GrantSettings = GrantSettingsV1;

export const grantSettingsUpgradeManifest = family.upgradeManifest;
