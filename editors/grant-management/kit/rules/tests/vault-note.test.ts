import { describe, expect, it } from "vitest";
import {
  VAULT_NOTE_STATUSES,
  VAULT_NOTE_TYPE,
  isVaultNote,
} from "../vault-note.js";

describe("isVaultNote", () => {
  it("accepts a canonical knowledge note, whatever its case or spacing", () => {
    expect(VAULT_NOTE_TYPE).toBe("bai/knowledge-note");
    expect([...VAULT_NOTE_STATUSES]).toEqual(["CANONICAL", "IN_REVIEW"]);
    expect(
      isVaultNote({
        documentType: "bai/knowledge-note",
        status: "CANONICAL",
      }),
    ).toBe(true);
    expect(
      isVaultNote({
        documentType: " bai/knowledge-note ",
        status: " canonical ",
      }),
    ).toBe(true);
  });

  it("accepts a note in review, since one can wait there a long time", () => {
    expect(
      isVaultNote({ documentType: "bai/knowledge-note", status: "IN_REVIEW" }),
    ).toBe(true);
    expect(
      isVaultNote({
        documentType: "bai/knowledge-note",
        status: " in_review ",
      }),
    ).toBe(true);
  });

  it("refuses other graph records, even when marked canonical", () => {
    expect(
      isVaultNote({
        documentType: "bai/research-claim",
        status: "CANONICAL",
      }),
    ).toBe(false);
    expect(isVaultNote({ documentType: "bai/moc", status: "MOC" })).toBe(false);
    expect(isVaultNote({ documentType: "bai/tension", status: "OPEN" })).toBe(
      false,
    );
    expect(
      isVaultNote({ documentType: "bai/observation", status: "PENDING" }),
    ).toBe(false);
    expect(
      isVaultNote({ documentType: "powerhouse/scopeofwork", status: "SCOPE" }),
    ).toBe(false);
    expect(isVaultNote({ documentType: "bai/wbs", status: "WBS" })).toBe(false);
  });

  it("refuses drafts and notes no longer current", () => {
    for (const status of ["DRAFT", "ARCHIVED", "MOC", null, ""]) {
      expect(isVaultNote({ documentType: "bai/knowledge-note", status })).toBe(
        false,
      );
    }
    expect(isVaultNote({ documentType: null, status: "CANONICAL" })).toBe(
      false,
    );
    expect(isVaultNote({})).toBe(false);
  });
});
