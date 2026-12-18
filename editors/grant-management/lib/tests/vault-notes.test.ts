import { describe, expect, it } from "vitest";
import {
  vaultNoteLabel,
  vaultNoteNames,
  vaultNotesQuery,
  vaultNotesVariables,
} from "../vault-notes.js";

describe("names of cited vault notes", () => {
  it("asks for each note's title and links in one query", () => {
    const query = vaultNotesQuery(["note-a", "note-b"]);
    expect(query).toContain("$id0: String!, $id1: String!");
    expect(query).toContain("n1: knowledgeGraphNodeByDocumentId");
    expect(query).toContain("l0: knowledgeGraphForwardLinks");
    expect(vaultNotesVariables("vault", ["note-a", "note-b"])).toEqual({
      driveId: "vault",
      id0: "note-a",
      id1: "note-b",
    });
  });

  it("gives each known note its title and the source it was derived from", () => {
    const names = vaultNoteNames(["note-a", "note-b", "note-c"], {
      n0: { title: " Northwind has 12 employees " },
      l0: [
        { linkType: "RELATES_TO", targetTitle: "Other note" },
        { linkType: "DERIVED_FROM", targetTitle: "Annual report 2025" },
      ],
      n1: { title: "Open Drive Sync work plan" },
      l1: [],
      n2: null,
      l2: [],
    });
    expect([...names.entries()]).toEqual([
      [
        "note-a",
        { title: "Northwind has 12 employees", from: "Annual report 2025" },
      ],
      ["note-b", { title: "Open Drive Sync work plan", from: null }],
    ]);
    expect(vaultNoteLabel(names.get("note-a")!, "from")).toBe(
      "Northwind has 12 employees (from Annual report 2025)",
    );
    expect(vaultNoteLabel(names.get("note-b")!, "from")).toBe(
      "Open Drive Sync work plan",
    );
    expect(vaultNoteNames(["x"], null).size).toBe(0);
  });
});
