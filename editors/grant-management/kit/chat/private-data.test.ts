import { describe, expect, it } from "vitest";
import { isReadable } from "../../../../pieces/grants/lib/readable.js";
import type {
  EvidenceState,
  SettingsState,
} from "../../../../pieces/grants/lib/documents.js";
import {
  fileReadable,
  hidePrivate,
  hidePrivateHistory,
  hidePrivateVault,
  NOTHING_KNOWN,
  PRIVATE_NOTE,
  quotesKept,
  readableVaultNotes,
  type ChatPrivacy,
} from "./private-data.js";

const SEEN = "2026-11-01T00:00:00.000Z";
const KEPT =
  "our board plans to sell the workshop to a larger rival next spring";

const PRIVACY: ChatPrivacy = {
  settings: {
    approvedTopics: ["Energy"],
    keptFromModels: [
      { id: "k-1", text: KEPT },
      { id: "k-2", documentId: "ev-kept" },
    ],
  },
  evidence: new Map([
    ["ev-open", { kind: "ACCOUNTS", confidential: false, personal: false }],
    ["ev-secret", { kind: "ACCOUNTS", confidential: true, personal: false }],
    ["ev-kept", { kind: "ACCOUNTS", confidential: false, personal: false }],
  ]),
  vaultNotes: new Set(["note-open"]),
};

describe("fileReadable: the jobs' rule for evidence", () => {
  const labels = [
    { kind: "ACCOUNTS", confidential: false, personal: false },
    { kind: "ACCOUNTS", confidential: true, personal: false },
    { kind: "LETTER", confidential: false, personal: true },
    { kind: "CV", confidential: false, personal: false },
    { kind: "EMPLOYMENT_FORM", confidential: false, personal: false },
    { kind: null, confidential: false, personal: false },
  ];

  it.each(labels)("agrees with the jobs' isReadable for %o", (label) => {
    const settings = {
      approvedTopics: [],
      keptFromModels: [],
    } as unknown as SettingsState;
    const doc = {
      id: "ev-1",
      type: "grant-management/evidence",
      name: "File",
      state: label as unknown as EvidenceState,
    };
    expect(fileReadable("ev-1", label, { ...NOTHING_KNOWN, settings })).toBe(
      isReadable(doc, settings),
    );
  });

  it("refuses a file kept from models, and one the drive doesn't know", () => {
    expect(
      fileReadable("ev-kept", PRIVACY.evidence.get("ev-kept"), PRIVACY),
    ).toBe(false);
    expect(fileReadable("ev-x", undefined, PRIVACY)).toBe(false);
  });
});

describe("readableVaultNotes", () => {
  it("opens canonical notes whose every topic is approved, and nothing else", () => {
    const notes = readableVaultNotes(
      [
        {
          documentId: "n-1",
          documentType: "bai/knowledge-note",
          status: "CANONICAL",
          topics: ["energy"],
        },
        {
          documentId: "n-2",
          documentType: "bai/knowledge-note",
          status: "CANONICAL",
          topics: ["energy", "hiring"],
        },
        {
          documentId: "n-3",
          documentType: "bai/knowledge-note",
          status: "DRAFT",
          topics: ["energy"],
        },
        {
          documentId: "n-4",
          documentType: "bai/knowledge-note",
          status: "CANONICAL",
          topics: [],
        },
        {
          documentId: "n-5",
          documentType: "bai/source",
          status: "CANONICAL",
          topics: ["energy"],
        },
        {
          documentId: "n-6",
          documentType: "bai/knowledge-note",
          status: "CANONICAL",
          topics: null,
        },
      ],
      { approvedTopics: ["Energy"], keptFromModels: [] },
    );
    expect([...notes]).toEqual(["n-1"]);
  });

  it("closes a note kept from models", () => {
    const notes = readableVaultNotes(
      [
        {
          documentId: "n-1",
          documentType: "bai/knowledge-note",
          status: "CANONICAL",
          topics: ["energy"],
        },
      ],
      { approvedTopics: ["energy"], keptFromModels: [{ documentId: "n-1" }] },
    );
    expect(notes.size).toBe(0);
  });
});

