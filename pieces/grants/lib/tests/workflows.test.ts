import { describe, expect, it } from "vitest";
import { grants } from "../../index.js";
import { TYPES } from "../documents.js";
import { REFRESH_WRITES } from "../jobs/refresh-application.js";
import {
  PIECES,
  WORKFLOWS,
  workflowActions,
  type PlannedWorkflow,
} from "../workflows.js";

let counter = 0;
const options = () => {
  counter = 0;
  return {
    versions: { grants: "0.0.1", core: "6.3.0", reactor: "6.3.0" },
    connectionId: "connection-1",
    reactorConnectionId: "reactor-connection-1",
    publishedAt: "2027-03-01T06:00:00.000Z",
    newId: () => `id-${++counter}`,
  };
};

const byKey = (key: string) => {
  const found = WORKFLOWS.find((each) => each.key === key);
  if (found === undefined) throw new Error(`No workflow ${key}.`);
  return found;
};

describe("the workflows of the jobs", () => {
  it("has one for each start of a job", () => {
    expect(WORKFLOWS.map((each) => each.key)).toEqual([
      "find-facts",
      "read-evidence",
      "watch",
      "read-call-on-request",
      "read-call-on-file",
      "suggest",
      "refresh-on-call",
      "refresh-on-request",
      "draft",
      "review",
      "results",
      "remind",
      "clean-up",
    ]);
  });

  it("starts each job on the operation the job waits for", () => {
    const starts = WORKFLOWS.filter(
      (each) => each.trigger.name === "document-event",
    ).map((each) => [
      each.key,
      each.trigger.config.documentType,
      each.trigger.config.actionType,
      each.steps[0].name,
      each.steps[0].config,
    ]);
    expect(starts).toEqual([
      [
        "find-facts",
        TYPES.company,
        "REQUEST_FACTS",
        "find-facts",
        { companyId: "{{trigger.payload.documentId}}" },
      ],
      [
        "read-evidence",
        TYPES.evidence,
        "SET_FILE_TEXT",
        "read-evidence",
        { evidenceId: "{{trigger.payload.documentId}}" },
      ],
      [
        "read-call-on-request",
        TYPES.call,
        "REQUEST_READING",
        "read-call",
        { callId: "{{trigger.payload.documentId}}" },
      ],
      [
        "read-call-on-file",
        TYPES.call,
        "SET_FILE_COPY",
        "read-call",
        { callId: "{{trigger.payload.documentId}}" },
      ],
      [
        "refresh-on-call",
        TYPES.application,
        "SET_CALL",
        "refresh-application",
        { applicationId: "{{trigger.payload.documentId}}" },
      ],
      [
        "refresh-on-request",
        TYPES.application,
        "REQUEST_REFRESH",
        "refresh-application",
        { applicationId: "{{trigger.payload.documentId}}" },
      ],
      [
        "draft",
        TYPES.application,
        "REQUEST_DRAFT",
        "draft",
        { applicationId: "{{trigger.payload.documentId}}" },
      ],
      [
        "review",
        TYPES.application,
        "REQUEST_REVIEW",
        "review",
        { applicationId: "{{trigger.payload.documentId}}" },
      ],
    ]);
  });

  it("runs the daily jobs in order, each at its own time in Central European time", () => {
    const daily = WORKFLOWS.filter((each) => each.trigger.name === "schedule");
    expect(
      daily.map((each) => [
        each.key,
        each.trigger.config.cron,
        each.trigger.config.timezone,
        each.steps[0].name,
      ]),
    ).toEqual([
      ["watch", "0 6 * * *", "Europe/Berlin", "watch-sources"],
      ["suggest", "0 7 * * *", "Europe/Berlin", "suggest"],
      ["results", "0 8 * * *", "Europe/Berlin", "results"],
      ["remind", "30 8 * * *", "Europe/Berlin", "remind"],
      ["clean-up", "0 9 * * *", "Europe/Berlin", "clean-up"],
    ]);
    for (const each of daily) {
      expect(each.trigger.piece).toBe("core");
      expect(each.trigger.config.mode).toBe("cron");
    }
  });

  it("sends Remind's mail with the mail piece, one step per mail", () => {
    const remind = byKey("remind");
    expect(
      remind.steps.map((step) => [
        step.key,
        step.piece,
        step.name,
        step.config,
      ]),
    ).toEqual([
      ["remind", "grants", "remind", {}],
      ["eachMail", "core", "loop", { items: "{{steps.remind.output.outbox}}" }],
      [
        "send",
        "smtp",
        "send-email",
        {
          from: "{{steps.eachMail.output.item.from}}",
          to: "{{steps.eachMail.output.item.to}}",
          subject: "{{steps.eachMail.output.item.subject}}",
          body_type: "plain_text",
          body: "{{steps.eachMail.output.item.body}}",
        },
      ],
    ]);
    expect(remind.edges).toEqual([
      { from: "trigger", to: "remind", port: "next" },
      { from: "remind", to: "eachMail", port: "next" },
      { from: "eachMail", to: "send", port: "each" },
    ]);
    // No other workflow reaches outside through another piece.
    expect(
      WORKFLOWS.filter((each) =>
        each.steps.some((step) => step.piece === "smtp"),
      ).map((each) => each.key),
    ).toEqual(["remind"]);
  });

  it("starts no workflow on an operation a job writes when it refreshes, so a refresh can't loop", () => {
    const starts = new Set(
      WORKFLOWS.filter((each) => each.trigger.name === "document-event").map(
        (each) =>
          `${String(each.trigger.config.documentType)} ${String(each.trigger.config.actionType)}`,
      ),
    );
    for (const [type, operations] of Object.entries(REFRESH_WRITES)) {
      for (const operation of operations) {
        expect(starts.has(`${type} ${operation}`), operation).toBe(false);
      }
    }
    // And Refresh writes nothing that isn't on its list here.
    expect(REFRESH_WRITES[TYPES.application]).not.toContain("SET_CALL");
    expect(REFRESH_WRITES[TYPES.application]).not.toContain("REQUEST_REFRESH");
  });

  it("runs Watch daily at 06:00 Central European time, one step per source", () => {
    const watch = byKey("watch");
    expect(watch.trigger).toEqual({
      piece: "core",
      name: "schedule",
      config: { mode: "cron", cron: "0 6 * * *", timezone: "Europe/Berlin" },
    });
    expect(
      watch.steps.map((step) => [step.key, step.piece, step.name, step.config]),
    ).toEqual([
      ["sources", "grants", "watch-sources", {}],
      [
        "eachSource",
        "core",
        "loop",
        { items: "{{steps.sources.output.sources}}" },
      ],
      [
        "source",
        "grants",
        "watch-source",
        { sourceId: "{{steps.eachSource.output.item}}" },
      ],
      ["openCalls", "grants", "watch-open-calls", {}],
    ]);
    expect(watch.edges).toEqual([
      { from: "trigger", to: "sources", port: "next" },
      { from: "sources", to: "eachSource", port: "next" },
      { from: "eachSource", to: "source", port: "each" },
      { from: "eachSource", to: "openCalls", port: "next" },
    ]);
  });

  it("never parks a workflow after a failed run, and reads four calls at once", () => {
    for (const workflow of WORKFLOWS) {
      expect(workflow.policy.onFailure).toBe("NOTIFY");
      expect(workflow.policy.runTimeoutSeconds).toBe(21_600);
    }
    expect(
      WORKFLOWS.map((each) => [
        each.policy.concurrency,
        each.policy.maxParallelRuns,
      ]),
    ).toEqual([
      ["QUEUE", undefined],
      ["QUEUE", undefined],
      ["QUEUE", undefined],
      ["PARALLEL", 4],
      ["PARALLEL", 4],
      ["QUEUE", undefined],
      ["QUEUE", undefined],
      ["QUEUE", undefined],
      ["QUEUE", undefined],
      ["QUEUE", undefined],
      ["QUEUE", undefined],
      ["QUEUE", undefined],
      ["QUEUE", undefined],
    ]);
  });

  it("uses only actions the piece has, and gives each the props it needs", () => {
    const actions = grants.actions();
    for (const workflow of WORKFLOWS) {
      for (const step of workflow.steps.filter(
        (each) => each.piece === "grants",
      )) {
        const action = actions[step.name];
        expect(action, step.name).toBeDefined();
        expect(Object.keys(step.config)).toEqual(
          Object.keys(action.props as object),
        );
      }
    }
  });

  it("uses step keys an expression can name without brackets", () => {
    for (const step of WORKFLOWS.flatMap((each) => each.steps)) {
      expect(step.key).toMatch(/^[A-Za-z][A-Za-z0-9]*$/);
    }
  });
});

