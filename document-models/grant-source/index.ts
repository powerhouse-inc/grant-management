/**
 * The Grant Source document model. Each version is a named export, and
 * `GrantSource` is the latest one.
 */
import { defineDocumentModelFamily, materialize } from "document-model";
import { grantSourceUpgradeManifest as declaredUpgradeManifest } from "./upgrades/index.js";
import { grantSourceV1 } from "./v1/index.js";

const family = materialize(
  defineDocumentModelFamily({
    versions: [grantSourceV1],
    upgradeManifest: declaredUpgradeManifest,
  }),
);

export const GrantSourceV1 = family.at(1);

export const GrantSource = GrantSourceV1;

export const grantSourceUpgradeManifest = family.upgradeManifest;
