import { describe, expect, it } from "vitest";
import { PROBLEMS } from "../../../kit/files/problems.js";
import { leftOutFiles, leftOutStatus, unreadLeftOut } from "../left-out.js";
import { aCall } from "./fixtures.js";

const file = (
  id: string,
  name: string,
  pages: number | null,
  problem: string | null,
) => ({
  id,
  name,
  url: null,
  copy: pages === null ? null : (`attachment://v1:${id}` as const),
  copiedAt: pages === null ? null : "2027-01-04T09:00:00.000Z",
  pages,
  problem,
});

describe("files the AI couldn't read", () => {
  const scan = file("file-scan", "Signed rules.pdf", 0, "A scan without text.");
  const guide = file("file-guide", "Guide.pdf", 12, null);
  const waiting = file("file-new", "Form.docx", null, null);

  it("lists a copied file without text, such as a scan, as not read, so a person can check it", () => {
    const call = aCall({ files: [guide, scan, waiting], leftOut: [] });
    expect(leftOutFiles(call)).toEqual([
      {
        fileId: "file-scan",
        name: "Signed rules.pdf",
        pagesRead: 0,
        readBy: null,
        noText: true,
      },
    ]);
    expect(leftOutStatus(leftOutFiles(call)[0], String, String)).toBe(
      "Not read: the file has no text the AI can read",
    );
  });

  it("lists a form in an old Word format that the call's page brought, so a person learns it exists (ADR 0028)", () => {
    const oldForm = {
      ...file("linked-0a1b2c3d4e5f6a7b", "old-form.doc", 0, PROBLEMS.oldDoc),
      url: "https://fund.northwind.example/calls/open-tools-3/old-form.doc",
    };
    const call = aCall({ files: [guide, oldForm], leftOut: [] });
    expect(unreadLeftOut(call).map((line) => [line.name, line.noText])).toEqual(
      [["old-form.doc", true]],
    );
  });

  it("lists it once when the reading left it out too, and drops it once a person checked it", () => {
    const call = aCall({
      files: [scan],
      leftOut: [{ fileId: "file-scan", pagesRead: 0 }],
      filesReadByHand: [
        { fileId: "file-scan", by: "0xa11ce", at: "2027-01-05T09:00:00.000Z" },
      ],
    });
    expect(leftOutFiles(call)).toHaveLength(1);
    expect(unreadLeftOut(call)).toEqual([]);
  });
});
