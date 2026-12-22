/**
 * The workflows that run the jobs, as data. A package can't ship a
 * `powerhouse/workflow` document, so each one is written down here, and
 * `workflowActions` turns it into the operations that build, publish and
 * turn it on. `README.md` says how to send them.
 *
 * A workflow has one trigger. Read call and Refresh application each
 * start on two operations. Match starts on three. The jobs that run on a
 * schedule run one after another in one morning workflow (ADR 0026); Remind
 * stays on its own, at the hour the mail should arrive.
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

/** A step's own retry, as the workflow document stores it. */
export type RetryPolicy = {
  /** Attempts, not retries: 1 is no retry. */
  maxAttempts: number;
  backoff: "FIXED" | "EXPONENTIAL";
  initialDelaySeconds: number;
  maxDelaySeconds: number;
  /** Empty: every error is tried again. */
  retryOn: string[];
};

export type PlannedStep = Block & {
  /** How later steps name it: `{{steps.<key>.output…}}`. */
  key: string;
  title: string;
  /** Overrides the action's own retry. Without it the action's applies. */
  retry?: RetryPolicy;
};

export type PlannedWorkflow = {
  key: string;
  since?: string;
  name: string;
  description: string;
  trigger: Block;
  steps: PlannedStep[];
  /** `from` is a step's key, or "trigger". */
  edges: { from: string; to: string; port: "next" | "each" | "error" }[];
  policy: {
    concurrency: "QUEUE" | "PARALLEL";
    maxParallelRuns?: number;
    onFailure: "NOTIFY";
    runTimeoutSeconds: number;
  };
  /**
   * The steps that send mail. On a server with no mail server the workflow
   * is built without them, so the rest of its work still runs (ADR 0047).
   */
  mailSteps?: readonly string[];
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
  since?: string;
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
    ...(plan.since ? { since: plan.since } : {}),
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

/** Four calls are read at once, so one long call doesn't hold up the rest. */
const READ_CALL_POLICY = {
  ...QUEUED,
  concurrency: "PARALLEL",
  maxParallelRuns: 4,
} as const;

/**
 * A step in a loop's body that a failed step's `error` edge leads to. It
 * always passes and keeps what failed in the run, so the loop goes on with
 * the next item instead of the whole run failing (ADR 0036).
 */
function noteFailure(key: string, title: string, what: string): PlannedStep {
  return {
    key,
    title,
    piece: "core",
    name: "assert",
    config: { value: what, allowEmpty: true },
  };
}

/** A mail server that is busy for a moment gets two more tries. */
const MAIL_RETRY: RetryPolicy = {
  maxAttempts: 3,
  backoff: "EXPONENTIAL",
  initialDelaySeconds: 30,
  maxDelaySeconds: 120,
  retryOn: [],
};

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
    key: "company-profile",
    since: "0.0.13",
    name: "Grants: company profile",
    description:
      "Reads what a company builds and plans in the vault when someone asks.",
    documentType: TYPES.company,
    operation: "REQUEST_PROFILE",
    action: "company-profile",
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
    key: "morning",
    name: "Grants: morning",
    description:
      "Every morning at 07:00 Central European time, one job after another: reads each source, has the files of calls with an open application fetched again, translates what isn't in English, ranks calls and suggests applications, compares the lists of winners with our submitted applications, and deletes the personal files that are due. A job or a source that fails is reported and the rest still run.",
    trigger: {
      piece: "core",
      name: "schedule",
      config: { mode: "cron", cron: "0 7 * * *", timezone: "Europe/Berlin" },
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
      noteFailure(
        "sourceFailed",
        "Note a source that couldn't be read",
        "{{steps.eachSource.output.item}}: {{steps.source.error}}",
      ),
      {
        key: "openCalls",
        title: "Fetch files of open applications' calls",
        piece: "grants",
        name: "watch-open-calls",
        config: {},
      },
      {
        key: "translate",
        title: "Translate what isn't in English",
        piece: "grants",
        name: "translate",
        config: {},
      },
      {
        key: "suggest",
        title: "Rank calls and suggest applications",
        piece: "grants",
        name: "suggest",
        config: {},
      },
      {
        key: "results",
        title: "Compare results with our submissions",
        piece: "grants",
        name: "results",
        config: {},
      },
      {
        key: "cleanUp",
        title: "Delete personal files that are due",
        piece: "grants",
        name: "clean-up",
        config: {},
      },
    ],
    edges: [
      { from: "trigger", to: "sources", port: "next" },
      { from: "sources", to: "eachSource", port: "next" },
      { from: "eachSource", to: "source", port: "each" },
      { from: "eachSource", to: "openCalls", port: "next" },
      { from: "openCalls", to: "translate", port: "next" },
      { from: "translate", to: "suggest", port: "next" },
      { from: "suggest", to: "results", port: "next" },
      { from: "results", to: "cleanUp", port: "next" },
      // A job that fails still lets the next one run; the run shows which failed.
      { from: "sources", to: "openCalls", port: "error" },
      // One source that fails ends its own turn of the loop, not the run.
      { from: "source", to: "sourceFailed", port: "error" },
      { from: "eachSource", to: "openCalls", port: "error" },
      { from: "openCalls", to: "translate", port: "error" },
      { from: "translate", to: "suggest", port: "error" },
      { from: "suggest", to: "results", port: "error" },
      { from: "results", to: "cleanUp", port: "error" },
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
    key: "match-on-call",
    since: "0.0.9",
    name: "Grants: match, when its call is set",
    description:
      "Checks the company against the call using its facts and the vault.",
    documentType: TYPES.application,
    operation: "SET_CALL",
    action: "match",
    prop: "applicationId",
  }),
  onOperation({
    key: "match-on-request",
    since: "0.0.9",
    name: "Grants: match, when asked",
    description:
      "Checks the company against the call using its facts and the vault.",
    documentType: TYPES.application,
    operation: "REQUEST_MATCH",
    action: "match",
    prop: "applicationId",
  }),
  {
    key: "match-on-reading",
    since: "0.0.10",
    name: "Grants: match, after reading",
    description: "Check each open application waiting for its first reading.",
    trigger: {
      piece: "reactor",
      name: "document-event",
      config: { documentType: TYPES.call, actionType: "RECORD_READING" },
    },
    steps: [
      {
        key: "waiting",
        title: "List applications waiting for a match",
        piece: "grants",
        name: "waiting-for-reading",
        config: { callId: "{{trigger.payload.documentId}}" },
      },
      {
        key: "eachApplication",
        title: "For each application",
        piece: "core",
        name: "loop",
        config: { items: "{{steps.waiting.output.applications}}" },
      },
      {
        key: "check",
        title: "Check match",
        piece: "grants",
        name: "match",
        config: {
          applicationId: "{{steps.eachApplication.output.item}}",
          afterReading: true,
        },
      },
      noteFailure(
        "checkFailed",
        "Note a failed check",
        "{{steps.eachApplication.output.item}}: {{steps.check.error}}",
      ),
    ],
    edges: [
      { from: "trigger", to: "waiting", port: "next" },
      { from: "waiting", to: "eachApplication", port: "next" },
      { from: "eachApplication", to: "check", port: "each" },
      { from: "check", to: "checkFailed", port: "error" },
    ],
    policy: QUEUED,
  },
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
  onOperation({
    key: "write-back",
    name: "Grants: give back to the vault",
    description:
      "Sends what a person approved to give back to the knowledge vault after the funder's decision.",
    documentType: TYPES.application,
    operation: "APPROVE_WRITE_BACK",
    action: "write-back",
    prop: "applicationId",
  }),
  {
    key: "remind",
    name: "Grants: remind",
    description:
      "Every morning at 08:30 Central European time: marks missed applications, then sends one mail for each company drive where something needs a person. The mail piece sends what the first step hands over; a mail it can't send is tried three times, and the others still go.",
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
        retry: MAIL_RETRY,
      },
      noteFailure(
        "sendFailed",
        "Note a mail that couldn't be sent",
        "{{steps.eachMail.output.item.to}}: {{steps.send.error}}",
      ),
    ],
    edges: [
      { from: "trigger", to: "remind", port: "next" },
      { from: "remind", to: "eachMail", port: "next" },
      { from: "eachMail", to: "send", port: "each" },
      // One mail that can't be sent doesn't stop the others.
      { from: "send", to: "sendFailed", port: "error" },
    ],
    policy: QUEUED,
    // Without a mail server Remind still marks missed applications.
    mailSteps: ["eachMail", "send", "sendFailed"],
  },
];

