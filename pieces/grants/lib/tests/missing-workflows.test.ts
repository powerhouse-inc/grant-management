import { describe, expect, it } from "vitest";
import {
  type FoundWorkflow,
  missingWorkflows,
  PIECES,
  WORKFLOWS,
} from "../workflows.js";

/** The plan as the Switchboard would hold it, every workflow switched on. */
const published = (): FoundWorkflow[] =>
  WORKFLOWS.map((plan) => ({
    status: "ENABLED",
    trigger: { config: { ...plan.trigger.config } },
    steps: plan.steps.map((step) => ({
      pieceName: PIECES[step.piece],
      actionName: step.name,
    })),
  }));

describe("missingWorkflows", () => {
  it("names every planned workflow when the Switchboard has none", () => {
    expect(missingWorkflows([]).map((plan) => plan.key)).toEqual(
      WORKFLOWS.map((plan) => plan.key),
    );
  });

  it("finds nothing missing when the whole plan is switched on", () => {
    expect(missingWorkflows(published())).toEqual([]);
  });

  it("counts a switched-off workflow as missing", () => {
    const found = published();
    found[0] = { ...found[0], status: "DISABLED" };
    expect(missingWorkflows(found).map((plan) => plan.key)).toEqual([
      WORKFLOWS[0].key,
    ]);
  });

  it("still counts a workflow that was renamed or rescheduled", () => {
    const found = published().map((each) => ({
      ...each,
      trigger: {
        config: { ...each.trigger?.config, cron: "15 5 * * *" },
      },
    }));
    expect(missingWorkflows(found)).toEqual([]);
  });

  it("tells the two read-call workflows apart by what starts them", () => {
    const readCalls = WORKFLOWS.filter((plan) =>
      plan.steps.some((step) => step.name === "read-call"),
    );
    expect(readCalls.length).toBeGreaterThan(1);
    const found = published().filter(
      (each) => each.trigger?.config?.actionType !== "REQUEST_READING",
    );
    expect(missingWorkflows(found).map((plan) => plan.name)).toEqual([
      "Grants: read call, when asked",
    ]);
  });

  it("ignores another piece's steps and steps without a name", () => {
    const found = published().map((each) => ({
      ...each,
      steps: [
        ...(each.steps ?? []),
        { pieceName: "@someone/other", actionName: "read-call" },
        { pieceName: PIECES.grants, actionName: null },
      ],
    }));
    expect(missingWorkflows(found)).toEqual([]);
    expect(
      missingWorkflows(found.map((each) => ({ ...each, steps: null }))),
    ).toHaveLength(WORKFLOWS.length);
  });
});
