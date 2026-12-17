import { describe, expect, it } from "vitest";
import { QUOTE_WORDS, checkSensitivity, quotesKeptText } from "../index.js";

const kept = [
  {
    id: "kept-1",
    text: "The Quillfeather board privately wants a merger with Marnoble before spring ends",
  },
];

describe("checkSensitivity", () => {
  it("needs eight shared words", () => {
    expect(QUOTE_WORDS).toBe(8);
  });

  it("finds an eight-word quote in another letter case and punctuation", () => {
    const text =
      "Rumour: the QUILLFEATHER board, privately wants a merger with Marnoble!";
    expect(checkSensitivity(text, kept)).toEqual([
      { itemId: "kept-1", words: 9, start: 8, end: 70 },
    ]);
    expect(quotesKeptText(text, kept)).toBe(true);
  });

  it("finds a quote broken over lines", () => {
    const text =
      "the Quillfeather board\nprivately wants   a merger\nwith Marnoble";
    expect(checkSensitivity(text, kept)).toHaveLength(1);
  });

  it("does not find seven shared words", () => {
    const text = "board privately wants a merger with Marnoble";
    expect(checkSensitivity(text, kept)).toEqual([]);
    expect(quotesKeptText(text, kept)).toBe(false);
  });

  it("finds nothing in a clean text, or with nothing kept", () => {
    expect(checkSensitivity("A plain, honest sentence.", kept)).toEqual([]);
    expect(checkSensitivity(kept[0].text, [])).toEqual([]);
  });

  it("reports the longest shared run once, not each window", () => {
    const text = `x ${kept[0].text} y`;
    const found = checkSensitivity(text, kept);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ words: 12, start: 2, end: 82 });
  });

  it("names the item for each of several items, in text order", () => {
    const items = [
      { id: "a", text: "one two three four five six seven eight" },
      { id: "b", text: "alpha beta gamma delta epsilon zeta eta theta" },
    ];
    const text =
      "alpha beta gamma delta epsilon zeta eta theta then one two three four five six seven eight";
    expect(checkSensitivity(text, items).map((each) => each.itemId)).toEqual([
      "b",
      "a",
    ]);
  });

  it("finds a repeated quote at each place", () => {
    const items = [
      { id: "a", text: "one two three four five six seven eight" },
    ];
    const text =
      "one two three four five six seven eight, again one two three four five six seven eight";
    expect(checkSensitivity(text, items).map((each) => each.start)).toEqual([
      0, 47,
    ]);
  });

  it("reports one finding when a repeating item gives overlapping runs", () => {
    const items = [{ id: "a", text: "la la la la la la la la la la" }];
    expect(checkSensitivity("la la la la la la la la la la", items)).toEqual([
      { itemId: "a", words: 10, start: 0, end: 29 },
    ]);
  });

  it("treats the same letter in two encodings as the same word", () => {
    const composed = "pravočasno oddana vloga šteje samo če je žigosana danes";
    const decomposed = composed.normalize("NFD");
    expect(
      checkSensitivity(decomposed, [{ id: "a", text: composed }]),
    ).toHaveLength(1);
  });

  it("does not treat a different letter as the same word", () => {
    const text = "pravocasno oddana vloga steje samo ce je zigosana danes";
    const item = "pravočasno oddana vloga šteje samo če je žigosana danes";
    expect(checkSensitivity(text, [{ id: "a", text: item }])).toEqual([]);
  });

  it("matches a kept text shorter than eight words when all of it appears", () => {
    const items = [{ id: "a", text: "Project Larkspur" }];
    expect(
      checkSensitivity("We call it project LARKSPUR inside.", items),
    ).toEqual([{ itemId: "a", words: 2, start: 11, end: 27 }]);
    expect(checkSensitivity("The project is called Finch.", items)).toEqual([]);
  });

  it("ignores a kept item without words", () => {
    const items = [
      { id: "a", text: "" },
      { id: "b", text: null },
      { id: "c" },
      { id: "d", text: " … " },
    ];
    expect(checkSensitivity("Anything at all.", items)).toEqual([]);
  });

  it("keeps an apostrophe inside a word, straight or curly", () => {
    const items = [{ id: "a", text: "the funder's own form" }];
    expect(checkSensitivity("Fill in the funder’s own form.", items)).toEqual([
      { itemId: "a", words: 4, start: 8, end: 29 },
    ]);
  });
});
