import { describe, expect, it } from "vitest";
import {
  connectionNeeds,
  documentProblems,
  duplicateWorkflows,
  type FoundWorkflow,
  missingConnections,
  missingWorkflows,
  outdatedPlans,
  PIECES,
  PLAN_VARIABLE,
  planFingerprint,
  planFingerprints,
  runtimeProblems,
  withoutMail,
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
        {
          id: "grants",
          name: "Grants",
          status: "ERROR",
          lastError: " Paste the key. ",
        },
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

/** The plan as the seed builds it now: named, with ids, connections and its fingerprint. */
const current = (): (FoundWorkflow & { id: string })[] =>
  WORKFLOWS.map((plan) => ({
    id: `wf-${plan.key}`,
    name: plan.name,
    status: "ENABLED",
    trigger: { config: { ...plan.trigger.config } },
    steps: plan.steps.map((step) => ({
      pieceName: PIECES[step.piece],
      actionName: step.name,
      ...(step.piece === "core"
        ? {}
        : {
            connectionId: step.piece === "smtp" ? "conn-mail" : "conn-grants",
          }),
      ...(step.piece === "grants"
        ? { reactorConnectionId: "conn-reactor" }
        : {}),
    })),
    variables: [{ key: PLAN_VARIABLE, value: planFingerprint(plan) }],
  }));

const CONNECTIONS = ["conn-grants", "conn-reactor", "conn-mail"].map((id) => ({
  id,
  status: "OK",
}));

const oldSuggest = (status = "ENABLED"): FoundWorkflow & { id: string } => ({
  id: "wf-old-suggest",
  name: "Grants: suggest",
  status,
  trigger: { config: { mode: "cron", cron: "0 7 * * *" } },
  steps: [{ pieceName: PIECES.grants, actionName: "suggest" }],
});

describe("duplicateWorkflows", () => {
  it("finds none in the plan as the seed builds it", () => {
    expect(duplicateWorkflows(current())).toEqual([]);
  });

  it("names an old schedule workflow that runs a job the morning one runs", () => {
    expect(duplicateWorkflows([...current(), oldSuggest()])).toEqual([
      { workflows: ["Grants: morning", "Grants: suggest"], jobs: ["suggest"] },
    ]);
    // Switched off, it runs nothing.
    expect(duplicateWorkflows([...current(), oldSuggest("DISABLED")])).toEqual(
      [],
    );
  });

  it("names two copies of one workflow, and lists every job they share once", () => {
    const morning = current().find((each) => each.id === "wf-morning")!;
    const copy = { ...morning, id: "wf-copy", name: "Morning copy" };
    expect(duplicateWorkflows([...current(), copy])).toEqual([
      {
        workflows: ["Grants: morning", "Morning copy"],
        jobs: [
          "clean-up",
          "results",
          "suggest",
          "translate",
          "watch-open-calls",
          "watch-source",
          "watch-sources",
        ],
      },
    ]);
  });

  it("leaves one job on two different starts alone", () => {
    const refresh = current().filter((each) =>
      (each.steps ?? []).some(
        (step) => step.actionName === "refresh-application",
      ),
    );
    expect(refresh).toHaveLength(2);
    expect(duplicateWorkflows(refresh)).toEqual([]);
  });
});

describe("missingConnections", () => {
  it("finds none while every connection the jobs name exists", () => {
    expect(missingConnections(current(), CONNECTIONS)).toEqual([]);
  });

  it("names a deleted connection and the switched-on workflows that use it", () => {
    const found = current();
    found.push({
      ...oldSuggest("DISABLED"),
      steps: [
        {
          pieceName: PIECES.grants,
          actionName: "suggest",
          connectionId: "conn-gone",
        },
      ],
    });
    const missing = missingConnections(
      found,
      CONNECTIONS.filter((each) => each.id !== "conn-mail"),
    );
    expect(missing).toEqual([
      { id: "conn-mail", workflows: ["Grants: remind"] },
    ]);
  });

  it("reads what runs, the published workflow, before the draft", () => {
    const [first] = current();
    const found: FoundWorkflow = {
      ...first,
      published: {
        steps: [
          {
            pieceName: PIECES.grants,
            actionName: "find-facts",
            connectionId: "conn-old",
          },
        ],
      },
    };
    expect(missingConnections([found], CONNECTIONS)).toEqual([
      { id: "conn-old", workflows: [first.name ?? ""] },
    ]);
  });
});

describe("outdatedPlans", () => {
  it("finds none when each workflow carries its plan's fingerprint", () => {
    expect(outdatedPlans(current())).toEqual([]);
  });

  it("names a switched-on workflow built from an older plan, or before fingerprints", () => {
    const found = current().map((each) =>
      each.id === "wf-morning"
        ? { ...each, variables: [] }
        : each.id === "wf-remind"
          ? {
              ...each,
              published: {
                variables: [{ key: PLAN_VARIABLE, value: "plan-older" }],
              },
            }
          : each.id === "wf-draft"
            ? { ...each, status: "DISABLED", variables: [] }
            : each,
    );
    expect(outdatedPlans(found)).toEqual(["Grants: morning", "Grants: remind"]);
  });

  it("takes Remind built without mail, on a server with no mail server, as current", () => {
    const remind = WORKFLOWS.find((plan) => plan.key === "remind")!;
    const bare = withoutMail(remind);
    const found = current().map((each) =>
      each.id === "wf-remind"
        ? {
            ...each,
            steps: bare.steps.map((step) => ({
              pieceName: PIECES[step.piece],
              actionName: step.name,
            })),
            variables: [{ key: PLAN_VARIABLE, value: planFingerprint(bare) }],
          }
        : each,
    );
    expect(outdatedPlans(found)).toEqual([]);
    // Without its mail it still counts as set up: nothing is missing.
    expect(missingWorkflows(found)).toEqual([]);
  });
});

describe("withoutMail", () => {
  const remind = WORKFLOWS.find((plan) => plan.key === "remind")!;

  it("drops Remind's mail steps and every edge that reaches them", () => {
    const bare = withoutMail(remind);
    expect(bare.steps.map((step) => step.key)).toEqual(["remind"]);
    expect(bare.steps.some((step) => step.piece === "smtp")).toBe(false);
    expect(bare.edges).toEqual([
      { from: "trigger", to: "remind", port: "next" },
    ]);
    expect(bare.description).toContain("sends no mail");
    expect(planFingerprints(remind)).toEqual([
      planFingerprint(remind),
      planFingerprint(bare),
    ]);
  });

  it("leaves a plan that sends no mail as it is", () => {
    for (const plan of WORKFLOWS.filter((each) => each.key !== "remind")) {
      expect(withoutMail(plan)).toBe(plan);
      expect(planFingerprints(plan)).toEqual([planFingerprint(plan)]);
    }
  });
});

describe("runtimeProblems", () => {
  const quiet = { triggers: [], denials: {}, runs: {} };

  it("finds none while triggers run, access holds and runs succeed", () => {
    expect(
      runtimeProblems(current(), {
        triggers: [{ workflowId: "wf-morning", status: "ENABLED" }],
        denials: { "wf-draft": null },
        runs: {
          "wf-draft": [
            { status: "FAILED", error: "once" },
            { status: "SUCCEEDED" },
          ],
        },
      }),
    ).toEqual([]);
    expect(runtimeProblems(current(), quiet)).toEqual([]);
  });

  it("names a stopped schedule, a publisher without access and runs that all failed", () => {
    const problems = runtimeProblems(current(), {
      triggers: [
        {
          workflowId: "wf-remind",
          status: "ERROR",
          lastError: " Schedule fire failed ",
        },
        { workflowId: "wf-elsewhere", status: "ERROR", lastError: "not ours" },
      ],
      denials: { "wf-review": "The publisher may not write the drive." },
      runs: {
        "wf-draft": [
          { status: "RUNNING" },
          { status: "FAILED", error: "MODEL_FAILED" },
          { status: "CANCELLED", error: "Run deadline" },
        ],
      },
    });
    expect(problems).toEqual([
      {
        kind: "TRIGGER_FAILED",
        workflows: ["Grants: remind"],
        detail: "Schedule fire failed",
      },
      {
        kind: "ACCESS_DENIED",
        workflows: ["Grants: review"],
        detail: "The publisher may not write the drive.",
      },
      {
        kind: "RUNS_FAILING",
        workflows: ["Grants: draft"],
        detail: "MODEL_FAILED",
      },
    ]);
  });

  it("says nothing of a switched-off workflow", () => {
    const found = current().map((each) =>
      each.id === "wf-remind" ? { ...each, status: "DISABLED" } : each,
    );
    expect(
      runtimeProblems(found, {
        ...quiet,
        triggers: [{ workflowId: "wf-remind", status: "ERROR" }],
      }),
    ).toEqual([]);
  });
});

describe("documentProblems", () => {
  it("orders a deleted connection before a duplicate and an older plan, and skips connections it couldn't list", () => {
    const found = [
      ...current().map((each) =>
        each.id === "wf-find-facts" ? { ...each, variables: [] } : each,
      ),
      oldSuggest(),
    ];
    const kinds = (connections: typeof CONNECTIONS | null) =>
      documentProblems(found, connections).map((each) => each.kind);
    expect(kinds(CONNECTIONS.slice(0, 2))).toEqual([
      "CONNECTION_MISSING",
      "DUPLICATE",
      "PLAN_OUTDATED",
    ]);
    expect(kinds(null)).toEqual(["DUPLICATE", "PLAN_OUTDATED"]);
    expect(documentProblems(found, CONNECTIONS)[0]).toEqual({
      kind: "DUPLICATE",
      workflows: ["Grants: morning", "Grants: suggest"],
      detail: "suggest",
    });
  });
});
