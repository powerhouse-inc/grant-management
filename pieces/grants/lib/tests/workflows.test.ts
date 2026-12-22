import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { grants } from "../../index.js";
import { TYPES } from "../documents.js";
import { REFRESH_WRITES } from "../jobs/refresh-application.js";
import {
  PIECES,
  PLAN_VARIABLE,
  WORKFLOWS,
  planFingerprint,
  replacedWorkflows,
  retiredWorkflows,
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
  it("only introduces workflows in a released or current piece version", () => {
    const { version } = JSON.parse(
      readFileSync(
        new URL("../../../../package.json", import.meta.url),
        "utf8",
      ),
    ) as { version: string };
    for (const { key, since } of WORKFLOWS) {
      if (!since) continue;
      expect(since, key).toMatch(/^\d+\.\d+\.\d+$/);
      expect(
        since.localeCompare(version, "en", { numeric: true }),
        key,
      ).toBeLessThanOrEqual(0);
    }
  });

  it("has one for each start of a job", () => {
    expect(WORKFLOWS.map((each) => each.key)).toEqual([
      "find-facts",
      "company-profile",
      "read-evidence",
      "morning",
      "read-call-on-request",
      "read-call-on-file",
      "refresh-on-call",
      "refresh-on-request",
      "match-on-call",
      "match-on-request",
      "match-on-reading",
      "draft",
      "review",
      "write-back",
      "remind",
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
        "company-profile",
        TYPES.company,
        "REQUEST_PROFILE",
        "company-profile",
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
        "match-on-call",
        TYPES.application,
        "SET_CALL",
        "match",
        { applicationId: "{{trigger.payload.documentId}}" },
      ],
      [
        "match-on-request",
        TYPES.application,
        "REQUEST_MATCH",
        "match",
        { applicationId: "{{trigger.payload.documentId}}" },
      ],
      [
        "match-on-reading",
        TYPES.call,
        "RECORD_READING",
        "waiting-for-reading",
        { callId: "{{trigger.payload.documentId}}" },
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
      [
        "write-back",
        TYPES.application,
        "APPROVE_WRITE_BACK",
        "write-back",
        { applicationId: "{{trigger.payload.documentId}}" },
      ],
    ]);
  });

  it("runs the scheduled jobs in one morning workflow, and Remind at the hour its mail should arrive", () => {
    const daily = WORKFLOWS.filter((each) => each.trigger.name === "schedule");
    expect(
      daily.map((each) => [
        each.key,
        each.trigger.config.cron,
        each.trigger.config.timezone,
      ]),
    ).toEqual([
      ["morning", "0 7 * * *", "Europe/Berlin"],
      ["remind", "30 8 * * *", "Europe/Berlin"],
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
      [
        "sendFailed",
        "core",
        "assert",
        {
          value: "{{steps.eachMail.output.item.to}}: {{steps.send.error}}",
          allowEmpty: true,
        },
      ],
    ]);
    expect(remind.edges).toEqual([
      { from: "trigger", to: "remind", port: "next" },
      { from: "remind", to: "eachMail", port: "next" },
      { from: "eachMail", to: "send", port: "each" },
      // A mail that can't be sent ends its own turn of the loop, not the run.
      { from: "send", to: "sendFailed", port: "error" },
    ]);
    // A busy mail server gets two more tries.
    expect(remind.steps.find((step) => step.key === "send")?.retry).toEqual({
      maxAttempts: 3,
      backoff: "EXPONENTIAL",
      initialDelaySeconds: 30,
      maxDelaySeconds: 120,
      retryOn: [],
    });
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

  it("runs the morning's jobs one after another, one step per source, and goes on past a failed job", () => {
    const morning = byKey("morning");
    expect(
      morning.steps.map((step) => [
        step.key,
        step.piece,
        step.name,
        step.config,
      ]),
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
      [
        "sourceFailed",
        "core",
        "assert",
        {
          value: "{{steps.eachSource.output.item}}: {{steps.source.error}}",
          allowEmpty: true,
        },
      ],
      ["openCalls", "grants", "watch-open-calls", {}],
      ["translate", "grants", "translate", {}],
      ["suggest", "grants", "suggest", {}],
      ["results", "grants", "results", {}],
      ["cleanUp", "grants", "clean-up", {}],
    ]);
    const ofPort = (port: string) =>
      morning.edges
        .filter((edge) => edge.port === port)
        .map((edge) => `${edge.from}>${edge.to}`);
    expect(ofPort("next")).toEqual([
      "trigger>sources",
      "sources>eachSource",
      "eachSource>openCalls",
      "openCalls>translate",
      "translate>suggest",
      "suggest>results",
      "results>cleanUp",
    ]);
    expect(ofPort("each")).toEqual(["eachSource>source"]);
    // Each job's failure leads to the job that follows it, and a source's
    // failure to the note that ends its turn of the loop.
    expect(ofPort("error")).toEqual([
      "sources>openCalls",
      "source>sourceFailed",
      "eachSource>openCalls",
      "openCalls>translate",
      "translate>suggest",
      "suggest>results",
      "results>cleanUp",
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
        for (const [key, prop] of Object.entries(
          action.props as Record<string, { required: boolean }>,
        )) {
          if (prop.required) expect(step.config).toHaveProperty(key);
        }
        for (const key of Object.keys(step.config))
          expect(action.props).toHaveProperty(key);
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
        type: "SET_VARIABLE",
        input: {
          id: "id-4",
          key: PLAN_VARIABLE,
          value: planFingerprint(byKey("find-facts")),
          description: expect.stringContaining("plan") as string,
        },
      },
      {
        type: "PUBLISH_WORKFLOW",
        input: { publishedAt: "2027-03-01T06:00:00.000Z" },
      },
      { type: "SET_WORKFLOW_STATUS", input: { status: "ENABLED" } },
    ]);
  });

  it("gives a core block no connection, and wires the morning's loop and error edges", () => {
    const actions = workflowActions(byKey("morning"), options());
    const trigger = actions.find((each) => each.type === "SET_TRIGGER")?.input;
    expect(trigger).toEqual({
      id: "id-1",
      triggerName: "schedule",
      pieceName: PIECES.core,
      pieceVersion: "6.3.0",
      config: { mode: "cron", cron: "0 7 * * *", timezone: "Europe/Berlin" },
    });
    const loop = actions.find((each) => each.input.key === "eachSource")?.input;
    expect(loop).not.toHaveProperty("connectionId");
    expect(loop).not.toHaveProperty("reactorConnectionId");
    // Steps are id-2 (sources) to id-10 (cleanUp); id-5 notes a failed source.
    expect(
      actions
        .filter((each) => each.type === "ADD_EDGE")
        .map((each) => [each.input.from, each.input.to, each.input.port]),
    ).toEqual([
      ["id-1", "id-2", "next"],
      ["id-2", "id-3", "next"],
      ["id-3", "id-4", "each"],
      ["id-3", "id-6", "next"],
      ["id-6", "id-7", "next"],
      ["id-7", "id-8", "next"],
      ["id-8", "id-9", "next"],
      ["id-9", "id-10", "next"],
      ["id-2", "id-6", "error"],
      ["id-4", "id-5", "error"],
      ["id-3", "id-6", "error"],
      ["id-6", "id-7", "error"],
      ["id-7", "id-8", "error"],
      ["id-8", "id-9", "error"],
      ["id-9", "id-10", "error"],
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

describe("the workflows the morning one replaced", () => {
  const schedule = { mode: "cron", cron: "0 6 * * *" };
  const job = (actionName: string) => ({
    pieceName: PIECES.grants,
    actionName,
  });
  const morningFound = (status: string) => ({
    id: "morning",
    name: "Grants: morning",
    status,
    trigger: { config: { mode: "cron", cron: "0 7 * * *" } },
    steps: byKey("morning").steps.map((step) =>
      step.piece === "grants"
        ? job(step.name)
        : { pieceName: PIECES.core, actionName: step.name },
    ),
  });
  const old = [
    {
      id: "w",
      name: "Grants: watch",
      status: "ENABLED",
      trigger: { config: schedule },
      steps: [
        job("watch-sources"),
        { pieceName: PIECES.core, actionName: "loop" },
        job("watch-source"),
        job("watch-open-calls"),
      ],
    },
    {
      id: "s",
      name: "Renamed suggest",
      status: "ENABLED",
      trigger: { config: schedule },
      steps: [job("suggest")],
    },
    {
      id: "r",
      name: "Grants: results",
      status: "DISABLED",
      trigger: { config: schedule },
      steps: [job("results")],
    },
    {
      id: "c",
      name: "Grants: clean up",
      status: "ENABLED",
      trigger: { config: schedule },
      steps: [job("clean-up")],
    },
    {
      id: "keep",
      name: "Grants: remind",
      status: "ENABLED",
      trigger: { config: schedule },
      steps: [job("remind")],
    },
    {
      id: "draft",
      name: "Grants: draft",
      status: "ENABLED",
      trigger: { config: { actionType: "REQUEST_DRAFT" } },
      steps: [job("draft")],
    },
  ];

  it("names the old schedule workflows once a switched-on morning runs their jobs", () => {
    expect(
      retiredWorkflows([...old, morningFound("ENABLED")]).map(
        (each) => each.id,
      ),
    ).toEqual(["w", "s", "r", "c"]);
  });

  it("names none while the morning workflow is off, so the old ones keep doing the work", () => {
    expect(retiredWorkflows([...old, morningFound("DISABLED")])).toEqual([]);
    // Which are the old ones doesn't hang on the morning workflow.
    expect(replacedWorkflows(old).map((each) => each.id)).toEqual([
      "w",
      "s",
      "r",
      "c",
    ]);
  });

  it("names none while there is no morning workflow, so the jobs keep running", () => {
    expect(retiredWorkflows(old)).toEqual([]);
  });
});