describe("the operations that publish a workflow", () => {
  it("builds, publishes and turns on a one-step workflow, in order", () => {
    expect(workflowActions(byKey("find-facts"), options())).toEqual([
      { type: "SET_WORKFLOW_NAME", input: { name: "Grants: find facts" } },
      {
        type: "SET_WORKFLOW_DESCRIPTION",
        input: {
          description: "Looks for a company's missing facts when someone asks.",
        },
      },
      {
        type: "SET_TRIGGER",
        input: {
          id: "id-1",
          triggerName: "document-event",
          pieceName: "@powerhousedao/piece-reactor",
          pieceVersion: "6.3.0",
          config: {
            documentType: "grant-management/company",
            actionType: "REQUEST_FACTS",
          },
          reactorConnectionId: "reactor-connection-1",
        },
      },
      {
        type: "ADD_STEP",
        input: {
          id: "id-2",
          key: "job",
          name: "Grants: find facts",
          actionName: "find-facts",
          pieceName: "@powerhousedao/piece-grants",
          pieceVersion: "0.0.1",
          config: { companyId: "{{trigger.payload.documentId}}" },
          connectionId: "connection-1",
          reactorConnectionId: "reactor-connection-1",
        },
      },
      {
        type: "ADD_EDGE",
        input: { id: "id-3", from: "id-1", to: "id-2", port: "next" },
      },
      {
        type: "SET_POLICY",
        input: {
          concurrency: "QUEUE",
          onFailure: "NOTIFY",
          runTimeoutSeconds: 21_600,
        },
      },
      {
        type: "PUBLISH_WORKFLOW",
        input: { publishedAt: "2027-03-01T06:00:00.000Z" },
      },
      { type: "SET_WORKFLOW_STATUS", input: { status: "ENABLED" } },
    ]);
  });

  it("gives a core block no connection, and wires the loop of Watch", () => {
    const actions = workflowActions(byKey("watch"), options());
    const trigger = actions.find((each) => each.type === "SET_TRIGGER")?.input;
    expect(trigger).toEqual({
      id: "id-1",
      triggerName: "schedule",
      pieceName: PIECES.core,
      pieceVersion: "6.3.0",
      config: { mode: "cron", cron: "0 6 * * *", timezone: "Europe/Berlin" },
    });
    const loop = actions.find((each) => each.input.key === "eachSource")?.input;
    expect(loop).not.toHaveProperty("connectionId");
    expect(loop).not.toHaveProperty("reactorConnectionId");
    expect(
      actions
        .filter((each) => each.type === "ADD_EDGE")
        .map((each) => each.input),
    ).toEqual([
      { id: "id-6", from: "id-1", to: "id-2", port: "next" },
      { id: "id-7", from: "id-2", to: "id-3", port: "next" },
      { id: "id-8", from: "id-3", to: "id-4", port: "each" },
      { id: "id-9", from: "id-3", to: "id-5", port: "next" },
    ]);
  });

  it("sets four parallel runs for Read call", () => {
    const policy = workflowActions(byKey("read-call-on-file"), options()).find(
      (each) => each.type === "SET_POLICY",
    );
    expect(policy?.input).toEqual({
      concurrency: "PARALLEL",
      maxParallelRuns: 4,
      onFailure: "NOTIFY",
      runTimeoutSeconds: 21_600,
    });
  });

  it("gives the mail step the mail piece's own connection, and no reactor", () => {
    const actions = workflowActions(byKey("remind"), {
      ...options(),
      versions: { ...options().versions, smtp: "0.3.9" },
      mailConnectionId: "smtp-connection-1",
    });
    const send = actions.find((each) => each.input.key === "send")?.input;
    expect(send).toMatchObject({
      actionName: "send-email",
      pieceName: "@activepieces/piece-smtp",
      pieceVersion: "0.3.9",
      connectionId: "smtp-connection-1",
    });
    expect(send).not.toHaveProperty("reactorConnectionId");
    const remind = actions.find((each) => each.input.key === "remind")?.input;
    expect(remind).toMatchObject({
      connectionId: "connection-1",
      reactorConnectionId: "reactor-connection-1",
    });
  });

  it("refuses to publish Remind without the mail piece's version and connection", () => {
    expect(() => workflowActions(byKey("remind"), options())).toThrow(
      "Workflow remind sends mail, so give the mail piece's version.",
    );
    expect(() =>
      workflowActions(byKey("remind"), {
        ...options(),
        versions: { ...options().versions, smtp: "0.3.9" },
      }),
    ).toThrow(
      "Workflow remind sends mail, so give the mail piece's connection.",
    );
  });

  it("publishes every other workflow without them", () => {
    for (const workflow of WORKFLOWS.filter((each) => each.key !== "remind")) {
      expect(workflowActions(workflow, options()).at(-1)).toEqual({
        type: "SET_WORKFLOW_STATUS",
        input: { status: "ENABLED" },
      });
    }
  });

  it("refuses an edge to a step the workflow doesn't have", () => {
    const broken: PlannedWorkflow = {
      ...byKey("find-facts"),
      edges: [{ from: "trigger", to: "missing", port: "next" }],
    };
    expect(() => workflowActions(broken, options())).toThrow(
      "Workflow find-facts has no step missing.",
    );
  });
});
