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

describe("quoteIsOnPage on text as calls print it", () => {
  // An invented call page, shaped like one read from a funder's web page.
  const page = [
    "4.2 Pogoji za prijavo",
    "Vsak prijavitelj mora izpolniti te pogoje:",
    "1. Je podjetje, opredeljeno v skladu z ZXP-3[5], ki ima sedež v regiji Zelena dolina.",
    "2. Mora biti ustanovljen vsaj dve (2) leti pred dnem oddaje vloge (upošteva se datum vpisa v register)[6]. Pogoj ne velja za podružnice.",
    "3. Na dan 30. 9. 2025 zaposluje najmanj tri (3) osebe;",
    "- vloga mora biti oddana do 3. 6. 2027 do 12.00;",
    "• ovojnica nosi oznako »NE ODPIRAJ – VLOGA« in naziv prijavitelja.",
    "Višina sofinanciranja\tdo 2.000.000,00\u00a0EUR\tna projekt",
    "Projekt traja največ 36 mesecev¹ in se začne po podpisu pogodbe.",
  ].join("\n");
  const pages = [page];

  it("finds words the model copied without the call's footnote marks", () => {
    expect(
      quoteIsOnPage(
        "Je podjetje, opredeljeno v skladu z ZXP-3, ki ima sedež v regiji Zelena dolina",
        1,
        pages,
      ),
    ).toBe(true);
    expect(
      quoteIsOnPage(
        "upošteva se datum vpisa v register). Pogoj ne velja za podružnice",
        1,
        pages,
      ),
    ).toBe(true);
    expect(
      quoteIsOnPage("največ 36 mesecev in se začne po podpisu", 1, pages),
    ).toBe(true);
    // With the mark, as printed, it is found too.
    expect(quoteIsOnPage("v register)[6]. Pogoj ne velja", 1, pages)).toBe(
      true,
    );
  });

  it("ignores how spaces, line breaks, list marks, tabs and no-break spaces fall", () => {
    expect(
      quoteIsOnPage(
        "zaposluje najmanj tri (3) osebe; vloga mora biti oddana do 3.6.2027 do 12.00",
        1,
        pages,
      ),
    ).toBe(true);
    expect(
      quoteIsOnPage(
        "in naziv prijavitelja. Višina sofinanciranja do 2.000.000,00 EUR na projekt",
        1,
        pages,
      ),
    ).toBe(true);
    expect(quoteIsOnPage("Na dan 30.9.2025 zaposluje", 1, pages)).toBe(true);
  });

  it("ignores which quotation marks and dashes the model wrote, or whether it wrote them", () => {
    expect(
      quoteIsOnPage('ovojnica nosi oznako "NE ODPIRAJ - VLOGA"', 1, pages),
    ).toBe(true);
    expect(
      quoteIsOnPage("ovojnica nosi oznako „NE ODPIRAJ — VLOGA“", 1, pages),
    ).toBe(true);
    expect(
      quoteIsOnPage("ovojnica nosi oznako NE ODPIRAJ VLOGA in naziv", 1, pages),
    ).toBe(true);
  });

  it("takes words left out with an ellipsis, when every part is on the page in order", () => {
    expect(
      quoteIsOnPage(
        "Mora biti ustanovljen vsaj dve (2) leti … Pogoj ne velja za podružnice.",
        1,
        pages,
      ),
    ).toBe(true);
    expect(
      quoteIsOnPage(
        "Mora biti ustanovljen vsaj dve (2) leti ... pred dnem oddaje vloge",
        1,
        pages,
      ),
    ).toBe(true);
    // The parts in the wrong order, a part that isn't there, or parts too short to prove anything.
    expect(
      quoteIsOnPage(
        "Pogoj ne velja za podružnice … Mora biti ustanovljen vsaj dve",
        1,
        pages,
      ),
    ).toBe(false);
    expect(
      quoteIsOnPage(
        "Mora biti ustanovljen vsaj dve (2) leti … Pogoj velja tudi za podružnice",
        1,
        pages,
      ),
    ).toBe(false);
    expect(quoteIsOnPage("Je … in", 1, pages)).toBe(false);
    expect(quoteIsOnPage("…", 1, pages)).toBe(false);
  });

  it("ignores the full stop, comma, semicolon or colon a quote starts or ends with", () => {
    const list = [
      "The fund pays: - large companies: up to 25% of eligible costs, - medium-sized companies: up to 35% of eligible costs, - micro and small companies: up to 45% of eligible costs.",
    ];
    // A model ends a line it cuts from a list with a full stop, or starts one with the list's colon.
    expect(
      quoteIsOnPage("large companies: up to 25% of eligible costs.", 1, list),
    ).toBe(true);
    expect(quoteIsOnPage(": up to 35% of eligible costs", 1, list)).toBe(true);
    expect(
      quoteIsOnPage("micro and small companies: up to 45%;", 1, list),
    ).toBe(true);
    // Inside the quote it still counts, and so does every number.
    expect(quoteIsOnPage("up to 25%. of eligible", 1, list)).toBe(false);
    expect(
      quoteIsOnPage("large companies: up to 20% of eligible costs.", 1, list),
    ).toBe(false);
    expect(quoteIsOnPage(".,;:", 1, list)).toBe(false);
  });

  it("still refuses a different letter, a different number or words that aren't there", () => {
    expect(quoteIsOnPage("zaposluje najmanj tri (3) osebe", 1, pages)).toBe(
      true,
    );
    expect(quoteIsOnPage("zaposluje najmanj pet (5) osebe", 1, pages)).toBe(
      false,
    );
    expect(quoteIsOnPage("Visina sofinanciranja", 1, pages)).toBe(false);
    expect(quoteIsOnPage("do 3.000.000,00 EUR na projekt", 1, pages)).toBe(
      false,
    );
    expect(
      quoteIsOnPage("vloga mora biti oddana do 1. 5. 2027", 1, pages),
    ).toBe(false);
    expect(quoteIsOnPage("[5]", 1, pages)).toBe(false);
    expect(quoteIsOnPage("« »", 1, pages)).toBe(false);
  });

  it("finds words that run on from a page onto the next, on the page they start on", () => {
    const split = [
      "Prijavitelj mora predložiti izjavo o",
      "krepitvi podnebne odpornosti in načrt porabe sredstev.",
    ];
    const words = "predložiti izjavo o krepitvi podnebne odpornosti";
    expect(quoteIsOnPage(words, 1, split)).toBe(true);
    expect(quoteIsOnPage(words, null, split)).toBe(true);
    expect(quoteIsOnPage(words, 2, split)).toBe(false);
    expect(quoteIsOnPage("načrt porabe sredstev", 1, split)).toBe(false);
    expect(quoteIsOnPage("načrt porabe sredstev", 2, split)).toBe(true);
  });
});
