import { describe, expect, it } from "vitest";
import { requirementFocus } from "../../routes.js";
import {
  AI_RULE_ANCHOR,
  DECISION_ANCHOR,
  DETAILS_ANCHOR,
  anchorOfFocus,
  requirementAnchor,
  stepOfFocus,
} from "../focus.js";

describe("where the Call screen opens on a part of it", () => {
  it("opens the step that holds the part", () => {
    expect(stepOfFocus("decision")).toBe("DECIDE");
    expect(stepOfFocus("details")).toBe("CHECK");
    expect(stepOfFocus("ai-rule")).toBe("RULES");
    expect(stepOfFocus(requirementFocus("req-3"))).toBe("RULES");
  });

  it("brings the part into view by its element's id", () => {
    expect(anchorOfFocus("decision")).toBe(DECISION_ANCHOR);
    expect(anchorOfFocus("details")).toBe(DETAILS_ANCHOR);
    expect(anchorOfFocus("ai-rule")).toBe(AI_RULE_ANCHOR);
    expect(anchorOfFocus(requirementFocus("req-3"))).toBe(
      requirementAnchor("req-3"),
    );
  });

  it("gives each requirement a card of its own", () => {
    expect(requirementAnchor("req-3")).not.toBe(requirementAnchor("req-4"));
  });
});
