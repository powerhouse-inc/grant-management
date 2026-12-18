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
import type { GrantsHost, HostDocument } from "./host.js";
import {
  callRows,
  pageRow,
  ruledOutRows,
  sourceRows,
  undoRows,
  type Readable,
} from "./queries.js";

const DRIVE_TYPE = "powerhouse/document-drive";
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

  return {
    now,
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
