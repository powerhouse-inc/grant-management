import { beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  answers: [] as unknown[],
  asked: [] as { query: string; variables: unknown }[],
}));

vi.mock("../../../lib/server.js", () => ({
  vaultQuery: (_driveId: string, query: string, variables: unknown) => {
    server.asked.push({ query, variables });
    return Promise.resolve(server.answers.shift());
  },
}));

const { readSourceNotes } = await import("../useVaultSourceNotes.js");

beforeEach(() => {
  server.answers = [];
  server.asked = [];
});

describe("reading the notes of a source", () => {
  it("finds the notes linked to the source, then what they say", async () => {
    server.answers = [
      {
        ok: true,
        value: {
          links: [{ sourceDocumentId: "note-a", linkType: "DERIVED_FROM" }],
        },
      },
      { ok: true, value: { n0: { title: "A note", status: "CANONICAL" } } },
    ];
    await expect(readSourceNotes("vault", "source-1")).resolves.toEqual({
      notes: [{ documentId: "note-a", title: "A note", description: null }],
      total: 1,
    });
    expect(server.asked[0]?.variables).toEqual({
      driveId: "vault",
      sourceId: "source-1",
    });
    expect(server.asked[1]?.variables).toEqual({
      driveId: "vault",
      id0: "note-a",
    });
  });

  it("asks only once when the source has no notes yet", async () => {
    server.answers = [{ ok: true, value: { links: [] } }];
    await expect(readSourceNotes("vault", "source-1")).resolves.toEqual({
      notes: [],
      total: 0,
    });
    expect(server.asked).toHaveLength(1);
  });

  it("says nothing it can't read", async () => {
    server.answers = [{ ok: false, problem: { kind: "DOWN" } }];
    await expect(readSourceNotes("vault", "source-1")).resolves.toBeNull();
    server.answers = [
      {
        ok: true,
        value: {
          links: [{ sourceDocumentId: "note-a", linkType: "DERIVED_FROM" }],
        },
      },
      { ok: false, problem: { kind: "DOWN" } },
    ];
    await expect(readSourceNotes("vault", "source-1")).resolves.toBeNull();
  });
});
