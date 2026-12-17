/**
 * The workflows that run the jobs, as data. A package can't ship a
 * `powerhouse/workflow` document, so each one is written down here, and
 * `workflowActions` turns it into the operations that build, publish and
 * turn it on. `README.md` says how to send them.
 *
 * A workflow has one trigger. Read call and Refresh application each
 * start on two operations, so each has two workflows.
 */
import { TYPES } from "./documents.js";

export const PIECES = {
  grants: "@powerhousedao/piece-grants",
  core: "@powerhousedao/piece-core",
  reactor: "@powerhousedao/piece-reactor",
  /** The ready-made mail piece. It sends what Remind hands over. */
  smtp: "@activepieces/piece-smtp",
} as const;

type PieceKey = keyof typeof PIECES;

type Block = {
  piece: PieceKey;
  /** The trigger's or the action's name in its piece. */
  name: string;
  config: Record<string, unknown>;
};

export type PlannedStep = Block & {
  /** How later steps name it: `{{steps.<key>.output…}}`. */
  key: string;
  title: string;
};

export type PlannedWorkflow = {
  key: string;
  name: string;
  description: string;
  trigger: Block;
  steps: PlannedStep[];
  /** `from` is a step's key, or "trigger". */
  edges: { from: string; to: string; port: "next" | "each" }[];
  policy: {
    concurrency: "QUEUE" | "PARALLEL";
    maxParallelRuns?: number;
    onFailure: "NOTIFY";
    runTimeoutSeconds: number;
  };
};

/**
 * A failed run must not stop the trigger, which is what the default does.
 * A run's deadline counts from its firing, waiting included, so the default
 * hour would cancel runs that queue behind a busy morning.
 */
const QUEUED = {
  concurrency: "QUEUE",
  onFailure: "NOTIFY",
  runTimeoutSeconds: 6 * 3600,
} as const;

/** A workflow of one step that a document's operation starts. */
function onOperation(plan: {
  key: string;
  name: string;
  description: string;
  documentType: string;
  operation: string;
  action: string;
  prop: string;
  policy?: PlannedWorkflow["policy"];
}): PlannedWorkflow {
  return {
    key: plan.key,
    name: plan.name,
    description: plan.description,
    trigger: {
      piece: "reactor",
      name: "document-event",
      config: { documentType: plan.documentType, actionType: plan.operation },
    },
    steps: [
      {
        key: "job",
        title: plan.name,
        piece: "grants",
        name: plan.action,
        config: { [plan.prop]: "{{trigger.payload.documentId}}" },
      },
    ],
    edges: [{ from: "trigger", to: "job", port: "next" }],
    policy: plan.policy ?? QUEUED,
  };
}

/** A workflow of one step that runs every day at a time of day, Central European time. */
function daily(plan: {
  key: string;
  name: string;
  description: string;
  cron: string;
  action: string;
}): PlannedWorkflow {
  return {
    key: plan.key,
    name: plan.name,
    description: plan.description,
    trigger: {
      piece: "core",
      name: "schedule",
      config: { mode: "cron", cron: plan.cron, timezone: "Europe/Berlin" },
    },
    steps: [
      {
        key: "job",
        title: plan.name,
        piece: "grants",
        name: plan.action,
        config: {},
      },
    ],
    edges: [{ from: "trigger", to: "job", port: "next" }],
    policy: QUEUED,
  };
}

/** Four calls are read at once, so one long call doesn't hold up the rest. */
const READ_CALL_POLICY = {
  ...QUEUED,
  concurrency: "PARALLEL",
  maxParallelRuns: 4,
} as const;

