/**
 * The host of the queries on a running Switchboard: the caller's read
 * checks, the reactor's read client and the two processors' tables.
 *
 * Every check goes through Switchboard's authorization policy, so the same
 * code is right on an open local server and on a protected one. A query reads
 * the tables of the grants drive it names, and keeps only the rows of that
 * drive's own files that the caller may read: every processor receives the
 * documents of every drive (ADR 0023).
 */
import type {
  CanonicalDocumentId,
  Context,
  Subgraph,
} from "@powerhousedao/reactor-api";
import type { DocumentDriveDocument } from "@powerhousedao/shared/document-drive";
import type { PHDocument } from "document-model";
import { isGrantsDrive } from "../../editors/grant-management/kit/drive/grants-drive.js";
import type { ReadSettings } from "../../editors/grant-management/kit/rules/may-read.js";
import { GrantsFiles } from "../../processors/grants-files/processor.js";
import { GrantsIndex } from "../../processors/grants-index/processor.js";
import {
  connectionNeeds,
  documentProblems,
  type FoundConnection,
  type FoundWorkflow,
  grantWorkflowsOn,
  type JobsProblem,
  JOBS_PROBLEM_KINDS,
  missingWorkflows,
  outdatedWorkflows,
  type RuntimeAnswer,
  runtimeProblems,
  WORKFLOWS,
} from "../../pieces/grants/lib/workflows.js";
import type { GrantsHost, HostDocument, JobsSummary } from "./host.js";
import {
  callRows,
  pageRow,
  ruledOutRows,
  sourceRows,
  undoRows,
  type Readable,
} from "./queries.js";

const DRIVE_TYPE = "powerhouse/document-drive";
const WORKFLOW_TYPE = "powerhouse/workflow";
const CONNECTION_TYPE = "powerhouse/connection";
/** How long one look at the workflows serves, so Now's polling stays cheap. */
const JOBS_FRESH_MS = 30_000;
const PACKAGE_NAME = "@powerhousedao/grant-management";

type OutdatedJobs = { version: string; names: string[]; pinned: string[] };
type JobsLook = {
  known: boolean;
  /** The workflow documents, with their ids, for the runtime's look. */
  found: FoundWorkflow[];
  missing: string[];
  outdated: OutdatedJobs | null;
  studios: JobsSummary["studios"];
  needs: JobsSummary["needs"];
  problems: JobsProblem[];
};
const STUDIO_EDITOR = "workflow-studio";
/** The name the workflow runtime's subgraph registers under. */
const RUNTIME_SUBGRAPH = "workflow-runtime";
/** How many of each workflow's latest runs tell whether its runs keep failing. */
const RECENT_RUNS = 3;

const jobsSeen = new WeakMap<
  Subgraph,
  { at: number; look: Promise<JobsLook> }
>();

type RuntimeLook = {
  runtime: JobsSummary["runtime"];
  problems: JobsProblem[];
};

/** The runtime's answers, per caller: it shows each caller only what they may read. */
const runtimeSeen = new WeakMap<
  Subgraph,
  Map<string, { at: number; look: Promise<RuntimeLook> }>
>();

/** The part of the GraphQL manager the runtime's look uses; older servers lack it. */
type RuntimeReach = {
  hasSubgraphHandler?: (name: string) => boolean;
  getSubgraphByName?: (name: string) => unknown;
  executeSubgraph?: (
    name: string,
    request: {
      query: string;
      variables?: Record<string, unknown>;
      user?: Context["user"];
    },
  ) => Promise<{
    data?: Record<string, unknown> | null;
    errors?: { message: string }[];
  }>;
};

/**
 * One query for every switched-on grant workflow: the triggers' states,
 * and for each workflow why its publish got no access and its latest runs.
 */
