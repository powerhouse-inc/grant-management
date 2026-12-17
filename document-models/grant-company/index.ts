/**
 * The Grant Company document model. Each version is a named export, and
 * `GrantCompany` is the latest one.
 */
import { defineDocumentModelFamily, materialize } from "document-model";
import { grantCompanyUpgradeManifest as declaredUpgradeManifest } from "./upgrades/index.js";
import { grantCompanyV1 } from "./v1/index.js";

const family = materialize(
  defineDocumentModelFamily({
    versions: [grantCompanyV1],
    upgradeManifest: declaredUpgradeManifest,
  }),
);

export const GrantCompanyV1 = family.at(1);

export const GrantCompany = GrantCompanyV1;

export const grantCompanyUpgradeManifest = family.upgradeManifest;
