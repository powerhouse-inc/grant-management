import { describe, expect, it, vi } from "vitest";
import { readFileText } from "../index.js";
import { utf8 } from "./fixtures.js";

// A stand-in for the PDF package, to play faults a real file can't be built to cause.
vi.mock("unpdf", () => ({
  getDocumentProxy: () =>
    Promise.resolve({
      loadingTask: { destroy: () => Promise.reject(new Error("can't close")) },
    }),
  extractTextItems: () =>
    Promise.resolve({
      items: [[{ str: "Page text", width: 50, fontSize: 12, hasEOL: false }]],
    }),
  extractFormFields: () => Promise.reject(new Error("can't read the form")),
}));

describe("readFileText on a PDF whose form can't be read", () => {
  it("keeps the text of the pages", async () => {
    expect(
      await readFileText(utf8("%PDF-1.7 stand-in"), { name: "form.pdf" }),
    ).toStrictEqual({ kind: "PDF", pages: ["Page text"], problem: null });
  });
});