describe("hidePrivate", () => {
  it("withholds statements and judgements resting on a private file or note, and keeps the rest", () => {
    const rows = {
      statements: [
        {
          id: "s-1",
          text: "We employ 12 people.",
          sources: [{ kind: "EVIDENCE", documentId: "ev-open", seenAt: SEEN }],
        },
        {
          id: "s-2",
          text: "Revenue was 2.4M.",
          sources: [
            {
              kind: "EVIDENCE",
              documentId: "ev-secret",
              quote: "2.4M",
              seenAt: SEEN,
            },
          ],
        },
        {
          id: "s-3",
          text: "Microgrids qualify.",
          sources: [{ kind: "VAULT", documentId: "note-closed", seenAt: SEEN }],
        },
        {
          id: "s-4",
          text: "From the call.",
          sources: [
            {
              kind: "CALL",
              documentId: "call-1",
              quote: "eligible",
              seenAt: SEEN,
            },
          ],
        },
        {
          id: "s-5",
          text: "Kept file.",
          sources: [{ kind: "EVIDENCE", documentId: "ev-kept", seenAt: SEEN }],
        },
      ],
      judgements: [
        {
          id: "j-1",
          why: "Board minutes say so.",
          sources: [{ kind: "VAULT", documentId: "note-open", seenAt: SEEN }],
        },
      ],
    };
    const text = JSON.stringify(hidePrivate(rows, PRIVACY));
    expect(text).toContain("12 people");
    expect(text).toContain("From the call");
    expect(text).toContain("Board minutes");
    expect(text).not.toContain("2.4M");
    expect(text).not.toContain("Microgrids");
    expect(text).not.toContain("Kept file");
    expect(text).toContain('"id":"s-2","withheld"');
  });

  it("withholds an answer given back to the vault whose row rests on a private file", () => {
    const part = (fromId: string, text: string) => ({
      kind: "ROW",
      fromId,
      heading: "1 Describe the work",
      text,
      byAi: false,
    });
    const view = {
      id: "application-1",
      documentType: "grant-management/application",
      state: {
        global: {
          rows: [
            {
              id: "row-open",
              statements: [
                { id: "s-1", text: "We employ 12 people.", sources: [] },
              ],
            },
            {
              id: "row-secret",
              statements: [
                {
                  id: "s-2",
                  text: "Revenue was 2.4M.",
                  sources: [
                    { kind: "EVIDENCE", documentId: "ev-secret", seenAt: SEEN },
                  ],
                },
              ],
            },
            "odd",
          ],
          writeBack: {
            title: "Grant application: Harbour Grid Call",
            parts: [
              part("row-open", "We employ 12 people."),
              part("row-secret", "Revenue was 2.4M."),
              { kind: "LESSON", fromId: "lesson-1", text: "Ask early." },
            ],
          },
        },
      },
    };
    const text = JSON.stringify(hidePrivate(view, PRIVACY));
    expect(text).toContain("12 people");
    expect(text).toContain("Ask early");
    expect(text).not.toContain("2.4M");
    // A write-back without parts, and an application without one, pass as they are.
    const bare = {
      ...view,
      state: { global: { rows: "none", writeBack: { title: "x" } } },
    };
    expect(hidePrivate(bare, PRIVACY)).toEqual(bare);
  });

  it("takes the quote off a private source that stands alone", () => {
    expect(
      hidePrivate(
        {
          source: undefined,
          ref: { kind: "EVIDENCE", documentId: "ev-secret", quote: "2.4M" },
        },
        PRIVACY,
      ),
    ).toEqual({
      source: undefined,
      ref: { kind: "EVIDENCE", withheld: PRIVATE_NOTE },
    });
  });

  it("keeps an unlabelled file's dates, not its name", () => {
    const out = hidePrivate(
      {
        id: "ev-new",
        documentType: "grant-management/evidence",
        state: {
          global: {
            title: "Payslip",
            file: { name: "payslip.pdf" },
            issuedOn: SEEN,
          },
        },
      },
      PRIVACY,
    );
    expect(JSON.stringify(out)).not.toContain("payslip");
    expect(JSON.stringify(out)).toContain(SEEN);
  });

  it("keeps a readable file's record as it is", () => {
    const view = {
      id: "ev-open",
      documentType: "grant-management/evidence",
      state: {
        global: {
          kind: "ACCOUNTS",
          confidential: false,
          personal: false,
          title: "Accounts 2025",
        },
      },
    };
    expect(hidePrivate(view, PRIVACY)).toEqual(view);
  });

  it("withholds a company's English, which only ranking reads", () => {
    const view = (english: unknown) => ({
      id: "company-1",
      documentType: "grant-management/company",
      state: { global: { facts: [], awards: [], english } },
    });
    const english = {
      from: "sl",
      text: "Builds pilot lines for small makers",
      basis: "0badc0de",
      at: SEEN,
    };
    const out = JSON.stringify(hidePrivate(view(english), PRIVACY));
    expect(out).not.toContain("pilot lines");
    expect(out).toContain(PRIVATE_NOTE);
    expect(hidePrivate(view(null), PRIVACY)).toEqual(view(null));
    const history = JSON.stringify(
      hidePrivateHistory(
        {
          documentId: "company-1",
          kind: "company",
          history: [{ change: "SET_COMPANY_ENGLISH", details: english }],
        },
        PRIVACY,
      ),
    );
    expect(history).not.toContain("pilot lines");
  });

  it("reads a record whose state has no global scope as it is", () => {
    const view = {
      id: "app-1",
      documentType: "grant-management/application",
      state: "x",
    };
    expect(hidePrivate(view, PRIVACY)).toEqual(view);
  });
});

