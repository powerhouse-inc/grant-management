import { describe, expect, it } from "vitest";
import {
  derivedNoteIds,
  MOST_NOTES,
  noteNodesQuery,
  noteNodesVariables,
  SOURCE_LINKS_QUERY,
  sourceNotes,
} from "../vault-source.js";

describe("the notes the vault made from a source", () => {
  it("asks for the links into the source", () => {
    expect(SOURCE_LINKS_QUERY).toContain(
      "knowledgeGraphBacklinks(driveId: $driveId, documentId: $sourceId)",
    );
  });

  it("keeps only the notes derived from the source, each once", () => {
    expect(
      derivedNoteIds({
        links: [
          { sourceDocumentId: "note-a", linkType: "DERIVED_FROM" },
          { sourceDocumentId: "moc-1", linkType: "CORE_IDEA" },
          { sourceDocumentId: "note-a", linkType: "DERIVED_FROM" },
          { sourceDocumentId: " ", linkType: "DERIVED_FROM" },
          { sourceDocumentId: "note-b", linkType: "DERIVED_FROM" },
          null,
        ],
      }),
    ).toEqual({ ids: ["note-a", "note-b"], total: 2 });
  });

  it("counts every note but asks about the first ones only", () => {
    const links = Array.from({ length: MOST_NOTES + 5 }, (_, index) => ({
      sourceDocumentId: `note-${index}`,
      linkType: "DERIVED_FROM",
    }));
    const { ids, total } = derivedNoteIds({ links });
    expect(ids).toHaveLength(MOST_NOTES);
    expect(ids[0]).toBe("note-0");
    expect(total).toBe(MOST_NOTES + 5);
  });

  it("finds nothing in an answer that isn't one", () => {
    expect(derivedNoteIds(null)).toEqual({ ids: [], total: 0 });
    expect(derivedNoteIds({ links: "no" })).toEqual({ ids: [], total: 0 });
    expect(sourceNotes(["note-a"], null)).toEqual([]);
  });

  it("asks what each note says in one query", () => {
    const query = noteNodesQuery(["note-a", "note-b"]);
    expect(query).toContain("$id0: String!, $id1: String!");
    expect(query).toContain(
      "n1: knowledgeGraphNodeByDocumentId(driveId: $driveId, documentId: $id1) { title description status }",
    );
    expect(noteNodesVariables("vault", ["note-a", "note-b"])).toEqual({
      driveId: "vault",
      id0: "note-a",
      id1: "note-b",
    });
  });

  it("lists the notes in the vault's order, without archived or unreadable ones", () => {
    expect(
      sourceNotes(["note-a", "note-b", "note-c", "note-d"], {
        n0: {
          title: " Reviewers asked for a named data officer ",
          description: "The second round asked who answers for data.",
          status: "CANONICAL",
        },
        n1: { title: "An old claim", description: "", status: "ARCHIVED" },
        n2: null,
        n3: { title: "Pilots need a signed letter", status: "DRAFT" },
      }),
    ).toEqual([
      {
        documentId: "note-a",
        title: "Reviewers asked for a named data officer",
        description: "The second round asked who answers for data.",
      },
      {
        documentId: "note-d",
        title: "Pilots need a signed letter",
        description: null,
      },
    ]);
  });
});
