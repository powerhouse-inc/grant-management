import { describe, expect, it } from "vitest";
import { citationOf, type CitationLookup } from "../sources.js";

const lookup: CitationLookup = {
  evidenceName: (id) => (id === "evidence-1" ? "Register extract" : null),
  callFileName: (id) => (id === "file-1" ? "Guide for applicants.pdf" : null),
};
const seenAt = "2027-03-01T10:00:00.000Z";

describe("citationOf", () => {
  it("names the evidence file and keeps its page and words", () => {
    expect(
      citationOf(
        {
          kind: "EVIDENCE",
          documentId: "evidence-1",
          page: 2,
          quote: " Registered in 2021. ",
          seenAt,
        },
        lookup,
      ),
    ).toEqual({
      kind: "EVIDENCE",
      name: "Register extract",
      page: 2,
      quote: "Registered in 2021.",
      url: null,
      seenAt,
    });
  });

  it("names the call's file", () => {
    expect(
      citationOf({ kind: "CALL", fileId: "file-1", page: 7, seenAt }, lookup),
    ).toMatchObject({ name: "Guide for applicants.pdf", page: 7 });
  });

  it("keeps a web page's link only when it is a web address", () => {
    expect(
      citationOf(
        { kind: "WEB", url: "https://example.org/about", seenAt },
        lookup,
      ).url,
    ).toBe("https://example.org/about");
    expect(
      citationOf({ kind: "WEB", url: "javascript:alert(1)", seenAt }, lookup)
        .url,
    ).toBeNull();
  });

  it("gives no name for a file that is gone, or a source without one", () => {
    expect(
      citationOf({ kind: "EVIDENCE", documentId: "gone", seenAt }, lookup).name,
    ).toBeNull();
    expect(citationOf({ kind: "PERSON", seenAt }, lookup)).toEqual({
      kind: "PERSON",
      name: null,
      page: null,
      quote: null,
      url: null,
      seenAt,
    });
  });
});
