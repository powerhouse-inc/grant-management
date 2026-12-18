import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SourceNotes } from "../useVaultSourceNotes.js";

const vault = vi.hoisted(() => ({
  driveId: "vault-drive" as string | null,
  notes: { kind: "READING" } as SourceNotes,
  checking: false,
}));

vi.mock("../../data/useVaultNotes.js", () => ({
  useVaultDriveId: () => vault.driveId,
}));
vi.mock("../links.js", () => ({
  useVaultLinkProps: (driveId: string | null, documentId?: string | null) =>
    driveId && documentId
      ? { href: `/d/${driveId}/${documentId}`, onClick: () => undefined }
      : undefined,
}));
vi.mock("../useVaultSourceNotes.js", () => ({
  useVaultSourceNotes: () => ({
    notes: vault.driveId === null ? { kind: "NO_VAULT" } : vault.notes,
    checking: vault.checking,
    checkAgain: () => undefined,
  }),
}));

const { VaultSourceTree, notesLine } = await import("../VaultSourceTree.js");
const { VaultCitationName, VaultLink } = await import("../VaultLink.js");

const render = () =>
  renderToStaticMarkup(
    <VaultSourceTree
      sourceId="source-1"
      title="Grant application: Open Drive Sync by Northwind, funded"
    />,
  );

const note = (
  id: string,
  title: string,
  description: string | null = null,
) => ({
  documentId: id,
  title,
  description,
});

beforeEach(() => {
  vault.driveId = "vault-drive";
  vault.notes = { kind: "READING" };
  vault.checking = false;
});

describe("what the vault made of a source", () => {
  it("links the source and each note to the vault, with what each says", () => {
    vault.notes = {
      kind: "READ",
      total: 2,
      notes: [
        note(
          "note-a",
          "Reviewers asked for a data officer",
          "Round two asked who answers for data.",
        ),
        note("note-b", "Pilots need a signed letter"),
      ],
    };
    const html = render();
    expect(html).toContain('href="/d/vault-drive/source-1"');
    expect(html).toContain('href="/d/vault-drive/note-a"');
    expect(html).toContain('href="/d/vault-drive/note-b"');
    expect(html).toContain("Round two asked who answers for data.");
    expect(html).toContain("The vault made 2 notes from it.");
    expect(html).toContain("Opens in the vault app in this window.");
    expect(html).not.toContain('target="_blank"');
  });

  it("says when the vault holds more notes than it shows", () => {
    expect(
      notesLine({ kind: "READ", total: 42, notes: [note("a", "A")] }),
    ).toBe(
      "The vault made 42 notes from it. The first 1 are here; the source shows them all.",
    );
    expect(notesLine({ kind: "READ", total: 1, notes: [note("a", "A")] })).toBe(
      "The vault made one note from it.",
    );
  });

  it("says no notes are made yet, and offers to check again", () => {
    vault.notes = { kind: "READ", total: 0, notes: [] };
    const html = render();
    expect(html).toContain("No notes yet.");
    expect(html).toContain("Check again");
  });

  it("still opens the source when the vault doesn't answer", () => {
    vault.notes = { kind: "UNREADABLE" };
    const html = render();
    expect(html).toContain("The vault didn&#x27;t answer");
    expect(html).toContain('href="/d/vault-drive/source-1"');
  });

  it("names the source as plain text once no vault is chosen", () => {
    vault.driveId = null;
    const html = render();
    expect(html).toContain("Grant application: Open Drive Sync by Northwind");
    expect(html).not.toContain("href=");
    expect(html).not.toContain("Check again");
    expect(notesLine({ kind: "NO_VAULT" })).toBeNull();
  });

  it("disables Check again while it checks", () => {
    vault.checking = true;
    expect(render()).toMatch(/<button[^>]*disabled=""[^>]*aria-busy="true"/);
  });
});

describe("a cited vault note", () => {
  it("opens the note and the source it came from", () => {
    const html = renderToStaticMarkup(
      <VaultCitationName
        documentId="note-a"
        note={{
          title: "Northwind has 12 employees",
          from: "Annual report 2025",
          fromId: "source-1",
        }}
      />,
    );
    expect(html).toContain('href="/d/vault-drive/note-a"');
    expect(html).toContain('href="/d/vault-drive/source-1"');
    expect(html).toContain(" from ");
    expect(html).toContain("(opens in the vault)");
  });

  it("keeps a source without an id as plain words", () => {
    const html = renderToStaticMarkup(
      <VaultCitationName
        documentId="note-a"
        note={{ title: "A note", from: "A source", fromId: null }}
      />,
    );
    expect(html.match(/href=/g)).toHaveLength(1);
    expect(html).toContain("A source");
  });

  it("gives a short link its full name for a screen reader", () => {
    const html = renderToStaticMarkup(
      <VaultLink
        documentId="source-1"
        label="Open what Open Drive Sync gave back, in the vault"
      >
        In the vault
      </VaultLink>,
    );
    expect(html).toContain(
      'aria-label="Open what Open Drive Sync gave back, in the vault"',
    );
  });
});
