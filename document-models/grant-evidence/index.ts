/**
 * The Grant Evidence document model. Each version is a named export, and
 * `GrantEvidence` is the latest one.
 */
import { defineDocumentModelFamily, materialize } from "document-model";
import { grantEvidenceUpgradeManifest as declaredUpgradeManifest } from "./upgrades/index.js";
import { grantEvidenceV1 } from "./v1/index.js";

const family = materialize(
  defineDocumentModelFamily({
    versions: [grantEvidenceV1],
    upgradeManifest: declaredUpgradeManifest,
  }),
);

export const GrantEvidenceV1 = family.at(1);

export const GrantEvidence = GrantEvidenceV1;

export const grantEvidenceUpgradeManifest = family.upgradeManifest;
