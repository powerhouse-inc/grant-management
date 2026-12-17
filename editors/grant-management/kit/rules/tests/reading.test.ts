import { describe, expect, it } from "vitest";
import { mayRead } from "../may-read.js";
import { quoteIsOnPage } from "../quote-is-on-page.js";

describe("mayRead", () => {
  const settings = {
    approvedTopics: ["reactor", "Document Models", "sync"],
    keptFromModels: [
      { documentId: "note-kept", text: null },
      { documentId: null, text: "the price list" },
    ],
  };

  it("refuses a note with one unapproved topic among three", () => {
    expect(
      mayRead(
        { kind: "NOTE", id: "n-1", topics: ["reactor", "sync", "pricing"] },
        settings,
      ),
    ).toStrictEqual({
      allowed: false,
      why: "TOPIC_NOT_APPROVED",
      topics: ["pricing"],
    });
    expect(
      mayRead(
        { kind: "NOTE", id: "n-2", topics: ["reactor", " document models "] },
        settings,
      ),
    ).toStrictEqual({
      allowed: true,
    });
  });

  it("refuses a note with no topics, so sources and maps are never read", () => {
    expect(
      mayRead({ kind: "NOTE", id: "n-3", topics: [] }, settings),
    ).toStrictEqual({
      allowed: false,
      why: "NO_TOPICS",
    });
  });

  it("refuses everything while no topic is approved", () => {
    expect(
      mayRead(
        { kind: "NOTE", id: "n-1", topics: ["reactor"] },
        { approvedTopics: [], keptFromModels: [] },
      ),
    ).toMatchObject({
      allowed: false,
    });
  });

  it("refuses a kept note even when all its topics are approved", () => {
    expect(
      mayRead({ kind: "NOTE", id: "note-kept", topics: ["reactor"] }, settings),
    ).toStrictEqual({
      allowed: false,
      why: "KEPT_FROM_MODELS",
    });
  });

  it("refuses a CV, an employment form, and any confidential or personal file", () => {
    const open = {
      kind: "FILE" as const,
      id: "e-1",
      evidenceKind: "REGISTER_EXTRACT",
      confidential: false,
      personal: false,
    };
    expect(mayRead(open, settings)).toStrictEqual({ allowed: true });
    expect(mayRead({ ...open, evidenceKind: "CV" }, settings)).toStrictEqual({
      allowed: false,
      why: "ALWAYS_PRIVATE",
    });
    expect(
      mayRead({ ...open, evidenceKind: "EMPLOYMENT_FORM" }, settings),
    ).toStrictEqual({
      allowed: false,
      why: "ALWAYS_PRIVATE",
    });
    expect(mayRead({ ...open, confidential: true }, settings)).toStrictEqual({
      allowed: false,
      why: "CONFIDENTIAL",
    });
    expect(mayRead({ ...open, personal: true }, settings)).toStrictEqual({
      allowed: false,
      why: "CONFIDENTIAL",
    });
    expect(mayRead({ ...open, evidenceKind: null }, settings)).toStrictEqual({
      allowed: false,
      why: "NOT_LABELLED",
    });
    expect(mayRead({ ...open, id: "note-kept" }, settings)).toStrictEqual({
      allowed: false,
      why: "KEPT_FROM_MODELS",
    });
  });
});

describe("quoteIsOnPage", () => {
  const pages = [
    "Javni razpis\nPrijavitelj mora biti mikro ali malo podjetje,\nki je bilo registri-\nrano od 1. 1. 2025 do 28. 2. 2026.",
    "The applicant must be a start-\nup with a strong European\ndimension. Results are published under open licences.",
  ];

  it("finds words across line breaks", () => {
    expect(quoteIsOnPage("mikro ali malo podjetje, ki je bilo", 1, pages)).toBe(
      true,
    );
    expect(quoteIsOnPage("a strong European dimension", 2, pages)).toBe(true);
  });

  it("joins a word hyphenated at a line break, and keeps a real hyphen", () => {
    expect(
      quoteIsOnPage("ki je bilo registrirano od 1. 1. 2025", 1, pages),
    ).toBe(true);
    expect(quoteIsOnPage("must be a start-up with", 2, pages)).toBe(true);
    expect(quoteIsOnPage("must be a startup with", 2, pages)).toBe(true);
  });

  it("matches č, š and ž whether composed or not, and never without them", () => {
    const page = [
      "Vloga mora biti oddana pravočasno. Višina sredstev: 20.000 EUR. Življenjepis ni obvezen.",
    ];
    expect(quoteIsOnPage("oddana pravočasno", 1, page)).toBe(true);
    expect(quoteIsOnPage("oddana pravočasno", 1, page)).toBe(true);
    expect(quoteIsOnPage("Višina sredstev", 1, page)).toBe(true);
    expect(quoteIsOnPage("Življenjepis ni obvezen", 1, page)).toBe(true);
    expect(quoteIsOnPage("oddana pravocasno", 1, page)).toBe(false);
    expect(quoteIsOnPage("Visina sredstev", 1, page)).toBe(false);
  });

  it("refuses words that are on another page, or on no page", () => {
    expect(quoteIsOnPage("a strong European dimension", 1, pages)).toBe(false);
    expect(quoteIsOnPage("mikro ali malo podjetje", 2, pages)).toBe(false);
    expect(quoteIsOnPage("a strong European dimension", 3, pages)).toBe(false);
    expect(quoteIsOnPage("a weak European dimension", 2, pages)).toBe(false);
  });

  it("searches every page when the quote has no page, as for a web page", () => {
    expect(quoteIsOnPage("a strong European dimension", null, pages)).toBe(
      true,
    );
    expect(quoteIsOnPage("nowhere to be found", null, pages)).toBe(false);
  });

  it("refuses an empty quote, and ignores typographic quotes, dashes and case", () => {
    expect(quoteIsOnPage("   ", 1, pages)).toBe(false);
    const page = [
      "The “lead partner” signs – and nobody else – before 12:00 CET.",
    ];
    expect(
      quoteIsOnPage('the "lead partner" signs - and nobody else', 1, page),
    ).toBe(true);
  });
});
