import { describe, expect, it } from "vitest";
import { GrantSourceV1 } from "../../index.js";

describe("Grant Source v1", () => {
  it("creates a document with the declared initial state", () => {
    const document = GrantSourceV1.utils.createDocument();
    expect(document.header.documentType).toBe("grant-management/source");
    expect(document.state.global).toStrictEqual({
      title: null,
      url: null,
      reader: null,
      gives: "CALLS",
      active: true,
      fingerprint: null,
      lastCheckAt: null,
      lastGoodAt: null,
      lastGoodCount: null,
      problem: null,
    });
  });
});
