import { describe, expect, it } from "vitest";
import {
  installedFingerprint,
  outdatedWorkflows,
  PIECES,
  PLAN_VARIABLE,
  planFingerprint,
  rebuildActions,
  repinActions,
  WORKFLOWS,
  type PlannedWorkflow,
} from "../workflows.js";

const AT = "2026-12-18T10:00:00.000Z";
const step = (id: string, pieceName: string, pieceVersion: string) => ({
  id,
  pieceName,
  pieceVersion,
});

describe("moving workflows onto the grants piece the server holds", () => {
  it("updates every old grants step and publishes again", () => {
    const steps = [
      step("a", PIECES.grants, "0.0.1"),
      step("b", PIECES.core, "0.0.1"),
      step("c", PIECES.grants, "0.0.2"),
    ];
    expect(
      repinActions({ steps, published: { steps } }, { grants: "0.0.2" }, AT),
    ).toEqual([
      { type: "UPDATE_STEP", input: { id: "a", pieceVersion: "0.0.2" } },
      { type: "PUBLISH_WORKFLOW", input: { publishedAt: AT } },
    ]);
  });

  it("does nothing when every step already names the version", () => {
    const steps = [step("a", PIECES.grants, "0.0.2")];
    expect(
      repinActions({ steps, published: { steps } }, { grants: "0.0.2" }, AT),
    ).toEqual([]);
    expect(repinActions({}, { grants: "0.0.2" }, AT)).toEqual([]);
  });

  it("publishes again when only the published snapshot is old", () => {
    expect(
      repinActions(
        {
          steps: [step("a", PIECES.grants, "0.0.2")],
          published: { steps: [step("a", PIECES.grants, "0.0.1")] },
        },
        { grants: "0.0.2" },
        AT,
      ),
    ).toEqual([{ type: "PUBLISH_WORKFLOW", input: { publishedAt: AT } }]);
  });

  it("leaves an unpublished draft unpublished", () => {
    expect(
      repinActions(
        { steps: [step("a", PIECES.grants, "0.0.1")], published: null },
        { grants: "0.0.2" },
        AT,
      ),
    ).toEqual([
      { type: "UPDATE_STEP", input: { id: "a", pieceVersion: "0.0.2" } },
    ]);
  });
});

describe("moving the platform's pieces and publishing as the publisher", () => {
  const SERVER = { grants: "0.0.6", core: "6.3.0", reactor: "6.3.0" };
  const trigger = {
    id: "t",
    pieceName: PIECES.reactor,
    pieceVersion: "6.3.0-dev.27",
    triggerName: "document-event",
    config: { drive: "grants" },
    connectionId: null,
    reactorConnectionId: "conn-reactor",
    propertySettings: [{ prop: "drive", mode: "MANUAL", schema: null }],
  };

  it("moves old core and reactor blocks too, and sets the trigger again as it was", () => {
    const steps = [
      step("a", PIECES.grants, "0.0.6"),
      step("b", PIECES.core, "6.3.0-dev.27"),
      step("c", PIECES.smtp, "0.6.0"),
    ];
    expect(
      repinActions(
        { trigger, steps, published: { trigger, steps } },
        SERVER,
        AT,
      ),
    ).toEqual([
      { type: "UPDATE_STEP", input: { id: "b", pieceVersion: "6.3.0" } },
      {
        type: "SET_TRIGGER",
        input: {
          id: "t",
          pieceName: PIECES.reactor,
          pieceVersion: "6.3.0",
          triggerName: "document-event",
          config: { drive: "grants" },
          reactorConnectionId: "conn-reactor",
          propertySettings: [{ prop: "drive", mode: "MANUAL" }],
        },
      },
      { type: "PUBLISH_WORKFLOW", input: { publishedAt: AT } },
    ]);
  });

  it("keeps a trigger's connection and a setting's schema", () => {
    const withSchema = {
      ...trigger,
      connectionId: "conn-grants",
      propertySettings: [{ prop: "drive", mode: "DYNAMIC", schema: { a: 1 } }],
    };
    const [set] = repinActions({ trigger: withSchema }, SERVER, AT);
    expect(set.input).toMatchObject({
      connectionId: "conn-grants",
      propertySettings: [{ prop: "drive", mode: "DYNAMIC", schema: { a: 1 } }],
    });
    expect(
      repinActions(
        { trigger: { ...trigger, propertySettings: null } },
        SERVER,
        AT,
      )[0]?.input.propertySettings,
    ).toEqual([]);
  });

  it("leaves a trigger it can't set whole, and blocks that name no version", () => {
    expect(
      repinActions(
        {
          trigger: { ...trigger, triggerName: null },
          steps: [{ id: "a", pieceName: PIECES.core }],
        },
        SERVER,
        AT,
      ),
    ).toEqual([]);
    expect(
      repinActions({ trigger: { ...trigger, config: null } }, SERVER, AT),
    ).toEqual([]);
  });

  it("publishes again on request, though nothing moved", () => {
    const steps = [step("a", PIECES.grants, "0.0.6")];
    expect(
      repinActions({ steps, published: { steps } }, SERVER, AT, {
        publishAgain: true,
      }),
    ).toEqual([{ type: "PUBLISH_WORKFLOW", input: { publishedAt: AT } }]);
    expect(
      repinActions({ steps, published: null }, SERVER, AT, {
        publishAgain: true,
      }),
    ).toEqual([]);
  });

  it("publishes again when only the published trigger is old", () => {
    const fresh = { ...trigger, pieceVersion: "6.3.0" };
    expect(
      repinActions({ trigger: fresh, published: { trigger } }, SERVER, AT),
    ).toEqual([{ type: "PUBLISH_WORKFLOW", input: { publishedAt: AT } }]);
  });
});