function runtimeQuery(ids: string[]): {
  query: string;
  variables: Record<string, string>;
} {
  const args = ids.map((_, index) => `$w${index}: String!`).join(", ");
  const fields = ids
    .map(
      (_, index) =>
        `d${index}: reactorAccessDenial(workflowId: $w${index}) r${index}: runs(workflowId: $w${index}, limit: ${RECENT_RUNS}, excludeTriggerKinds: ["test"]) { status error }`,
    )
    .join(" ");
  return {
    query: `query GrantsJobsRuntime(${args}) { workflowRuntime { triggerStates { workflowId status lastError } ${fields} } }`,
    variables: Object.fromEntries(ids.map((id, index) => [`w${index}`, id])),
  };
}

/**
 * How the workflow runtime stands, as the caller may see it. Whether it runs
 * at all needs no rights. Its triggers, access and runs are read as the
 * caller, in one query; a caller who may not read the workflows learns
 * nothing more, and nothing is guessed from it.
 */
async function lookAtRuntime(
  subgraph: Subgraph,
  user: Context["user"],
  found: FoundWorkflow[],
): Promise<RuntimeLook> {
  const reach = (subgraph as { graphqlManager?: RuntimeReach }).graphqlManager;
  if (typeof reach?.hasSubgraphHandler !== "function") {
    return { runtime: "UNKNOWN", problems: [] };
  }
  if (!reach.hasSubgraphHandler(RUNTIME_SUBGRAPH)) {
    // Registered without a handler yet: it is still starting.
    return {
      runtime: reach.getSubgraphByName?.(RUNTIME_SUBGRAPH) ? "UNKNOWN" : "OFF",
      problems: [],
    };
  }
  const watched = grantWorkflowsOn(found);
  if (watched.length === 0 || typeof reach.executeSubgraph !== "function") {
    return { runtime: "RUNNING", problems: [] };
  }
  try {
    const ids = watched.map((each) => each.id);
    const { query, variables } = runtimeQuery(ids);
    const answer = await reach.executeSubgraph(RUNTIME_SUBGRAPH, {
      query,
      variables,
      ...(user ? { user } : {}),
    });
    const data = answer.data?.workflowRuntime as
      | Record<string, unknown>
      | null
      | undefined;
    if (!data || (answer.errors?.length ?? 0) > 0) {
      return { runtime: "RUNNING", problems: [] };
    }
    const parsed: RuntimeAnswer = {
      triggers: Array.isArray(data.triggerStates)
        ? (data.triggerStates as RuntimeAnswer["triggers"])
        : [],
      denials: Object.fromEntries(
        ids.map((id, index) => [id, data[`d${index}`] as string | null]),
      ),
      runs: Object.fromEntries(
        ids.map((id, index) => {
          const runs = data[`r${index}`];
          return [
            id,
            Array.isArray(runs) ? (runs as RuntimeAnswer["runs"][string]) : [],
          ];
        }),
      ),
    };
    return { runtime: "RUNNING", problems: runtimeProblems(found, parsed) };
  } catch {
    // Not signed in, or not let read the workflows: nothing more to say.
    return { runtime: "RUNNING", problems: [] };
  }
}

let ownVersionRead: Promise<string | null> | undefined;

/**
 * This package's version, from the nearest package.json of this package
 * above this module: the source while developing, the installed package on a
 * server. Null when none is found.
 */
