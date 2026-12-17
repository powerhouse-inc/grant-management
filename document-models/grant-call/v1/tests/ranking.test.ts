import { describe, expect, it } from "vitest";
import { actions, run } from "./fixtures.js";

const fit = {
  companyId: "company-1",
  fits: true,
  score: 71,
  because: "A young company that builds a research tool.",
  callVersion: 3,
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
});