describe("finding workflows that run another version", () => {
  const on = (name: string, version: string, status = "ENABLED") => ({
    name,
    status,
    steps: [{ pieceName: PIECES.grants, pieceVersion: "0.0.9" }],
    published: {
      steps: [
        { pieceName: PIECES.core, pieceVersion: "6.3.0" },
        { pieceName: PIECES.grants, pieceVersion: version },
      ],
    },
  });

  it("names the switched-on ones whose published grants steps pin another version", () => {
    expect(
      outdatedWorkflows(
        [
          on("Grants: draft", "0.0.1"),
          on("Grants: review", "0.0.2"),
          on("Grants: watch", "0.0.0"),
          on("Grants: remind", "0.0.1", "DISABLED"),
        ],
        "0.0.2",
      ),
    ).toEqual({
      names: ["Grants: draft", "Grants: watch"],
      pinned: ["0.0.0", "0.0.1"],
    });
  });

  it("reads the draft when nothing is published, and finds nothing when all match", () => {
    expect(
      outdatedWorkflows(
        [
          {
            name: "Grants: draft",
            status: "ENABLED",
            steps: [{ pieceName: PIECES.grants, pieceVersion: "0.0.1" }],
          },
        ],
        "0.0.2",
      ).names,
    ).toEqual(["Grants: draft"]);
    expect(outdatedWorkflows([on("Grants: draft", "0.0.2")], "0.0.2")).toEqual({
      names: [],
      pinned: [],
    });
  });
});

const plan = (key: string) => {
  const found = WORKFLOWS.find((each) => each.key === key);
  if (found === undefined) throw new Error(`No workflow ${key}.`);
  return found;
};

describe("the fingerprint of a plan", () => {
  const morning = plan("morning");
  const same = planFingerprint(morning);

  it("changes with a step, an edge, a step's setting or the policy", () => {
    const changed: PlannedWorkflow[] = [
      { ...morning, steps: morning.steps.slice(0, -1) },
      { ...morning, edges: morning.edges.slice(1) },
      {
        ...morning,
        steps: morning.steps.map((step) =>
          step.key === "source"
            ? {
                ...step,
                retry: {
                  maxAttempts: 2,
                  backoff: "FIXED",
                  initialDelaySeconds: 1,
                  maxDelaySeconds: 1,
                  retryOn: [],
                },
              }
            : step,
        ),
      },
      { ...morning, policy: { ...morning.policy, runTimeoutSeconds: 60 } },
    ];
    for (const each of changed) expect(planFingerprint(each)).not.toBe(same);
  });

  it("keeps with a new name, description, step title or schedule hour", () => {
    expect(
      planFingerprint({
        ...morning,
        name: "Morning",
        description: "Another text",
        trigger: {
          ...morning.trigger,
          config: { mode: "cron", cron: "0 5 * * *", timezone: "UTC" },
        },
        steps: morning.steps.map((step) => ({ ...step, title: "Renamed" })),
      }),
    ).toBe(same);
  });

  it("tells every planned workflow apart", () => {
    const all = WORKFLOWS.map(planFingerprint);
    expect(new Set(all).size).toBe(all.length);
  });

  it("is read from what runs: the published workflow, else the draft", () => {
    const variable = (value: string) => [{ key: PLAN_VARIABLE, value }];
    expect(
      installedFingerprint({
        variables: variable("draft"),
        published: { variables: variable("published") },
      }),
    ).toBe("published");
    expect(installedFingerprint({ variables: variable("draft") })).toBe(
      "draft",
    );
    expect(installedFingerprint({ published: { variables: [] } })).toBeNull();
    expect(installedFingerprint({})).toBeNull();
  });
});