/**
 * The plan as a server with no mail server runs it: without its mail steps
 * and the edges that reach them. A plan with no mail steps is returned as it
 * is. The seed builds this one until a mail connection exists (ADR 0047).
 */
export function withoutMail(plan: PlannedWorkflow): PlannedWorkflow {
  const mail = new Set(plan.mailSteps ?? []);
  if (mail.size === 0) return plan;
  return {
    ...plan,
    description: `${plan.description} No mail server is set up, so this copy sends no mail: run the seed again once one is.`,
    steps: plan.steps.filter((step) => !mail.has(step.key)),
    edges: plan.edges.filter(
      (edge) => !mail.has(edge.from) && !mail.has(edge.to),
    ),
  };
}

/** The fingerprints a copy of the plan may carry: with its mail, and without. */
export function planFingerprints(plan: PlannedWorkflow): string[] {
  const full = planFingerprint(plan);
  const bare = planFingerprint(withoutMail(plan));
  return full === bare ? [full] : [full, bare];
}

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
 * The workflow variable that names the plan a workflow was built from. The
 * seed compares it with the plan's fingerprint and rebuilds a workflow whose
 * plan changed, and the top bar says "built from an older plan" until then
 * (ADR 0036). A run can read it as `variables.grantsPlan`, and nothing does.
 */
