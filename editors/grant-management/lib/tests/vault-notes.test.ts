import { describe, expect, it } from "vitest";
import {
  SOURCE_TITLES_QUERY,
  sourceTitles,
  unnamedSources,
  vaultNoteLabel,
  vaultNoteNames,
  vaultNotesQuery,
  vaultNotesVariables,
  withSourceTitles,
} from "../vault-notes.js";

describe("names of cited vault notes", () => {
  it("asks for each note's title and links in one query", () => {
    const query = vaultNotesQuery(["note-a", "note-b"]);
    expect(query).toContain("$id0: String!, $id1: String!");
    expect(query).toContain("n1: knowledgeGraphNodeByDocumentId");
    expect(query).toContain("l0: knowledgeGraphForwardLinks");
    expect(query).toContain("{ linkType targetDocumentId targetTitle }");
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
        {
          linkType: "RELATES_TO",
          targetDocumentId: "note-z",
          targetTitle: "Other note",
        },
        {
          linkType: "DERIVED_FROM",
          targetDocumentId: "source-1",
          targetTitle: "Annual report 2025",
        },
      ],
      n1: { title: "Open Drive Sync work plan" },
      l1: [],
      n2: null,
      l2: [],
    });
    expect([...names.entries()]).toEqual([
      [
        "note-a",
        {
          title: "Northwind has 12 employees",
          from: "Annual report 2025",
          fromId: "source-1",
        },
      ],
      [
        "note-b",
        { title: "Open Drive Sync work plan", from: null, fromId: null },
      ],
    ]);
    expect(vaultNoteLabel(names.get("note-a")!, "from")).toBe(
      "Northwind has 12 employees (from Annual report 2025)",
    );
    expect(vaultNoteLabel(names.get("note-b")!, "from")).toBe(
      "Open Drive Sync work plan",
    );
    expect(vaultNoteNames(["x"], null).size).toBe(0);
  });

  it("names a source from the vault's source list when its link carries no title, as a write-back's does", () => {
    // The vault indexes notes, not sources, so its link to a source has no title.
    const outcome =
      "Grant application: Open Drive Sync by Northwind, not funded, decided 2026-06-30";
    const names = vaultNoteNames(["note-a", "note-b", "note-c"], {
      n0: { title: "Reviewers wanted measured savings" },
      l0: [
        {
          linkType: "DERIVED_FROM",
          targetDocumentId: "source-back",
          targetTitle: null,
        },
      ],
      n1: { title: "Northwind has 12 employees" },
      l1: [
        {
          linkType: "DERIVED_FROM",
          targetDocumentId: "source-gone",
          targetTitle: " ",
        },
      ],
      n2: { title: "Open Drive Sync work plan" },
      l2: [],
    });
    expect(unnamedSources(names)).toEqual(["source-back", "source-gone"]);
    expect(SOURCE_TITLES_QUERY).toContain(
      "knowledgeGraphSources(driveId: $driveId) { documentId title }",
    );
    expect(SOURCE_TITLES_QUERY).not.toContain("mutation");
    const titles = sourceTitles({
      knowledgeGraphSources: [
        { documentId: "source-back", title: ` ${outcome} ` },
        { documentId: "source-blank", title: null },
        { documentId: null, title: "No id" },
        null,
        "not a row",
      ],
    });
    expect([...titles]).toEqual([["source-back", outcome]]);
    const named = withSourceTitles(names, titles);
    expect(vaultNoteLabel(named.get("note-a")!, "from")).toBe(
      `Reviewers wanted measured savings (from ${outcome})`,
    );
    expect(named.get("note-a")!.fromId).toBe("source-back");
    expect(named.get("note-b")).toEqual({
      title: "Northwind has 12 employees",
      from: null,
      fromId: "source-gone",
    });
    expect(named.get("note-c")!.from).toBeNull();
    expect(sourceTitles(null).size).toBe(0);
    expect(sourceTitles({ knowledgeGraphSources: "no" }).size).toBe(0);
  });
});
