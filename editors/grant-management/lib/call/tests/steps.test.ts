import { describe, expect, it } from "vitest";
import { callSteps } from "../steps.js";

describe("the Call screen's steps", () => {
  it("starts on checking the call", () => {
    expect(
      callSteps({
        confirmed: false,
        notJudged: 3,
        notKnown: 0,
        applies: 3,
        decided: false,
      }),
    ).toEqual({
      states: { CHECK: "CURRENT", RULES: "LATER", DECIDE: "LATER" },
      current: "CHECK",
    });
  });

  it("moves to the conditions once the reading is confirmed, and to the decision once they are judged", () => {
    expect(
      callSteps({
        confirmed: true,
        notJudged: 2,
        notKnown: 0,
        applies: 2,
        decided: false,
      }).current,
    ).toBe("RULES");
    expect(
      callSteps({
        confirmed: true,
        notJudged: 0,
        notKnown: 0,
        applies: 2,
        decided: false,
      }),
    ).toEqual({
      states: { CHECK: "DONE", RULES: "DONE", DECIDE: "CURRENT" },
      current: "DECIDE",
    });
  });

  it("never counts the conditions as checked before the reading is", () => {
    expect(
      callSteps({
        confirmed: false,
        notJudged: 0,
        notKnown: 0,
        applies: 2,
        decided: false,
      }).states.RULES,
    ).toBe("LATER");
  });

  it("keeps a person on the conditions when none were found", () => {
    expect(
      callSteps({
        confirmed: true,
        notJudged: 0,
        notKnown: 0,
        applies: 0,
        decided: false,
      }),
    ).toEqual({
      states: { CHECK: "DONE", RULES: "CURRENT", DECIDE: "LATER" },
      current: "RULES",
    });
  });

  it("keeps step 2 current while a condition is not known", () => {
    expect(
      callSteps({
        confirmed: true,
        notJudged: 0,
        notKnown: 2,
        applies: 4,
        decided: false,
      }).current,
    ).toBe("RULES");
  });

  it("is done once decided", () => {
    expect(
      callSteps({
        confirmed: false,
        notJudged: 1,
        notKnown: 0,
        applies: 1,
        decided: true,
      }),
    ).toEqual({
      states: { CHECK: "DONE", RULES: "DONE", DECIDE: "DONE" },
      current: null,
    });
  });
});
