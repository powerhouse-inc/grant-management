/**
 * The workflows that run the jobs, as data. A package can't ship a
 * `powerhouse/workflow` document, so each one is written down here, and
 * `workflowActions` turns it into the operations that build, publish and
 * turn it on. `README.md` says how to send them.
 *
 * A workflow has one trigger. Read call and Refresh application each
 * start on two operations, so each has two workflows. The jobs that run on a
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
  edges: { from: string; to: string; port: "next" | "each" | "error" }[];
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
    key: "morning",
    name: "Grants: morning",
    description:
      "Every morning at 07:00 Central European time, one job after another: reads each source, has the files of calls with an open application fetched again, ranks calls and suggests applications, compares the lists of winners with our submitted applications, and deletes the personal files that are due. A job that fails is reported and the next one still runs.",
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
      {
        key: "openCalls",
        title: "Fetch files of open applications' calls",
        piece: "grants",
        name: "watch-open-calls",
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
      { from: "openCalls", to: "suggest", port: "next" },
      { from: "suggest", to: "results", port: "next" },
      { from: "results", to: "cleanUp", port: "next" },
      // A job that fails still lets the next one run; the run shows which failed.
      { from: "sources", to: "openCalls", port: "error" },
      { from: "openCalls", to: "suggest", port: "error" },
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

/** What the Switchboard holds of one workflow, as far as the check needs. */
export type FoundWorkflow = {
  id?: string;
  name?: string | null;
  status?: string | null;
  trigger?: { config?: Record<string, unknown> | null } | null;
  steps?:
    | {
        pieceName?: string | null;
        actionName?: string | null;
        pieceVersion?: string | null;
        connectionId?: string | null;
        reactorConnectionId?: string | null;
      }[]
    | null;
  published?: {
    steps?:
      { pieceName?: string | null; pieceVersion?: string | null }[] | null;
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

type PinnedStep = {
  id: string;
  pieceName?: string | null;
  pieceVersion?: string | null;
};

/** The part of a workflow's state that says which piece versions it runs. */
export type PinnedWorkflow = {
  steps?: PinnedStep[] | null;
  published?: { steps?: PinnedStep[] | null } | null;
};

/**
 * The operations that move a workflow's grants steps onto the grants piece
 * the server holds, and publish it again so runs use them. Empty when every
 * step, drafted and published, already names that version.
 *
 * A step pins an exact version. After the package's version changes, a
 * workflow made before it still names the old one, and the server fetches
 * that old version from the registry and runs it: new code never reaches the
 * jobs (ADR 0024). Publishing again also publishes any other draft change.
 */
export function repinActions(
  state: PinnedWorkflow,
  version: string,
  publishedAt: string,
): { type: string; input: Record<string, unknown> }[] {
  const stale = (steps: PinnedStep[] | null | undefined) =>
    (steps ?? []).filter(
      (step) =>
        step.pieceName === PIECES.grants && step.pieceVersion !== version,
    );
  const drafted = stale(state.steps);
  const published = state.published ? stale(state.published.steps) : [];
  if (drafted.length === 0 && published.length === 0) return [];
  return [
    ...drafted.map((step) => ({
      type: "UPDATE_STEP",
      input: { id: step.id, pieceVersion: version },
    })),
    ...(state.published
      ? [{ type: "PUBLISH_WORKFLOW", input: { publishedAt } }]
      : []),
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

const grantsJobsOf = (workflow: FoundWorkflow) =>
  (workflow.steps ?? []).flatMap((step) =>
    step.pieceName === PIECES.grants && step.actionName
      ? [step.actionName]
      : [],
  );

/**
 * The old workflows to remove, once a switched-on morning workflow runs
 * their jobs; before that they still do the work, so none is named. A
 * workflow counts by its name, or after a rename by being a schedule that
 * runs exactly one old workflow's jobs.
 */
export function retiredWorkflows<T extends FoundWorkflow>(found: T[]): T[] {
  const morning = WORKFLOWS.find((plan) => plan.key === "morning");
  if (morning === undefined) return [];
  const runs = signature(
    morning.trigger.config,
    morning.steps.flatMap((step) =>
      step.piece === "grants" ? [step.name] : [],
    ),
  );
  const morningOn = found.some(
    (each) =>
      each.status === "ENABLED" &&
      signature(each.trigger?.config, grantsJobsOf(each)) === runs,
  );
  if (!morningOn) return [];
  const old = new Set(RETIRED.map((each) => signature(null, [...each.jobs])));
  const names = new Set(RETIRED.map((each) => each.name));
  return found.filter(
    (each) =>
      names.has(each.name ?? "") ||
      old.has(signature(each.trigger?.config, grantsJobsOf(each))),
  );
}
