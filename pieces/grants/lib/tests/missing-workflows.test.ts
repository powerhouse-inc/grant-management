import { describe, expect, it } from "vitest";
import {
  connectionNeeds,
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

describe("connectionNeeds", () => {
  const job = (status: string, ids: string[]): FoundWorkflow => ({
    status,
    steps: [
      {
        pieceName: PIECES.grants,
        actionName: "draft",
        connectionId: ids[0],
        reactorConnectionId: ids[1] ?? null,
      },
    ],
  });

  it("names a connection the jobs use until a check passes on it", () => {
    const needs = connectionNeeds(
      [job("ENABLED", ["grants", "reactor"])],
      [
        { id: "grants", name: "Grants", status: "ERROR", lastError: " Paste the key. " },
        { id: "reactor", name: "Documents", status: "UNCONFIGURED" },
      ],
    );
    expect(needs).toEqual([
      { name: "Documents", problem: null },
      { name: "Grants", problem: "Paste the key." },
    ]);
  });

  it("is empty once every used connection passed its check", () => {
    expect(
      connectionNeeds(
        [job("ENABLED", ["grants", "reactor"])],
        [
          { id: "grants", name: "Grants", status: "OK" },
          { id: "reactor", name: "Documents", status: "OK" },
        ],
      ),
    ).toEqual([]);
  });

  it("leaves out connections only switched-off or other workflows use", () => {
    const other: FoundWorkflow = {
      status: "ENABLED",
      steps: [{ pieceName: "@acme/piece-crm", connectionId: "crm" }],
    };
    expect(
      connectionNeeds(
        [job("DISABLED", ["grants"]), other],
        [
          { id: "grants", status: "UNCONFIGURED" },
          { id: "crm", status: "ERROR", lastError: "no" },
        ],
      ),
    ).toEqual([]);
  });

  it("falls back to the id when a connection has no name, and keeps an empty error as null", () => {
    expect(
      connectionNeeds(
        [job("ENABLED", ["conn-1"])],
        [{ id: "conn-1", name: " ", status: "ERROR", lastError: "" }],
      ),
    ).toEqual([{ name: "conn-1", problem: null }]);
  });
});