describe("hidePrivateHistory", () => {
  it("hides the titles of private files and kept records in the recent changes", () => {
    const out = hidePrivateHistory(
      {
        matching: 3,
        records: [
          { documentId: "ev-cv", kind: "evidence", title: "CV of Ana Novak" },
          { documentId: "ev-open", kind: "evidence", title: "Accounts 2025" },
          { documentId: "ev-kept", kind: "evidence", title: "Plans" },
          "odd",
        ],
      },
      PRIVACY,
    );
    const text = JSON.stringify(out);
    expect(text).not.toContain("Ana Novak");
    expect(text).not.toContain("Plans");
    expect(text).toContain("Accounts 2025");
  });

  it("withholds the details a change's input quotes from a private source", () => {
    const out = hidePrivateHistory(
      {
        documentId: "company-1",
        kind: "company",
        history: [
          {
            change: "SET_FACT",
            details: {
              id: "f-1",
              value: "2.4M",
              source: {
                kind: "EVIDENCE",
                documentId: "ev-secret",
                seenAt: SEEN,
              },
            },
          },
          "odd",
        ],
      },
      PRIVACY,
    );
    expect(JSON.stringify(out)).not.toContain("2.4M");
  });

  it("withholds the answers an approval gave back, which carry no sources", () => {
    const out = JSON.stringify(
      hidePrivateHistory(
        {
          documentId: "application-1",
          kind: "application",
          history: [
            {
              change: "APPROVE_WRITE_BACK",
              details: {
                title: "Grant application: Harbour Grid Call",
                parts: [
                  { kind: "ROW", fromId: "row-1", text: "Revenue was 2.4M." },
                  { kind: "LESSON", fromId: "lesson-1", text: "Ask early." },
                ],
              },
            },
            { change: "APPROVE_WRITE_BACK", details: "odd" },
          ],
        },
        PRIVACY,
      ),
    );
    expect(out).not.toContain("2.4M");
    expect(out).toContain("Ask early");
    expect(out).toContain("Harbour Grid Call");
  });

  it("passes a value that is not a history through the record rules", () => {
    expect(hidePrivateHistory("nothing", PRIVACY)).toBe("nothing");
  });
});

describe("hidePrivateVault", () => {
  it("drops a note AI may not read from a list, and stands a note in for one elsewhere", () => {
    const { value, withheld } = hidePrivateVault(
      {
        note: { documentId: "note-closed", content: "x" },
        hits: [
          { documentId: "note-open", content: "ok" },
          { documentId: "note-closed" },
        ],
      },
      PRIVACY,
    );
    expect(value).toEqual({
      note: { withheld: PRIVATE_NOTE },
      hits: [{ documentId: "note-open", content: "ok" }],
    });
    expect(withheld).toBe(2);
  });

  it("drops words that name no document, and keeps counts and topics", () => {
    const { value } = hidePrivateVault(
      {
        topics: [{ topic: "energy", count: 3 }],
        extra: [{ snippet: "loose words" }],
      },
      PRIVACY,
    );
    expect(value).toEqual({
      topics: [{ topic: "energy", count: 3 }],
      extra: [],
    });
  });
});

describe("quotesKept", () => {
  it("finds a kept text quoted anywhere in a value, and nothing when nothing is kept", () => {
    expect(quotesKept({ a: [{ b: `Note: ${KEPT}.` }] }, PRIVACY)).toBe(true);
    expect(quotesKept({ a: "The board met." }, PRIVACY)).toBe(false);
    expect(quotesKept({ a: KEPT }, NOTHING_KNOWN)).toBe(false);
  });
});
