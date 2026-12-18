import { describe, expect, it } from "vitest";
import { isZipFile, previewKind, previewType } from "../file-preview.js";

describe("how a stored file is shown", () => {
  it("goes by the file's type first, then by its name", () => {
    expect(previewKind("guide", "application/pdf")).toBe("PDF");
    expect(previewKind("scan.bin", "image/png")).toBe("IMAGE");
    expect(previewKind("call", "text/html; charset=utf-8")).toBe("PAGE");
    expect(previewKind("notes", "text/markdown")).toBe("TEXT");
    expect(previewKind("data", "application/json")).toBe("TEXT");
    expect(previewKind("call.HTM", null)).toBe("PAGE");
    expect(previewKind("annex.md", "")).toBe("TEXT");
    expect(previewKind("budget.csv", undefined)).toBe("TEXT");
    expect(previewKind("form.docx", "application/octet-stream")).toBe("DOCX");
    expect(previewKind("template.dotx", null)).toBe("DOCX");
    expect(
      previewKind(
        "form",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
    ).toBe("DOCX");
    expect(
      previewKind(
        "template",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.template; charset=utf-8",
      ),
    ).toBe("DOCX");
    expect(previewKind("old.doc", "application/msword")).toBe("NONE");
    expect(previewKind("old.doc", null)).toBe("NONE");
    expect(previewKind("bundle.zip", null)).toBe("ZIP");
    expect(previewKind("bundle", "application/zip")).toBe("ZIP");
  });

  it("never shows an SVG inline, which can carry scripts", () => {
    expect(previewKind("logo.svg", "image/svg+xml")).toBe("NONE");
  });

  it("retypes the bytes so the browser shows them as that kind only", () => {
    expect(previewType("PDF")).toBe("application/pdf");
    expect(previewType("PAGE")).toBe("text/html");
    expect(previewType("DOCX")).toBe(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
    expect(previewType("TEXT")).toBe("text/plain");
    expect(previewType("IMAGE", "guide/site-plan.png")).toBe("image/png");
    expect(previewType("IMAGE", "photo", "image/jpeg")).toBe("image/jpeg");
    expect(previewType("IMAGE", "logo.svg", "image/svg+xml")).toBe(
      "application/octet-stream",
    );
    expect(previewType("IMAGE")).toBe("application/octet-stream");
  });
});

describe("the files a ZIP shows", () => {
  it("leaves out folders and what an operating system adds", () => {
    expect(isZipFile("guide/annex.md")).toBe(true);
    expect(isZipFile("guide/")).toBe(false);
    expect(isZipFile("__MACOSX/guide/._annex.md")).toBe(false);
    expect(isZipFile("guide/.DS_Store")).toBe(false);
    expect(isZipFile("Thumbs.db")).toBe(false);
  });
});