export function ownVersion(): Promise<string | null> {
  ownVersionRead ??= (async () => {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const url = await import("node:url");
    let dir = path.dirname(url.fileURLToPath(import.meta.url));
    for (let up = 0; up < 8; up++) {
      try {
        const found = JSON.parse(
          await fs.readFile(path.join(dir, "package.json"), "utf8"),
        ) as { name?: string; version?: string };
        if (found.name === PACKAGE_NAME && typeof found.version === "string")
          return found.version;
      } catch {
        // No package.json here: look one folder up.
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
    return null;
  })().catch(() => null);
  return ownVersionRead;
}

/** The Workflow Studio drives on the server, found by their preferred editor. */
async function studiosOf(subgraph: Subgraph): Promise<JobsSummary["studios"]> {
  const studios: JobsSummary["studios"] = [];
  // Only their headers: whole, every drive of every app came with all it lists.
  let page = await subgraph.readClient.find(
    { type: DRIVE_TYPE },
    { scopes: ["document"] },
  );
  for (;;) {
    for (const drive of page.results) {
      const header = drive.header as {
        slug?: string | null;
        name?: string;
        meta?: { preferredEditor?: string | null } | null;
      };
      if (header.meta?.preferredEditor === STUDIO_EDITOR) {
        studios.push({ slug: header.slug ?? null, name: header.name ?? "" });
      }
    }
    if (page.next === undefined) break;
    page = await page.next();
  }
  return studios;
}

/** Every connection document on the server, by what the top bar needs of it. Null when they can't be listed. */
async function connectionsOf(
  subgraph: Subgraph,
): Promise<FoundConnection[] | null> {
  const found: FoundConnection[] = [];
  let page = await subgraph.readClient.find({ type: CONNECTION_TYPE });
  for (;;) {
    for (const document of page.results) {
      const global =
        (document.state as { global?: Omit<FoundConnection, "id"> }).global ??
        {};
      found.push({ ...global, id: document.header.id });
    }
    if (page.next === undefined) break;
    page = await page.next();
  }
  return found;
}

/** The planned workflows the server has no switched-on copy of, and those on another piece version. */
async function lookForJobs(subgraph: Subgraph): Promise<JobsLook> {
  const found: FoundWorkflow[] = [];
  let page = await subgraph.readClient.find({ type: WORKFLOW_TYPE });
  for (;;) {
    for (const document of page.results) {
      // One odd document must not make every workflow unknown.
      const id = (document.header as { id?: unknown } | undefined)?.id;
      found.push({
        ...((document.state as { global?: FoundWorkflow }).global ?? {}),
        ...(typeof id === "string" ? { id } : {}),
      });
    }
    if (page.next === undefined) break;
    page = await page.next();
  }
  const version = await ownVersion();
  const outdated = version === null ? null : outdatedWorkflows(found, version);
  // A list that failed is no list: no connection counts as deleted then.
  const connections = await connectionsOf(subgraph).catch(() => null);
  return {
    known: true,
    found,
    studios: await studiosOf(subgraph).catch(() => []),
    needs: connectionNeeds(found, connections ?? []),
    problems: documentProblems(found, connections),
    missing: missingWorkflows(found).map((plan) => plan.name),
    outdated:
      version !== null && outdated && outdated.names.length > 0
        ? { version, ...outdated }
        : null,
  };
}
const SETTINGS_TYPE = "grant-management/settings";
const POWERBD_RELATIONSHIP = "powerbd-opportunity";

type DriveFile = { id: string; documentType: string };

/** The documents a grants drive lists as files. Any other document lists none. */
function filesOf(drive: PHDocument): DriveFile[] {
  if (drive.header.documentType !== DRIVE_TYPE || !isGrantsDrive(drive.header))
    return [];
  const { nodes } = (drive as DocumentDriveDocument).state.global;
  return nodes.flatMap((node) =>
    node.kind === "file" && "documentType" in node && node.documentType
      ? [{ id: node.id, documentType: node.documentType }]
      : [],
  );
}

const asHostDocument = (document: PHDocument): HostDocument => ({
  id: document.header.id,
  documentType: document.header.documentType,
  state: (document.state as { global?: unknown }).global,
});

/** Remembers each answer of `load` for the length of one request. */
function once<Value>(load: (key: string) => Promise<Value>) {
  const found = new Map<string, Promise<Value>>();
  return (key: string): Promise<Value> => {
    let value = found.get(key);
    if (value === undefined) {
      value = load(key);
      found.set(key, value);
    }
    return value;
  };
}

/**
 * The files among a drive's that the caller may read. It asks the server's own
 * checks and not `indexAccess`: on Powerhouse 6.3 the list behind that never
 * starts, and then it finds nothing for anybody but the server's admins.
 *
 * Who holds a grant on the drive reads what is in it, so one look answers for
 * all. Only what the server itself has in the drive counts: anybody who may
 * edit a drive can write any document's id into its list of files.
 */
async function readableFiles(
  subgraph: Subgraph,
  request: Context,
  driveId: string,
  files: DriveFile[],
): Promise<DriveFile[]> {
  const caller = request.user?.address;
  if (subgraph.authorizationService.isSupremeAdmin(caller)) return files;
  // The id comes from the drive as it was read, not from the caller.
  const drive = driveId as CanonicalDocumentId;
  if (!(await subgraph.canReadDocument(drive, request))) return [];

  const inDrive = new Set<string>();
  const permissions = subgraph.documentPermissionService;
  if (caller && (await permissions?.getUserPermission(driveId, caller))) {
    const { read } = request.clients;
    let edges = await read.getOutgoingRelationshipEdges(driveId, "child");
    for (;;) {
      for (const { targetId } of edges.results) inDrive.add(targetId);
      if (edges.next === undefined) break;
      edges = await edges.next();
    }
  }
  const others = files.filter(({ id }) => !inDrive.has(id));
  const readable = new Set(
    (await subgraph.readableByHost(others, request)).map(({ id }) => id),
  );
  return files.filter(({ id }) => inDrive.has(id) || readable.has(id));
}

export function switchboardHost(
  subgraph: Subgraph,
  request: Context,
  now: () => string = () => new Date().toISOString(),
): GrantsHost {
  const read = request.clients.read;

  /**
   * A grants drive's files, its index and the filter that keeps the rows of the
   * files the caller may read. Null for a drive with no such files, or that
   * isn't a grants drive. One read of the drive and one check serve the whole
   * request.
   */
  const drive = once(async (driveId: string) => {
    const found = await read.get(driveId);
    const files = filesOf(found);
    if (files.length === 0) return null;
    const ids = (
      await readableFiles(subgraph, request, found.header.id, files)
    ).map((file) => file.id);
    if (ids.length === 0) return null;
    const readable: Readable = (query, column) =>
      query.where(column, "in", ids);
    return {
      files,
      ids: new Set(ids),
      readable,
      index: GrantsIndex.query(driveId, subgraph.relationalDb),
    };
  });

  /**
   * The grants drive that holds a document, with its files. Null when none
   * does, or when two do: a page request names no drive, so it never guesses.
   * The model check and the page then read the same drive.
   */
  const owner = once(async (documentId: string) => {
    let found: { id: string; files: DriveFile[] } | null = null;
    let parents = await read.getIncomingRelationships(documentId, "child");
    for (;;) {
      for (const parent of parents.results) {
        const files = filesOf(parent);
        if (!files.some((file) => file.id === documentId)) continue;
        if (found !== null && found.id !== parent.header.id) return null;
        found = { id: parent.header.id, files };
      }
      if (parents.next === undefined) return found;
      parents = await parents.next();
    }
  });

  /** Reads documents without a check: only for ids the caller may read. */
  const load = async (readable: string[]): Promise<HostDocument[]> => {
    if (readable.length === 0) return [];
    try {
      return (await read.getMany(readable)).map(asHostDocument);
    } catch {
      // One id names a deleted document, whose entry a drive keeps. Read the rest one by one.
      const each = await Promise.allSettled(readable.map((id) => read.get(id)));
      return each.flatMap((result) =>
        result.status === "fulfilled" ? [asHostDocument(result.value)] : [],
      );
    }
  };

  const documents = async (ids: string[]): Promise<HostDocument[]> =>
    ids.length === 0
      ? []
      : load(await subgraph.filterReadableDocumentIds(ids, request));

  const documentsIn = async (
    driveId: string,
    ids: string[],
  ): Promise<HostDocument[]> => {
    const scope = await drive(driveId);
    if (scope === null) return [];
    const found = await load(ids.filter((id) => scope.ids.has(id)));
    // A drive's list can hold a slug, which the read follows to a document nobody checked.
    return found.filter(({ id }) => scope.ids.has(id));
  };

  const jobs = () => {
    const at = Date.now();
    let seen = jobsSeen.get(subgraph);
    if (seen === undefined || at - seen.at > JOBS_FRESH_MS) {
      // A server that can't list workflows can't tell, and says nothing.
      seen = {
        at,
        look: lookForJobs(subgraph).catch(() => ({
          known: false,
          found: [],
          missing: [],
          outdated: null,
          studios: [],
          needs: [],
          problems: [],
        })),
      };
      jobsSeen.set(subgraph, seen);
    }
    return seen.look;
  };

  /** The runtime's look for this caller, at most once per half minute. */
  const runtime = (found: FoundWorkflow[]) => {
    const at = Date.now();
    const caller = request.user?.address.toLowerCase() ?? "";
    let byCaller = runtimeSeen.get(subgraph);
    if (byCaller === undefined) {
      byCaller = new Map();
      runtimeSeen.set(subgraph, byCaller);
    }
    let seen = byCaller.get(caller);
    if (seen === undefined || at - seen.at > JOBS_FRESH_MS) {
      for (const [key, old] of byCaller) {
        if (at - old.at > JOBS_FRESH_MS) byCaller.delete(key);
      }
      seen = {
        at,
        look: lookAtRuntime(subgraph, request.user, found).catch(() => ({
          runtime: "UNKNOWN" as const,
          problems: [],
        })),
      };
      byCaller.set(caller, seen);
    }
    return seen.look;
  };

  return {
    now,
    missingJobs: () => jobs().then((look) => look.missing),
    outdatedJobs: () => jobs().then((look) => look.outdated),
    jobsSummary: async () => {
      const look = await jobs();
      const live = await runtime(look.found);
      return {
        known: look.known,
        planned: WORKFLOWS.length,
        running: look.known ? WORKFLOWS.length - look.missing.length : 0,
        studios: look.studios,
        needs: look.needs,
        runtime: live.runtime,
        problems: [...live.problems, ...look.problems].sort(
          (a, b) =>
            JOBS_PROBLEM_KINDS.indexOf(a.kind) -
            JOBS_PROBLEM_KINDS.indexOf(b.kind),
        ),
      };
    },
    assertCanRead: async (identifier) => {
      const handle = await subgraph.assertCanRead(identifier, request);
      return subgraph.resolveCanonicalDocumentId(
        handle.fetchIdentifier,
        request,
      );
    },
    driveFiles: async (driveId) => (await drive(driveId))?.files ?? [],
    documents,
    documentsIn,
    callRows: async (driveId, ids) => {
      const scope = await drive(driveId);
      return scope ? callRows(scope.index, scope.readable, ids) : [];
    },
    ruledOutRows: async (driveId, companyIds, callId) => {
      const scope = await drive(driveId);
      if (scope === null) return [];
      const rows = await ruledOutRows(
        scope.index,
        scope.readable,
        companyIds.filter((id) => scope.ids.has(id)),
        callId,
      );
      // A reason that names another drive's call or application isn't this drive's.
      return rows.filter(
        (row) =>
          (row.other_call_id === null || scope.ids.has(row.other_call_id)) &&
          (row.other_application_id === null ||
            scope.ids.has(row.other_application_id)),
      );
    },
    sourceRows: async (driveId) => {
      const scope = await drive(driveId);
      return scope ? sourceRows(scope.index, scope.readable) : [];
    },
    undoRows: async (driveId, documentIds) => {
      const scope = await drive(driveId);
      return scope ? undoRows(scope.index, scope.readable, documentIds) : [];
    },
    page: async (documentId, fileId, page) => {
      const found = await owner(documentId);
      if (found === null) return null;
      return pageRow(
        GrantsFiles.query(found.id, subgraph.relationalDb),
        documentId,
        fileId,
        page,
      );
    },
    settingsFor: async (documentId) => {
      const found = await owner(documentId);
      if (found === null) return null;
      const ids = found.files
        .filter((file) => file.documentType === SETTINGS_TYPE)
        .map((file) => file.id);
      return (await documents(ids)).map(
        (document) => document.state as ReadSettings,
      );
    },
    powerBdUrl: async (documentId) => {
      try {
        const edges = await read.getOutgoingRelationshipEdges(
          documentId,
          POWERBD_RELATIONSHIP,
        );
        const url = edges.results.at(0)?.metadata?.url;
        return typeof url === "string" && /^https?:\/\//i.test(url)
          ? url
          : null;
      } catch {
        return null;
      }
    },
  };
}