export const WORKFLOWS: PlannedWorkflow[] = [
  onOperation({
    key: "find-facts",
    name: "Grants: find facts",
    description: "Looks for a company's missing facts when someone asks.",
    documentType: TYPES.company,
    operation: "REQUEST_FACTS",
    action: "find-facts",
    prop: "companyId",
  }),
  onOperation({
    key: "read-evidence",
    name: "Grants: read evidence",
    description: "Proposes a file's details once its text is there.",
    documentType: TYPES.evidence,
    operation: "SET_FILE_TEXT",
    action: "read-evidence",
    prop: "evidenceId",
  }),
  {
    key: "watch",
    name: "Grants: watch",
    description:
      "Every morning at 06:00 Central European time: reads each source as a step of its own, then has the files of calls with an open application fetched again.",
    trigger: {
      piece: "core",
      name: "schedule",
      config: { mode: "cron", cron: "0 6 * * *", timezone: "Europe/Berlin" },
    },
    steps: [
      {
        key: "sources",
        title: "List sources",
        piece: "grants",
        name: "watch-sources",
        config: {},
      },
      {
        key: "eachSource",
        title: "For each source",
        piece: "core",
        name: "loop",
        config: { items: "{{steps.sources.output.sources}}" },
      },
      {
        key: "source",
        title: "Read one source",
        piece: "grants",
        name: "watch-source",
        config: { sourceId: "{{steps.eachSource.output.item}}" },
      },
      {
        key: "openCalls",
        title: "Fetch files of open applications' calls",
        piece: "grants",
        name: "watch-open-calls",
        config: {},
      },
    ],
    edges: [
      { from: "trigger", to: "sources", port: "next" },
      { from: "sources", to: "eachSource", port: "next" },
      { from: "eachSource", to: "source", port: "each" },
      { from: "eachSource", to: "openCalls", port: "next" },
    ],
    policy: QUEUED,
  },
  onOperation({
    key: "read-call-on-request",
    name: "Grants: read call, when asked",
    description: "Reads a call when a reading is asked for.",
    documentType: TYPES.call,
    operation: "REQUEST_READING",
    action: "read-call",
    prop: "callId",
    policy: READ_CALL_POLICY,
  }),
  onOperation({
    key: "read-call-on-file",
    name: "Grants: read call, when a file arrives",
    description:
      "Reads a call once its last file has arrived or failed, if a reading is asked for.",
    documentType: TYPES.call,
    operation: "SET_FILE_COPY",
    action: "read-call",
    prop: "callId",
    policy: READ_CALL_POLICY,
  }),
  daily({
    key: "suggest",
    name: "Grants: suggest",
    description:
      "Every morning at 07:00 Central European time: ranks new and changed calls, has the ten best unread ones read, suggests applications until five wait, and refreshes every open application by code.",
    cron: "0 7 * * *",
    action: "suggest",
  }),
  onOperation({
    key: "refresh-on-call",
    name: "Grants: refresh application, when its call is set",
    description:
      "Brings a new application up to date with its call and its company.",
    documentType: TYPES.application,
    operation: "SET_CALL",
    action: "refresh-application",
    prop: "applicationId",
  }),
  onOperation({
    key: "refresh-on-request",
    name: "Grants: refresh application, when asked",
    description:
      "Brings an application up to date when a person changed the applicant, a fact, a call's item or the AI rule.",
    documentType: TYPES.application,
    operation: "REQUEST_REFRESH",
    action: "refresh-application",
    prop: "applicationId",
  }),
  onOperation({
    key: "draft",
    name: "Grants: draft",
    description: "Fills an application's open rows when a person asks.",
    documentType: TYPES.application,
    operation: "REQUEST_DRAFT",
    action: "draft",
    prop: "applicationId",
  }),
  onOperation({
    key: "review",
    name: "Grants: review",
    description:
      "Has a second model review an application's package when a person asks.",
    documentType: TYPES.application,
    operation: "REQUEST_REVIEW",
    action: "review",
    prop: "applicationId",
  }),
  daily({
    key: "results",
    name: "Grants: results",
    description:
      "Every morning at 08:00 Central European time: compares the lists of winners with our submitted applications, then keeps the closest past awards on each open call.",
    cron: "0 8 * * *",
    action: "results",
  }),
  {
    key: "remind",
    name: "Grants: remind",
    description:
      "Every morning at 08:30 Central European time: marks missed applications, then sends one mail for each company drive where something needs a person. The mail piece sends what the first step hands over.",
    trigger: {
      piece: "core",
      name: "schedule",
      config: { mode: "cron", cron: "30 8 * * *", timezone: "Europe/Berlin" },
    },
    steps: [
      {
        key: "remind",
        title: "Work out what needs a person",
        piece: "grants",
        name: "remind",
        config: {},
      },
      {
        key: "eachMail",
        title: "For each mail",
        piece: "core",
        name: "loop",
        // No mail gives an empty list, and the loop then sends nothing.
        config: { items: "{{steps.remind.output.outbox}}" },
      },
      {
        key: "send",
        title: "Send the mail",
        piece: "smtp",
        name: "send-email",
        config: {
          from: "{{steps.eachMail.output.item.from}}",
          to: "{{steps.eachMail.output.item.to}}",
          subject: "{{steps.eachMail.output.item.subject}}",
          body_type: "plain_text",
          body: "{{steps.eachMail.output.item.body}}",
        },
      },
    ],
    edges: [
      { from: "trigger", to: "remind", port: "next" },
      { from: "remind", to: "eachMail", port: "next" },
      { from: "eachMail", to: "send", port: "each" },
    ],
    policy: QUEUED,
  },
  daily({
    key: "clean-up",
    name: "Grants: clean up",
    description:
      "Every morning at 09:00 Central European time: deletes the personal files that are due and asks the server to erase them.",
    cron: "0 9 * * *",
    action: "clean-up",
  }),
];

