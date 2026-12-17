/**
 * The Grant Application document model. Each version is a named export, and
 * `GrantApplication` is the latest one.
 */
import { defineDocumentModelFamily, materialize } from "document-model";
import { grantApplicationUpgradeManifest as declaredUpgradeManifest } from "./upgrades/index.js";
import { grantApplicationV1 } from "./v1/index.js";

const family = materialize(
  defineDocumentModelFamily({
    versions: [grantApplicationV1],
    upgradeManifest: declaredUpgradeManifest,
  }),
);

export const GrantApplicationV1 = family.at(1);

export const GrantApplication = GrantApplicationV1;

export const grantApplicationUpgradeManifest = family.upgradeManifest;
