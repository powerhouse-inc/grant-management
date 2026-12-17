import { describe, expect, it } from "vitest";
import { NoBrief, WrongStage } from "../errors.js";
import {
  actions,
  bob,
  brief,
  considering,
  noGo,
  people,
  preparing,
  refused,
  run,
  submitted,
} from "./fixtures.js";

describe("Grant Application v1 brief", () => {
  it("stores the brief unconfirmed, while considering or preparing", () => {
    for (const document of [considering(), preparing()]) {
      const written = run(document, bob(actions.setBrief(brief)));
      expect(written.state.global.brief).toStrictEqual({
        ...brief,
        months: null,
        cost: null,
        copiedFrom: null,
        confirmedBy: null,
      });
    }
  });

  it("keeps the length, the cost and where the brief was copied from", () => {
    const full = {
      ...brief,
      months: 18,
      cost: 120000,
      copiedFrom: "application-0",
    };
    const document = run(preparing(), bob(actions.setBrief(full)));
    expect(document.state.global.brief).toStrictEqual({
      ...full,
      confirmedBy: null,
    });
  });

  it("records who confirmed it, and empties that on any change", () => {
    const confirmed = run(
      preparing(),
      bob(actions.setBrief(brief)),
      bob(actions.confirmBrief()),
    );
    expect(confirmed.state.global.brief?.confirmedBy).toBe(people[1].address);
    const changed = run(
      confirmed,
      bob(actions.setBrief({ ...brief, work: "Other work." })),
    );
    expect(changed.state.global.brief?.confirmedBy).toBeNull();
    expect(changed.state.global.brief?.work).toBe("Other work.");
  });

  it("has nothing to confirm before a brief is written", () => {
    refused(preparing(), bob(actions.confirmBrief()), NoBrief);
  });

  it("does not change after a no-go or a submission", () => {
    for (const document of [noGo(), submitted()]) {
      refused(document, bob(actions.setBrief(brief)), WrongStage);
    }
  });
});