export type PublishOptions = {
  /**
   * The version of each piece, as the reactor's `pieceActions` query reports
   * it. The mail piece's is needed only for the Remind workflow.
   */
  versions: Record<Exclude<PieceKey, "smtp">, string> & { smtp?: string };
  /** The connection document that holds the grants piece's connection. */
  connectionId: string;
  /** A reactor connection that may write. */
  reactorConnectionId: string;
  /** The connection of the mail piece: the mail server and its sign-in. Only Remind needs it. */
  mailConnectionId?: string;
  publishedAt: string;
  newId: () => string;
};

export type WorkflowAction = { type: string; input: Record<string, unknown> };

/**
 * The operations that build one workflow, publish it and turn it on, in the
 * order they must be sent to a new `powerhouse/workflow` document.
 */
export function workflowActions(
  plan: PlannedWorkflow,
  options: PublishOptions,
): WorkflowAction[] {
  const ids = new Map<string, string>([["trigger", options.newId()]]);
  for (const step of plan.steps) ids.set(step.key, options.newId());
  const idOf = (key: string) => {
    const id = ids.get(key);
    if (id === undefined) {
      throw new Error(`Workflow ${plan.key} has no step ${key}.`);
    }
    return id;
  };
  const needed = <T>(value: T | undefined, what: string): T => {
    if (value === undefined) {
      throw new Error(`Workflow ${plan.key} sends mail, so give ${what}.`);
    }
    return value;
  };
  /**
   * Our own blocks sign in to the model and write documents. The reactor's
   * read and write documents. The mail piece signs in to the mail server
   * and never touches a document.
   */
  const connections = (block: Block) => {
    if (block.piece === "core") return {};
    if (block.piece === "smtp") {
      return {
        connectionId: needed(
          options.mailConnectionId,
          "the mail piece's connection",
        ),
      };
    }
    return {
      ...(block.piece === "grants"
        ? { connectionId: options.connectionId }
        : {}),
      reactorConnectionId: options.reactorConnectionId,
    };
  };
  const block = (each: Block) => ({
    pieceName: PIECES[each.piece],
    pieceVersion:
      each.piece === "smtp"
        ? needed(options.versions.smtp, "the mail piece's version")
        : options.versions[each.piece],
    config: each.config,
    ...connections(each),
  });

  return [
    { type: "SET_WORKFLOW_NAME", input: { name: plan.name } },
    {
      type: "SET_WORKFLOW_DESCRIPTION",
      input: { description: plan.description },
    },
    {
      type: "SET_TRIGGER",
      input: {
        id: idOf("trigger"),
        triggerName: plan.trigger.name,
        ...block(plan.trigger),
      },
    },
    ...plan.steps.map((step) => ({
      type: "ADD_STEP",
      input: {
        id: idOf(step.key),
        key: step.key,
        name: step.title,
        actionName: step.name,
        ...block(step),
      },
    })),
    ...plan.edges.map((edge) => ({
      type: "ADD_EDGE",
      input: {
        id: options.newId(),
        from: idOf(edge.from),
        to: idOf(edge.to),
        port: edge.port,
      },
    })),
    { type: "SET_POLICY", input: { ...plan.policy } },
    { type: "PUBLISH_WORKFLOW", input: { publishedAt: options.publishedAt } },
    { type: "SET_WORKFLOW_STATUS", input: { status: "ENABLED" } },
  ];
}
