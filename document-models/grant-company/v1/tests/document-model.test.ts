import { describe, expect, it } from "vitest";
import { GrantCompanyV1 } from "../../index.js";

describe("Grant Company v1", () => {
  it("creates a document with the declared initial state", () => {
    const document = GrantCompanyV1.utils.createDocument();
    expect(document.header.documentType).toBe("grant-management/company");
    expect(document.state.global).toStrictEqual({
      facts: [],
      awards: [],
      signers: [],
      factsAskedAt: null,
      factsOutcome: null,
      english: null,
      profile: null,
      proposedProfile: null,
      profileAskedAt: null,
      profileOutcome: null,
      profileBasis: null,
      profileLeftOut: null,
    });
  });
});
