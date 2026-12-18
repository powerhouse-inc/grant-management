/**
 * The host of the queries on a running Switchboard: the caller's read
 * checks, the reactor's read client and the two processors' tables.
 *
 * Every check goes through Switchboard's authorization policy, so the same
 * code is right on an open local server and on a protected one. A query reads
 * the tables of the grants drive it names, and keeps only the rows of that
 * drive's own files: every processor receives the documents of every drive,
 * and under the open policy the caller's filter matches every row (ADR 0023).
 */
import {
  applyReadableFilter,
  type Context,
  type Subgraph,
} from "@powerhousedao/reactor-api";
import type { DocumentDriveDocument } from "@powerhousedao/shared/document-drive";
import type { PHDocument } from "document-model";
import { isGrantsDrive } from "../../editors/grant-management/kit/drive/grants-drive.js";
import type { ReadSettings } from "../../editors/grant-management/kit/rules/may-read.js";
import { GrantsFiles } from "../../processors/grants-files/processor.js";
import { GrantsIndex } from "../../processors/grants-index/processor.js";
import {
  connectionNeeds,
  type FoundConnection,
  type FoundWorkflow,
  missingWorkflows,
  outdatedWorkflows,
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
  missing: string[];
  outdated: OutdatedJobs | null;
  studios: JobsSummary["studios"];
  needs: JobsSummary["needs"];
};
const STUDIO_EDITOR = "workflow-studio";

const jobsSeen = new WeakMap<
  Subgraph,
  { at: number; look: Promise<JobsLook> }
>();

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
  let page = await subgraph.readClient.find({ type: DRIVE_TYPE });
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

/** Every connection document on the server, by what the top bar needs of it. */
async function connectionsOf(subgraph: Subgraph): Promise<FoundConnection[]> {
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
      found.push((document.state as { global?: FoundWorkflow }).global ?? {});
    }
    if (page.next === undefined) break;
    page = await page.next();
  }
  const version = await ownVersion();
  const outdated = version === null ? null : outdatedWorkflows(found, version);
  return {
    known: true,
    studios: await studiosOf(subgraph).catch(() => []),
    needs: connectionNeeds(
      found,
      await connectionsOf(subgraph).catch(() => []),
    ),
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

export function switchboardHost(
  subgraph: Subgraph,
  request: Context,
  now: () => string = () => new Date().toISOString(),
): GrantsHost {
  const read = request.clients.read;

  /**
   * A grants drive's files, its index and the caller's filter for it, narrowed
   * to its files. Null for a drive with no files, or that isn't a grants drive.
   * One read of the drive and one policy check serve the whole request.
   */
  const drive = once(async (driveId: string) => {
    const files = filesOf(await read.get(driveId));
    if (files.length === 0) return null;
    const ids = files.map((file) => file.id);
    const access = await subgraph.indexAccess(request, driveId);
    const readable: Readable = (query, column) =>
      applyReadableFilter(query.where(column, "in", ids), column, access);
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

  const documents = async (ids: string[]): Promise<HostDocument[]> => {
    if (ids.length === 0) return [];
    const readable = await subgraph.filterReadableDocumentIds(ids, request);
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

  const jobs = () => {
    const at = Date.now();
    let seen = jobsSeen.get(subgraph);
    if (seen === undefined || at - seen.at > JOBS_FRESH_MS) {
      // A server that can't list workflows can't tell, and says nothing.
      seen = {
        at,
        look: lookForJobs(subgraph).catch(() => ({
          known: false,
          missing: [],
          outdated: null,
          studios: [],
          needs: [],
        })),
      };
      jobsSeen.set(subgraph, seen);
    }
    return seen.look;
  };

  return {
    now,
    missingJobs: () => jobs().then((look) => look.missing),
    outdatedJobs: () => jobs().then((look) => look.outdated),
    jobsSummary: () =>
      jobs().then((look) => ({
        known: look.known,
        planned: WORKFLOWS.length,
        running: look.known ? WORKFLOWS.length - look.missing.length : 0,
        studios: look.studios,
        needs: look.needs,
      })),
    assertCanRead: async (identifier) => {
      const handle = await subgraph.assertCanRead(identifier, request);
      return subgraph.resolveCanonicalDocumentId(
        handle.fetchIdentifier,
        request,
      );
    },
    driveFiles: async (driveId) => (await drive(driveId))?.files ?? [],
    documents,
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
