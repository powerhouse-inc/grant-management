import { describe, expect, it } from "vitest";
import { actions, last, MONDAY, run } from "./fixtures.js";

const fit = {
  companyId: "company-1",
  fits: true,
  score: 71,
  because: "A young company that builds a research tool.",
  callVersion: 3,
  english: null,
  refined: null,
  profile: null,
};

describe("Grant Call v1 ranking", () => {
  it("keeps one fit per company", () => {
    const other = { ...fit, companyId: "company-2", fits: false, score: 0 };
    const document = run(actions.setFit(fit), actions.setFit(other));
    expect(document.state.global.fits).toStrictEqual([fit, other]);

    const ranked = { ...fit, score: 40, because: "Too old.", callVersion: 4 };
    const again = run(document, actions.setFit(ranked));
    expect(again.state.global.fits).toStrictEqual([ranked, other]);
    expect(again.state.global.version).toBe(0);
  });

  it("records whether the call's English was ranked too", () => {
    const document = run(
      actions.setFit({ ...fit, english: true, profile: "0badc0de" }),
    );
    expect(document.state.global.fits[0]).toMatchObject({
      english: true,
      profile: "0badc0de",
    });
  });

  it("keeps the call's title and summary in English, in place of an earlier translation", () => {
    const english = {
      from: "sl",
      title: "Public call for pilot lines",
      summary: "Co-financing pilot lines for small makers.",
      basis: "0badc0de",
      at: MONDAY,
    };
    const document = run(
      actions.setCallEnglish({ ...english, title: "Old", basis: "1" }),
      actions.setCallEnglish(english),
    );
    expect(document.state.global.english).toStrictEqual(english);
    expect(document.state.global.version).toBe(0);

    const already = run(
      actions.setCallEnglish({ from: "en", basis: "2", at: MONDAY }),
    );
    expect(already.state.global.english).toStrictEqual({
      from: "en",
      title: null,
      summary: null,
      basis: "2",
      at: MONDAY,
    });
  });

  it("refuses a translation without what it translates, or without a language", () => {
    for (const bad of [
      { from: "sl", basis: " ", at: MONDAY },
      { from: "Slovenian", basis: "1", at: MONDAY },
    ]) {
      const document = run(actions.setCallEnglish(bad));
      expect(last(document)?.error).toBe(
        "A translation needs the fingerprint of what it translates and a two-letter language.",
      );
      expect(document.state.global.english).toBeNull();
    }
  });
});
