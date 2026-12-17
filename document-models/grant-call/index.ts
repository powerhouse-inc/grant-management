/**
 * The Grant Call document model. Each version is a named export, and
 * `GrantCall` is the latest one.
 */
import { defineDocumentModelFamily, materialize } from "document-model";
import { grantCallUpgradeManifest as declaredUpgradeManifest } from "./upgrades/index.js";
import { grantCallV1 } from "./v1/index.js";

const family = materialize(
  defineDocumentModelFamily({
    versions: [grantCallV1],
    upgradeManifest: declaredUpgradeManifest,
  }),
);

export const GrantCallV1 = family.at(1);

export const GrantCall = GrantCallV1;

export const grantCallUpgradeManifest = family.upgradeManifest;
