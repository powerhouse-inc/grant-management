import { describe, expect, it } from "vitest";
import { GrantSettingsV1 } from "../../index.js";

describe("Grant Settings v1", () => {
  it("creates a document with the declared initial state", () => {
    const document = GrantSettingsV1.utils.createDocument();
    expect(document.header.documentType).toBe("grant-management/settings");
    expect(document.state.global).toStrictEqual({
      people: [],
      vaultDriveId: null,
      approvedTopics: [],
      keptFromModels: [],
      suggesting: false,
      monthlyLimitEur: 100,
      spending: [],
      modelProblem: null,
      pendingErasures: [],
      remindedOn: null,
    });
  });
});
