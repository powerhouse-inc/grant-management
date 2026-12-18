import { describe, expect, it } from "vitest";
import { quoteIsOnPage } from "../../rules/quote-is-on-page.js";
import { PAGE_MOST, splitPage, splitPages } from "../split-pages.js";

/** An invented paragraph of a call in a Slovenian-like language, about 200 characters. */
const paragraph = (n: number) =>
  `${n}. Prijavitelj mora na dan oddaje vloge imeti sedež v regiji Zelena dolina in najmanj tri (3) zaposlene osebe. Pogoj velja tudi za vse konzorcijske partnerje, ki sodelujejo v projektu št. ${n}.`;

describe("splitPage", () => {
  it("leaves a short text as one page, and an empty one as an empty page", () => {
    expect(splitPage("Kratko besedilo.")).toStrictEqual(["Kratko besedilo."]);
    expect(splitPage("")).toStrictEqual([""]);
    expect(splitPages(["", "Druga stran"])).toStrictEqual(["", "Druga stran"]);
  });

  it("cuts a long text at paragraph breaks into pages no longer than the most", () => {
    const text = Array.from({ length: 120 }, (_, n) => paragraph(n + 1)).join(
      "\n\n",
    );
    const pages = splitPage(text);
    expect(pages.length).toBeGreaterThan(4);
    for (const page of pages) {
      expect(page.length).toBeLessThanOrEqual(PAGE_MOST);
      // Every page starts with a paragraph and ends with its full stop.
      expect(page).toMatch(/^\d+\. Prijavitelj/);
      expect(page.endsWith(".")).toBe(true);
    }
    // Nothing is lost or added but the breaks at a cut.
    expect(pages.join("\n\n")).toBe(text);
    expect(
      quoteIsOnPage(
        "najmanj tri (3) zaposlene osebe. Pogoj velja tudi za vse konzorcijske partnerje, ki sodelujejo v projektu št. 77.",
        pages.findIndex((page) => page.includes("projektu št. 77.")) + 1,
        pages,
      ),
    ).toBe(true);
  });

  it("cuts at a line break, a sentence or a space when a paragraph is too long", () => {
    const lines = Array.from({ length: 60 }, (_, n) => paragraph(n)).join("\n");
    const byLine = splitPage(lines, 1_000);
    expect(byLine.every((page) => page.length <= 1_000)).toBe(true);
    expect(byLine.join("\n")).toBe(lines);

    const sentences = Array.from({ length: 60 }, (_, n) => paragraph(n)).join(
      " ",
    );
    const bySentence = splitPage(sentences, 1_000);
    expect(bySentence.every((page) => /[.]$/.test(page))).toBe(true);
    expect(bySentence.join(" ")).toBe(sentences);

    const words = "čšž ".repeat(600).trim();
    const byWord = splitPage(words, 1_000);
    expect(byWord.every((page) => page.length <= 1_000)).toBe(true);
    expect(byWord.every((page) => /^čšž( čšž)*$/.test(page))).toBe(true);
  });

  it("cuts a run without any space, and never inside one character", () => {
    const run = "a".repeat(999) + "😀" + "b".repeat(1_500);
    const pages = splitPage(run, 1_000);
    expect(pages.join("")).toBe(run);
    expect(pages.every((page) => page.length <= 1_000)).toBe(true);
    expect(pages[0]).toBe("a".repeat(999));
  });
});