export const PLAN_VARIABLE = "grantsPlan";

const isSchedule = (block: Block) =>
  block.piece === "core" && block.name === "schedule";

/** JSON with its keys sorted, so equal plans give equal text. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`)
      .join(",")}}`;
  }
  // JSON.stringify gives nothing for undefined, which a plan may hold.
  return value === undefined ? "null" : JSON.stringify(value);
}

/** A short hash of a text (cyrb53). Not for secrets: it only tells plans apart. */
function hashOf(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ char, 2654435761);
    h2 = Math.imul(h2 ^ char, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/**
 * What a workflow runs, as one short text: its trigger, its steps with their
 * settings, its edges and its policy. Names, descriptions, piece versions and
 * connections are left out: versions move by repinning, connections are each
 * server's own, and a schedule's hour is the admin's to change.
 */
export function planFingerprint(plan: PlannedWorkflow): string {
  return `plan-${hashOf(
    canonical({
      trigger: {
        piece: plan.trigger.piece,
        name: plan.trigger.name,
        config: isSchedule(plan.trigger) ? null : plan.trigger.config,
      },
      steps: plan.steps.map((step) => ({
        key: step.key,
        piece: step.piece,
        name: step.name,
        config: step.config,
        retry: step.retry ?? null,
      })),
      edges: plan.edges,
      policy: plan.policy,
    }),
  )}`;
}

/** What a rebuild keeps of a workflow that is already there. */
type Kept = {
  triggerId?: string;
  /** A schedule's own hour and zone, when the admin changed them. */
  triggerConfig?: Record<string, unknown>;
  triggerReactorConnectionId?: string;
  /** Each step's connections, by its key. */
  stepConnections: Map<
    string,
    { connectionId?: string; reactorConnectionId?: string }
  >;
  variableId?: string;
};

/**
 * The operations that set a workflow's trigger, steps, edges, policy and
 * plan fingerprint, for `workflowActions` and `rebuildActions` alike.
 */
function planOperations(
  plan: PlannedWorkflow,
  options: PublishOptions,
  kept: Kept = { stepConnections: new Map() },
): WorkflowAction[] {
  const ids = new Map<string, string>([
    ["trigger", kept.triggerId ?? options.newId()],
  ]);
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
   * and never touches a document. A rebuild keeps a connection the admin
   * chose, while it still exists.
   */
  const connections = (
    block: Block,
    own: { connectionId?: string; reactorConnectionId?: string } = {},
  ) => {
    if (block.piece === "core") return {};
    if (block.piece === "smtp") {
      return {
        connectionId:
          own.connectionId ??
          needed(options.mailConnectionId, "the mail piece's connection"),
      };
    }
    return {
      ...(block.piece === "grants"
        ? { connectionId: own.connectionId ?? options.connectionId }
        : {}),
      reactorConnectionId:
        own.reactorConnectionId ?? options.reactorConnectionId,
    };
  };
  const block = (
    each: Block,
    own?: { connectionId?: string; reactorConnectionId?: string },
  ) => ({
    pieceName: PIECES[each.piece],
    pieceVersion:
      each.piece === "smtp"
        ? needed(options.versions.smtp, "the mail piece's version")
        : options.versions[each.piece],
    config: each.config,
    ...connections(each, own),
  });

  const trigger = block(plan.trigger, {
    ...(kept.triggerReactorConnectionId !== undefined
      ? { reactorConnectionId: kept.triggerReactorConnectionId }
      : {}),
  });
  return [
    {
      type: "SET_TRIGGER",
      input: {
        id: idOf("trigger"),
        triggerName: plan.trigger.name,
        ...trigger,
        config: kept.triggerConfig ?? trigger.config,
      },
    },
    ...plan.steps.map((step) => ({
      type: "ADD_STEP",
      input: {
        id: idOf(step.key),
        key: step.key,
        name: step.title,
        actionName: step.name,
        ...block(step, kept.stepConnections.get(step.key)),
        ...(step.retry ? { retry: { ...step.retry } } : {}),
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
    {
      type: "SET_VARIABLE",
      input: {
        id: kept.variableId ?? options.newId(),
        key: PLAN_VARIABLE,
        value: planFingerprint(plan),
        description:
          "Which plan of the Grant Management package this workflow was built from. The seed rebuilds the workflow when the plan changes.",
      },
    },
  ];
}

/**
 * The operations that build one workflow, publish it and turn it on, in the
 * order they must be sent to a new `powerhouse/workflow` document.
 */
export function workflowActions(
  plan: PlannedWorkflow,
  options: PublishOptions,
): WorkflowAction[] {
  return [
    { type: "SET_WORKFLOW_NAME", input: { name: plan.name } },
    {
      type: "SET_WORKFLOW_DESCRIPTION",
      input: { description: plan.description },
    },
    ...planOperations(plan, options),
    { type: "PUBLISH_WORKFLOW", input: { publishedAt: options.publishedAt } },
    { type: "SET_WORKFLOW_STATUS", input: { status: "ENABLED" } },
  ];
}

/** A workflow document's state, as far as a rebuild reads it. */
export type InstalledWorkflow = {
  trigger?: {
    id?: string | null;
    pieceName?: string | null;
    triggerName?: string | null;
    config?: unknown;
    reactorConnectionId?: string | null;
  } | null;
  steps?:
    | {
        id: string;
        key?: string | null;
        connectionId?: string | null;
        reactorConnectionId?: string | null;
      }[]
    | null;
  variables?: { id: string; key?: string | null; value?: unknown }[] | null;
  published?: {
    variables?: { key?: string | null; value?: unknown }[] | null;
  } | null;
};

/**
 * The plan fingerprint a workflow runs: its published one, or its draft's
 * while it has never been published. Null when it has none, as a workflow
 * made before fingerprints has not.
 */
export function installedFingerprint(state: {
  variables?: { key?: string | null; value?: unknown }[] | null;
  published?: {
    variables?: { key?: string | null; value?: unknown }[] | null;
  } | null;
}): string | null {
  const variables = state.published
    ? state.published.variables
    : state.variables;
  const entry = (variables ?? []).find((each) => each.key === PLAN_VARIABLE);
  return typeof entry?.value === "string" ? entry.value : null;
}

/**
 * The operations that bring a workflow the seed made earlier onto the
 * current plan, in two parts: `draft` replaces its steps, edges, policy and
 * fingerprint; `publish` publishes it, empty when it was never published.
 * Send `publish` only once every `draft` action applied, so a refused action
 * never publishes half a workflow.
 *
 * It keeps the workflow's name, description and status, its trigger's id, a
 * schedule's hour and zone, and each step's connections while `exists` says
 * the connection is still there. Everything else comes from the plan.
 */
export function rebuildActions(
  state: InstalledWorkflow,
  plan: PlannedWorkflow,
  options: PublishOptions & { exists?: (connectionId: string) => boolean },
): { draft: WorkflowAction[]; publish: WorkflowAction[] } {
  const exists = options.exists ?? (() => true);
  const live = (id: string | null | undefined) =>
    typeof id === "string" && id !== "" && exists(id) ? id : undefined;
  const trigger = state.trigger ?? null;
  const sameTrigger =
    trigger !== null &&
    trigger.pieceName === PIECES[plan.trigger.piece] &&
    trigger.triggerName === plan.trigger.name;
  const triggerConfig = trigger?.config;
  const stepConnections: Kept["stepConnections"] = new Map();
  for (const step of state.steps ?? []) {
    if (typeof step.key !== "string") continue;
    const connectionId = live(step.connectionId);
    const reactorConnectionId = live(step.reactorConnectionId);
    stepConnections.set(step.key, {
      ...(connectionId !== undefined ? { connectionId } : {}),
      ...(reactorConnectionId !== undefined ? { reactorConnectionId } : {}),
    });
  }
  const triggerReactor = sameTrigger
    ? live(trigger.reactorConnectionId)
    : undefined;
  const kept: Kept = {
    ...(typeof trigger?.id === "string" && trigger.id !== ""
      ? { triggerId: trigger.id }
      : {}),
    ...(sameTrigger &&
    isSchedule(plan.trigger) &&
    triggerConfig !== null &&
    typeof triggerConfig === "object" &&
    !Array.isArray(triggerConfig)
      ? { triggerConfig: triggerConfig as Record<string, unknown> }
      : {}),
    ...(triggerReactor !== undefined
      ? { triggerReactorConnectionId: triggerReactor }
      : {}),
    stepConnections,
    ...(() => {
      const id = (state.variables ?? []).find(
        (each) => each.key === PLAN_VARIABLE,
      )?.id;
      return typeof id === "string" ? { variableId: id } : {};
    })(),
  };
  return {
    draft: [
      // Removing a step removes its edges with it.
      ...(state.steps ?? []).map((step) => ({
        type: "REMOVE_STEP",
        input: { id: step.id },
      })),
      ...planOperations(plan, options, kept),
    ],
    publish: state.published
      ? [
          {
            type: "PUBLISH_WORKFLOW",
            input: { publishedAt: options.publishedAt },
          },
        ]
      : [],
  };
}

type FoundStep = {
  pieceName?: string | null;
  actionName?: string | null;
  pieceVersion?: string | null;
  connectionId?: string | null;
  reactorConnectionId?: string | null;
};

/** What the Switchboard holds of one workflow, as far as the check needs. */
export type FoundWorkflow = {
  id?: string;
  name?: string | null;
  status?: string | null;
  trigger?: {
    config?: Record<string, unknown> | null;
    connectionId?: string | null;
    reactorConnectionId?: string | null;
  } | null;
  steps?: FoundStep[] | null;
  variables?: { key?: string | null; value?: unknown }[] | null;
  published?: {
    trigger?: {
      connectionId?: string | null;
      reactorConnectionId?: string | null;
    } | null;
    steps?: FoundStep[] | null;
    variables?: { key?: string | null; value?: unknown }[] | null;
  } | null;
};

/** A connection document's state, as far as the top bar needs it. */
export type FoundConnection = {
  id: string;
  name?: string | null;
  status?: string | null;
  lastError?: string | null;
};

/** A connection the grant workflows use whose check hasn't passed. */
export type ConnectionNeed = {
  name: string;
  /** What the check said was wrong, or null when it was never checked. */
  problem: string | null;
};

/**
 * The connections the switched-on grant workflows use whose last check
 * didn't pass, so the top bar can say what still has to be filled in. A
 * connection is OK only once a check passed; the seed checks each one it
 * makes, and the grants piece's check refuses the placeholder model key.
 */
export function connectionNeeds(
  found: FoundWorkflow[],
  connections: FoundConnection[],
): ConnectionNeed[] {
  const used = new Set(
    found
      .filter(
        (each) =>
          each.status === "ENABLED" &&
          (each.steps ?? []).some((step) => step.pieceName === PIECES.grants),
      )
      .flatMap((each) =>
        (each.steps ?? []).flatMap((step) =>
          [step.connectionId, step.reactorConnectionId].filter(
            (id): id is string => typeof id === "string" && id !== "",
          ),
        ),
      ),
  );
  return connections
    .filter((connection) => used.has(connection.id))
    .filter((connection) => connection.status !== "OK")
    .map((connection) => ({
      name: connection.name?.trim() || connection.id,
      problem:
        connection.status === "ERROR"
          ? connection.lastError?.trim() || null
          : null,
    }))
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

/** One workflow told apart by what starts it and which jobs it runs. */
function signature(
  trigger: Record<string, unknown> | null | undefined,
  actions: string[],
): string {
  const startsOn =
    typeof trigger?.actionType === "string" ? trigger.actionType : "schedule";
  return `${startsOn}|${actions.toSorted().join(",")}`;
}

/** The grants jobs a found workflow runs, in its draft. */
const grantsJobsOf = (workflow: FoundWorkflow) =>
  (workflow.steps ?? []).flatMap((step) =>
    step.pieceName === PIECES.grants && step.actionName
      ? [step.actionName]
      : [],
  );

/** The grants jobs a plan runs. */
const plannedJobs = (plan: PlannedWorkflow) =>
  plan.steps.flatMap((step) => (step.piece === "grants" ? [step.name] : []));

/**
 * The planned workflows the Switchboard has no switched-on copy of. A copy
 * counts by what starts it and which grants jobs it runs, so a renamed or
 * rescheduled workflow still counts. Now says which are missing, so a
 * reading that can't start says why (feedback 01).
 */
export function missingWorkflows(found: FoundWorkflow[]): PlannedWorkflow[] {
  const have = new Set(
    found
      .filter((each) => each.status === "ENABLED")
      .map((each) =>
        signature(
          each.trigger?.config,
          (each.steps ?? []).flatMap((step) =>
            step.pieceName === PIECES.grants && step.actionName
              ? [step.actionName]
              : [],
          ),
        ),
      ),
  );
  return WORKFLOWS.filter(
    (plan) =>
      !have.has(
        signature(
          plan.trigger.config,
          plan.steps.flatMap((step) =>
            step.piece === "grants" ? [step.name] : [],
          ),
        ),
      ),
  );
}

/** A switched-on workflow that runs at least one grants job. */
const runsJobs = (each: FoundWorkflow) =>
  each.status === "ENABLED" &&
  (each.steps ?? []).some((step) => step.pieceName === PIECES.grants);

const nameOf = (each: FoundWorkflow) => each.name?.trim() || each.id || "";

/** The switched-on workflows that run grants jobs and have an id. */
export function grantWorkflowsOn(
  found: FoundWorkflow[],
): (FoundWorkflow & { id: string })[] {
  return found.filter(
    (each): each is FoundWorkflow & { id: string } =>
      runsJobs(each) && typeof each.id === "string" && each.id !== "",
  );
}

/** The plan a found workflow is a copy of: the same start and the same grants jobs. */
export function planOf(found: FoundWorkflow): PlannedWorkflow | undefined {
  const own = signature(found.trigger?.config, grantsJobsOf(found));
  return WORKFLOWS.find(
    (plan) => signature(plan.trigger.config, plannedJobs(plan)) === own,
  );
}

/**
 * The switched-on grant workflows built from another plan than this
 * package's, by name: their steps, edges or settings are older, so a fix
 * to the plan hasn't reached them. The seed rebuilds them (ADR 0036).
 */
export function outdatedPlans(found: FoundWorkflow[]): string[] {
  return found
    .filter(runsJobs)
    .filter((each) => {
      const plan = planOf(each);
      if (plan === undefined) return false;
      const installed = installedFingerprint(each);
      return installed === null || !planFingerprints(plan).includes(installed);
    })
    .map(nameOf)
    .filter(Boolean)
    .sort();
}

/** What starts a workflow, finely enough to tell two copies of one apart. */
function startOf(each: FoundWorkflow): string {
  const config = each.trigger?.config;
  if (typeof config?.actionType !== "string") return "schedule";
  const type =
    typeof config.documentType === "string" ? config.documentType : "";
  return `${type}:${config.actionType}`;
}

/**
 * Switched-on workflows that start on the same thing and run the same
 * grants job, so the job runs twice, such as an old "Grants: suggest" beside
 * "Grants: morning". Each group names its workflows and the jobs they share.
 */
export function duplicateWorkflows(
  found: FoundWorkflow[],
): { workflows: string[]; jobs: string[] }[] {
  const on = found.filter(runsJobs);
  const runners = new Map<string, Set<number>>();
  on.forEach((each, index) => {
    for (const job of new Set(grantsJobsOf(each))) {
      const key = `${startOf(each)}|${job}`;
      runners.set(key, (runners.get(key) ?? new Set()).add(index));
    }
  });
  const groups = new Map<string, { workflows: string[]; jobs: string[] }>();
  for (const [key, indexes] of runners) {
    if (indexes.size < 2) continue;
    const members = [...indexes].sort((a, b) => a - b);
    const id = members.join(",");
    const group = groups.get(id) ?? {
      workflows: members.map((index) => nameOf(on[index])).sort(),
      jobs: [],
    };
    group.jobs.push(key.slice(key.lastIndexOf("|") + 1));
    groups.set(id, group);
  }
  return [...groups.values()].map((group) => ({
    workflows: group.workflows,
    jobs: group.jobs.sort(),
  }));
}

/**
 * Connections the switched-on grant workflows name that don't exist any
 * more, such as one deleted in Workflow Studio. Their steps fail at once.
 */
export function missingConnections(
  found: FoundWorkflow[],
  connections: FoundConnection[],
): { id: string; workflows: string[] }[] {
  const known = new Set(connections.map((connection) => connection.id));
  const users = new Map<string, Set<string>>();
  for (const each of found.filter(runsJobs)) {
    const running = each.published ?? each;
    for (const block of [running.trigger, ...(running.steps ?? [])]) {
      for (const id of [block?.connectionId, block?.reactorConnectionId]) {
        if (typeof id !== "string" || id === "" || known.has(id)) continue;
        users.set(id, (users.get(id) ?? new Set()).add(nameOf(each)));
      }
    }
  }
  return [...users]
    .map(([id, names]) => ({ id, workflows: [...names].sort() }))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * What stops or troubles the grant workflows, for the top bar. Red: a
 * schedule that stopped firing, or a publisher without access. Amber: a
 * deleted connection, runs that all fail, two copies of one job, or a
 * workflow built from an older plan.
 */
export type JobsProblemKind =
  | "TRIGGER_FAILED"
  | "ACCESS_DENIED"
  | "CONNECTION_MISSING"
  | "RUNS_FAILING"
  | "DUPLICATE"
  | "PLAN_OUTDATED";

export const JOBS_PROBLEM_KINDS: readonly JobsProblemKind[] = [
  "TRIGGER_FAILED",
  "ACCESS_DENIED",
  "CONNECTION_MISSING",
  "RUNS_FAILING",
  "DUPLICATE",
  "PLAN_OUTDATED",
];

export type JobsProblem = {
  kind: JobsProblemKind;
  /** The workflows it is about, by name. */
  workflows: string[];
  /** What the server said, the missing connection's id, or the jobs two workflows share. */
  detail: string | null;
};

const byKindThenName = (a: JobsProblem, b: JobsProblem) =>
  JOBS_PROBLEM_KINDS.indexOf(a.kind) - JOBS_PROBLEM_KINDS.indexOf(b.kind) ||
  (a.workflows[0] ?? "").localeCompare(b.workflows[0] ?? "");

/**
 * What the workflow documents alone show: deleted connections (when the
 * connections could be listed), duplicates and older plans.
 */
export function documentProblems(
  found: FoundWorkflow[],
  connections: FoundConnection[] | null,
): JobsProblem[] {
  const outdated = outdatedPlans(found);
  return [
    ...(connections === null ? [] : missingConnections(found, connections)).map(
      (each): JobsProblem => ({
        kind: "CONNECTION_MISSING",
        workflows: each.workflows,
        detail: each.id,
      }),
    ),
    ...duplicateWorkflows(found).map((each): JobsProblem => ({
      kind: "DUPLICATE",
      workflows: each.workflows,
      detail: each.jobs.join(", "),
    })),
    ...(outdated.length > 0
      ? [
          {
            kind: "PLAN_OUTDATED",
            workflows: outdated,
            detail: null,
          } satisfies JobsProblem,
        ]
      : []),
  ].sort(byKindThenName);
}

/** What the workflow runtime says of the grant workflows, as one query reads it. */
export type RuntimeAnswer = {
  triggers: {
    workflowId: string;
    status: string;
    lastError?: string | null;
  }[];
  /** Why each workflow's last publish got no access, or null. */
  denials: Record<string, string | null | undefined>;
  /** Each workflow's latest runs, newest first. */
  runs: Record<string, { status: string; error?: string | null }[] | undefined>;
};

const ENDED = new Set(["SUCCEEDED", "FAILED", "CANCELLED", "PARKED"]);
const ENDED_BADLY = new Set(["FAILED", "CANCELLED", "PARKED"]);
/** One failed fire leaves a schedule in ERROR until it is switched off and on. */
const TRIGGER_STOPPED = new Set(["ERROR", "PARKED"]);

/**
 * What the runtime shows of the switched-on grant workflows: a trigger that
 * stopped, a publisher without access, and a workflow whose latest runs all
 * ended badly.
 */
export function runtimeProblems(
  found: FoundWorkflow[],
  answer: RuntimeAnswer,
): JobsProblem[] {
  const problems: JobsProblem[] = [];
  for (const each of grantWorkflowsOn(found)) {
    const workflows = [nameOf(each)];
    const trigger = answer.triggers.find((row) => row.workflowId === each.id);
    if (trigger && TRIGGER_STOPPED.has(trigger.status)) {
      problems.push({
        kind: "TRIGGER_FAILED",
        workflows,
        detail: trigger.lastError?.trim() || null,
      });
    }
    const denial = answer.denials[each.id];
    if (typeof denial === "string" && denial.trim() !== "") {
      problems.push({
        kind: "ACCESS_DENIED",
        workflows,
        detail: denial.trim(),
      });
    }
    const ended = (answer.runs[each.id] ?? []).filter((run) =>
      ENDED.has(run.status),
    );
    if (ended.length > 0 && ended.every((run) => ENDED_BADLY.has(run.status))) {
      problems.push({
        kind: "RUNS_FAILING",
        workflows,
        detail: ended[0]?.error?.trim() || null,
      });
    }
  }
  return problems.sort(byKindThenName);
}

type PinnedStep = {
  id: string;
  pieceName?: string | null;
  pieceVersion?: string | null;
};

type PinnedTrigger = PinnedStep & {
  triggerName?: string | null;
  connectionId?: string | null;
  reactorConnectionId?: string | null;
  config?: unknown;
  propertySettings?: Array<{
    prop: string;
    mode: string;
    schema?: unknown;
  }> | null;
};

/** The part of a workflow's state that says which piece versions it runs. */
export type PinnedWorkflow = {
  trigger?: PinnedTrigger | null;
  steps?: PinnedStep[] | null;
  published?: {
    trigger?: PinnedTrigger | null;
    steps?: PinnedStep[] | null;
  } | null;
};

/** The version of each piece the server holds. A piece it lacks is left out. */
export type PieceVersions = Partial<Record<PieceKey, string>>;

/**
 * The operations that move a workflow's steps and trigger onto the pieces the
 * server holds, and publish it again so runs use them. Empty when every block,
 * drafted and published, already names the server's version, and nothing asks
 * for a publish.
 *
 * A block pins an exact version. After a release, a workflow made before it
 * still names the old one, and the server fetches that old version and runs
 * it: new code never reaches the jobs (ADR 0024). The platform's own pieces
 * move with the Switchboard the same way.
 *
 * `publishAgain` publishes even when nothing moved: the seed asks for it when
 * someone other than the workflow publisher signed the latest publish, since a
 * run acts as whoever signed that (ADR 0049). Publishing again also publishes
 * any other draft change.
 */
export function repinActions(
  state: PinnedWorkflow,
  versions: PieceVersions,
  publishedAt: string,
  { publishAgain = false }: { publishAgain?: boolean } = {},
): { type: string; input: Record<string, unknown> }[] {
  const serverVersion = (pieceName: string | null | undefined) => {
    const key = (Object.keys(PIECES) as PieceKey[]).find(
      (each) => PIECES[each] === pieceName,
    );
    return key === undefined ? undefined : versions[key];
  };
  const isStale = (block: PinnedStep | null | undefined) => {
    const version = serverVersion(block?.pieceName);
    return (
      version !== undefined &&
      typeof block?.pieceVersion === "string" &&
      block.pieceVersion !== version
    );
  };
  const drafted = (state.steps ?? []).filter(isStale);
  const trigger = state.trigger;
  // A trigger is set whole, so it moves only when it can be set again as it is.
  const triggerMoves =
    trigger != null &&
    isStale(trigger) &&
    typeof trigger.triggerName === "string" &&
    trigger.config !== null &&
    typeof trigger.config === "object";
  const published = state.published;
  const publishedStale =
    published != null &&
    ((published.steps ?? []).some(isStale) || isStale(published.trigger));
  const moves = drafted.length > 0 || triggerMoves;
  const publish =
    published != null && (moves || publishedStale || publishAgain);
  if (!moves && !publish) return [];
  return [
    ...drafted.map((step) => ({
      type: "UPDATE_STEP",
      input: { id: step.id, pieceVersion: serverVersion(step.pieceName) },
    })),
    ...(triggerMoves
      ? [
          {
            type: "SET_TRIGGER",
            input: {
              id: trigger.id,
              pieceName: trigger.pieceName,
              pieceVersion: serverVersion(trigger.pieceName),
              triggerName: trigger.triggerName,
              config: trigger.config,
              ...(trigger.connectionId
                ? { connectionId: trigger.connectionId }
                : {}),
              ...(trigger.reactorConnectionId
                ? { reactorConnectionId: trigger.reactorConnectionId }
                : {}),
              // Left out, the reducer would drop the trigger's settings.
              propertySettings: (trigger.propertySettings ?? []).map(
                ({ prop, mode, schema }) => ({
                  prop,
                  mode,
                  ...(schema == null ? {} : { schema }),
                }),
              ),
            },
          },
        ]
      : []),
    ...(publish ? [{ type: "PUBLISH_WORKFLOW", input: { publishedAt } }] : []),
  ];
}

/**
 * The switched-on workflows whose published grants steps pin another version
 * of the piece than the server's own package. The runtime fetches that version
 * from the registry and runs it, so the server's code never reaches those jobs
 * until they are published again (ADR 0024).
 */
export function outdatedWorkflows(
  found: FoundWorkflow[],
  version: string,
): { names: string[]; pinned: string[] } {
  const names: string[] = [];
  const pinned = new Set<string>();
  for (const each of found) {
    if (each.status !== "ENABLED") continue;
    const old = (each.published?.steps ?? each.steps ?? []).filter(
      (step) =>
        step.pieceName === PIECES.grants &&
        typeof step.pieceVersion === "string" &&
        step.pieceVersion !== version,
    );
    if (old.length === 0) continue;
    names.push(each.name ?? "");
    for (const step of old) pinned.add(step.pieceVersion ?? "");
  }
  return { names: names.filter(Boolean).sort(), pinned: [...pinned].sort() };
}

/**
 * The schedule workflows an earlier version made, one job each, which
 * "Grants: morning" now runs one after another (ADR 0026).
 */
const RETIRED: readonly { name: string; jobs: readonly string[] }[] = [
  {
    name: "Grants: watch",
    jobs: ["watch-sources", "watch-source", "watch-open-calls"],
  },
  { name: "Grants: suggest", jobs: ["suggest"] },
  { name: "Grants: results", jobs: ["results"] },
  { name: "Grants: clean up", jobs: ["clean-up"] },
];

/**
 * The workflows of the plans before the morning one, whether or not a
 * morning workflow exists. A workflow counts by its name, or after a rename
 * by being a schedule that runs exactly one old workflow's jobs.
 */
export function replacedWorkflows<T extends FoundWorkflow>(found: T[]): T[] {
  const old = new Set(RETIRED.map((each) => signature(null, [...each.jobs])));
  const names = new Set(RETIRED.map((each) => each.name));
  return found.filter(
    (each) =>
      names.has(each.name ?? "") ||
      old.has(signature(each.trigger?.config, grantsJobsOf(each))),
  );
}

/**
 * The old workflows to switch off, once a morning workflow is switched on:
 * were both on, their jobs would run twice and suggest the same
 * applications twice. While no morning workflow runs they still do the
 * work, so none is named; the seed creates the morning workflow switched on
 * when one of them was (ADR 0036).
 */
export function retiredWorkflows<
  T extends FoundWorkflow & { status?: string | null },
>(found: T[]): T[] {
  const morning = WORKFLOWS.find((plan) => plan.key === "morning");
  if (morning === undefined) return [];
  const runs = signature(morning.trigger.config, plannedJobs(morning));
  const morningOn = found.some(
    (each) =>
      each.status === "ENABLED" &&
      signature(each.trigger?.config, grantsJobsOf(each)) === runs,
  );
  return morningOn ? replacedWorkflows(found) : [];
}
