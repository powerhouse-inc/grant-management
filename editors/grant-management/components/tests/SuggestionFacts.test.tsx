import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { SuggestionFacts } from "../../lib/now/suggestion.js";
import { CallFacts, LastNoGo } from "../now/SuggestionFacts.js";

const NOW = "2026-12-18T10:00:00.000Z";
const FACTS: SuggestionFacts = {
  cutOff: {
    id: "d1",
    at: "2027-02-01T16:00:00.000Z",
    timeKnown: true,
    timeZone: "Europe/Brussels",
  },
  rolling: false,
  amount: "Up to €200,000",
  lastNo: {
    reason: "Too little time to build a consortium",
    at: "2025-10-02T09:00:00.000Z",
    callTitle: "Harbour Fund call 2025",
  },
};
const text = (html: string) =>
  html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("what a suggestion card shows besides its reason", () => {
  it("shows last time's no first, in our words", () => {
    expect(text(renderToStaticMarkup(<LastNoGo facts={FACTS} />))).toContain(
      "Last time, on 2 Oct 2025, we said no: “Too little time to build a consortium”",
    );
    expect(
      renderToStaticMarkup(<LastNoGo facts={{ ...FACTS, lastNo: null }} />),
    ).toBe("");
    expect(renderToStaticMarkup(<LastNoGo facts={null} />)).toBe("");
  });

  it("shows the next deadline and the amount", () => {
    const shown = text(
      renderToStaticMarkup(<CallFacts facts={FACTS} now={NOW} />),
    );
    expect(shown).toContain("1 Feb 2027");
    expect(shown).toContain("days left");
    expect(shown).toContain("Up to €200,000");
  });

  it("says a rolling call has no deadline, and shows nothing it doesn't know", () => {
    const rolling = text(
      renderToStaticMarkup(
        <CallFacts
          facts={{ ...FACTS, cutOff: null, rolling: true, amount: null }}
          now={NOW}
        />,
      ),
    );
    expect(rolling).not.toContain("€");
    expect(rolling.trim()).not.toBe("");
    expect(
      renderToStaticMarkup(
        <CallFacts
          facts={{ ...FACTS, cutOff: null, rolling: false, amount: null }}
          now={NOW}
        />,
      ),
    ).toBe("");
    expect(renderToStaticMarkup(<CallFacts facts={null} now={NOW} />)).toBe("");
  });
});
