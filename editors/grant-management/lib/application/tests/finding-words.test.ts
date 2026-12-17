import { describe, expect, it } from "vitest";
import { saidFinding } from "../finding-words.js";

describe("saidFinding", () => {
  it("says a finding from the strings file, with the call's money and our days", () => {
    expect(
      saidFinding(
        {
          check: "budget.over-max",
          text: "The request of 90.00 is over the call's maximum of 80.00.",
          params: { requested: 90, max: 80 },
        },
        "EUR",
      ),
    ).toBe("The request of €90 is over the call's maximum of €80.");
    expect(
      saidFinding({
        check: "evidence.expired",
        text: "stored",
        params: {
          file: "extract.pdf",
          expires: "2026-12-20",
          deadline: "2027-01-03",
        },
      }),
    ).toBe(
      "extract.pdf expires on 20 Dec 2026, before the deadline on 3 Jan 2027.",
    );
  });

  it("never names a personal file", () => {
    expect(
      saidFinding({
        check: "evidence.unsigned",
        text: "stored",
        params: { file: "passport-jane.pdf", personal: true },
      }),
    ).toBe("A personal file isn't signed.");
  });

  it("shows a stored finding without values as it was stored", () => {
    expect(
      saidFinding({ check: "row.missing", text: "Item 2 is missing." }),
    ).toBe("Item 2 is missing.");
  });
});