describe("rebuilding a workflow on the current plan", () => {
  let counter = 0;
  const options = (exists: (id: string) => boolean = () => true) => {
    counter = 0;
    return {
      versions: {
        grants: "0.0.2",
        core: "6.3.0",
        reactor: "6.3.0",
        smtp: "0.6.0",
      },
      connectionId: "conn-grants",
      reactorConnectionId: "conn-reactor",
      mailConnectionId: "conn-mail",
      publishedAt: AT,
      newId: () => `new-${++counter}`,
      exists,
    };
  };
  /** A remind workflow from before: no note step, no retry, no fingerprint. */
  const installed = () => ({
    trigger: {
      id: "trigger-1",
      pieceName: PIECES.core,
      triggerName: "schedule",
      config: { mode: "cron", cron: "0 9 * * 1-5", timezone: "Europe/Berlin" },
    },
    steps: [
      {
        id: "old-remind",
        key: "remind",
        connectionId: "conn-own-grants",
        reactorConnectionId: "conn-reactor",
      },
      { id: "old-loop", key: "eachMail" },
      { id: "old-send", key: "send", connectionId: "conn-deleted" },
    ],
    variables: [{ id: "var-1", key: "team", value: "kept" }],
    published: { variables: [] },
  });

  it("replaces the steps and edges, sets the plan's settings, then publishes", () => {
    const remind = plan("remind");
    const { draft, publish } = rebuildActions(
      installed(),
      remind,
      options((id) => id !== "conn-deleted"),
    );
    expect(draft.slice(0, 3)).toEqual(
      ["old-remind", "old-loop", "old-send"].map((id) => ({
        type: "REMOVE_STEP",
        input: { id },
      })),
    );
    const types = draft.map((each) => each.type);
    expect(types.slice(3)).toEqual([
      "SET_TRIGGER",
      ...remind.steps.map(() => "ADD_STEP"),
      ...remind.edges.map(() => "ADD_EDGE"),
      "SET_POLICY",
      "SET_VARIABLE",
    ]);
    // Name, description and status are the admin's: no operation touches them.
    expect(types).not.toContain("SET_WORKFLOW_NAME");
    expect(types).not.toContain("SET_WORKFLOW_DESCRIPTION");
    expect(types).not.toContain("SET_WORKFLOW_STATUS");
    expect(publish).toEqual([
      { type: "PUBLISH_WORKFLOW", input: { publishedAt: AT } },
    ]);

    const input = (type: string, key?: string) =>
      draft.find(
        (each) =>
          each.type === type && (key === undefined || each.input.key === key),
      )?.input;
    // The trigger keeps its id and the admin's hour.
    expect(input("SET_TRIGGER")).toMatchObject({
      id: "trigger-1",
      config: { mode: "cron", cron: "0 9 * * 1-5", timezone: "Europe/Berlin" },
    });
    // A step keeps a connection that still exists, and gets the seed's for one deleted.
    expect(input("ADD_STEP", "remind")).toMatchObject({
      connectionId: "conn-own-grants",
      reactorConnectionId: "conn-reactor",
      pieceVersion: "0.0.2",
    });
    expect(input("ADD_STEP", "send")).toMatchObject({
      connectionId: "conn-mail",
      retry: { maxAttempts: 3 },
    });
    expect(input("ADD_STEP", "sendFailed")).toMatchObject({
      pieceName: PIECES.core,
      actionName: "assert",
    });
    expect(input("ADD_STEP", "sendFailed")).not.toHaveProperty("connectionId");
    expect(input("SET_VARIABLE")).toMatchObject({
      key: PLAN_VARIABLE,
      value: planFingerprint(remind),
    });
  });

  it("updates the fingerprint it set before, and wires edges between the new steps", () => {
    const state = {
      ...installed(),
      variables: [{ id: "var-plan", key: PLAN_VARIABLE, value: "plan-old" }],
    };
    const { draft } = rebuildActions(state, plan("remind"), options());
    expect(draft.find((each) => each.type === "SET_VARIABLE")?.input.id).toBe(
      "var-plan",
    );
    const stepIds = new Set(
      draft
        .filter((each) => each.type === "ADD_STEP")
        .map((each) => each.input.id),
    );
    for (const edge of draft.filter((each) => each.type === "ADD_EDGE")) {
      expect(
        edge.input.from === "trigger-1" || stepIds.has(edge.input.from),
      ).toBe(true);
      expect(stepIds.has(edge.input.to)).toBe(true);
    }
  });

  it("takes the plan's trigger when the workflow's is another kind, and leaves an unpublished draft unpublished", () => {
    const { draft, publish } = rebuildActions(
      {
        trigger: {
          id: "trigger-9",
          pieceName: PIECES.reactor,
          triggerName: "document-event",
          config: { documentType: "x", actionType: "Y" },
        },
        steps: [],
        published: null,
      },
      plan("morning"),
      options(),
    );
    expect(draft[0]).toMatchObject({
      type: "SET_TRIGGER",
      input: {
        id: "trigger-9",
        pieceName: PIECES.core,
        config: plan("morning").trigger.config,
      },
    });
    expect(publish).toEqual([]);
  });
});
