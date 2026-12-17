import { describe, expect, it } from "vitest";
import type { GrantsRuledOut } from "../../grants-types.js";
import { reasonText, reasonTexts, type ReasonContext } from "../reasons.js";

const context: ReasonContext = {
  companyName: (id) => (id === "company-1" ? "Lumen Tools d.o.o." : null),
  callTitle: (id) => (id === "call-2" ? "Green Pilots 2027" : null),
  awardLabel: (companyId, awardId) =>
    companyId === "company-1" && awardId === "award-1"
      ? "Smart Meter Pilot (Regional Innovation Fund)"
      : null,
};

const reason = (
  kind: GrantsRuledOut["kind"],
  more: Partial<GrantsRuledOut> = {},
): GrantsRuledOut => ({
  callId: "call-1",
  companyId: "company-1",
  kind,
  conditionId: null,
  conditionNumber: null,
  group: null,
  otherCallId: null,
  otherApplicationId: null,
  awardIds: [],
  factIds: [],
  ...more,
});

describe("reasonText", () => {
  it("names the condition a company fails", () => {
    expect(
      reasonText(
        reason("FAILED_CONDITION", { conditionNumber: "3.2" }),
        context,
      ),
    ).toBe("Lumen Tools d.o.o. does not meet condition 3.2.");
  });

  it("still says a condition fails when it has no number", () => {
    expect(reasonText(reason("FAILED_CONDITION"), context)).toBe(
      "Lumen Tools d.o.o. does not meet a condition of the call.",
    );
  });

  it("names the other call of the same group, and the group", () => {
    expect(
      reasonText(
        reason("SAME_GROUP", { otherCallId: "call-2", group: "Pilots 2027" }),
        context,
      ),
    ).toBe(
      "Lumen Tools d.o.o. already applies to Green Pilots 2027, in the same group (Pilots 2027). The funder accepts only one of them.",
    );
  });

  it("says another call when the other call's title is unknown", () => {
    expect(
      reasonText(reason("SAME_GROUP", { otherCallId: "call-9" }), context),
    ).toBe(
      "Lumen Tools d.o.o. already applies to another call, which this call excludes.",
    );
    expect(reasonText(reason("SAME_GROUP"), context)).toBe(
      "Lumen Tools d.o.o. already applies to another call, which this call excludes.",
    );
  });

  it("names the past award that rules a company out", () => {
    expect(
      reasonText(
        reason("PAST_AWARD", { awardIds: ["award-1"], conditionNumber: "5" }),
        context,
      ),
    ).toBe(
      "A past award rules Lumen Tools d.o.o. out: Smart Meter Pilot (Regional Innovation Fund). See condition 5.",
    );
  });

  it("still says a past award rules it out when the award can't be found", () => {
    expect(
      reasonText(reason("PAST_AWARD", { awardIds: ["award-lost"] }), context),
    ).toBe("A past award rules Lumen Tools d.o.o. out.");
  });

  it("says a company when its name is unknown", () => {
    expect(
      reasonText(
        reason("FAILED_CONDITION", {
          companyId: "company-9",
          conditionNumber: "1",
        }),
        context,
      ),
    ).toBe("A company does not meet condition 1.");
  });
});

describe("reasonTexts", () => {
  it("gives each sentence once", () => {
    const twice = reason("FAILED_CONDITION", { conditionNumber: "3.2" });
    expect(
      reasonTexts([twice, { ...twice, conditionId: "other" }], context),
    ).toEqual(["Lumen Tools d.o.o. does not meet condition 3.2."]);
  });

  it("keeps the order of the reasons", () => {
    expect(
      reasonTexts(
        [
          reason("PAST_AWARD"),
          reason("FAILED_CONDITION", { conditionNumber: "2" }),
        ],
        context,
      ),
    ).toEqual([
      "A past award rules Lumen Tools d.o.o. out.",
      "Lumen Tools d.o.o. does not meet condition 2.",
    ]);
    expect(reasonTexts([], context)).toEqual([]);
  });
});
