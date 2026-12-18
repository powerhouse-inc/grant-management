import { describe, expect, it } from "vitest";
import { GrantEvidenceV1 } from "../../index.js";

describe("Grant Evidence v1", () => {
  it("creates a document that starts confidential, with no file", () => {
    const document = GrantEvidenceV1.utils.createDocument();
    expect(document.header.documentType).toBe("grant-management/evidence");
    expect(document.state.global).toStrictEqual({
      file: null,
      addedAt: null,
      kind: null,
      confidential: true,
      personal: false,
      title: null,
      issuer: null,
      issuedOn: null,
      validUntil: null,
      signedBy: null,
      readAskedAt: null,
      detailsReadFrom: null,
      pages: null,
      problem: null,
      setByPerson: [],
    });
  });
});
