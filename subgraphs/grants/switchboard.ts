/**
 * The host of the queries on a running Switchboard: the caller's read
 * checks, the reactor's read client and the two processors' tables.
 *
 * Every check goes through Switchboard's authorization policy, so the same
 * code is right on an open local server and on a protected one. Rows of the
 * index are narrowed with the caller's filter for the Grant Management drive, and
 * undos with the filter for the company drive.
 */
import {
  applyReadableFilter,
  type Context,
  type ReadableFilter,
  type Subgraph,
} from "@powerhousedao/reactor-api";
import type { PHDocument } from "document-model";
import type { ReadSettings } from "../../editors/grant-management/kit/rules/may-read.js";
import { GrantsFiles } from "../../processors/grants-files/processor.js";
import { GrantsIndex } from "../../processors/grants-index/processor.js";
import {
  CALLS_DRIVE_SLUG,
  type GrantsHost,
  type HostDocument,
} from "./host.js";
import {
  callRows,
  pageRow,
  ruledOutRows,
  sourceRows,
  undoRows,
  type Readable,
} from "./queries.js";

const SETTINGS_TYPE = "grant-management/settings";
const POWERBD_RELATIONSHIP = "powerbd-opportunity";

type DriveState = {
  global?: { nodes?: { id: string; kind: string; documentType?: string }[] };
};

/** The documents a drive lists as files. */
function filesOf(drive: PHDocument): { id: string; documentType: string }[] {
  const nodes = (drive.state as DriveState).global?.nodes ?? [];
  return nodes.flatMap((node) =>
    node.kind === "file" && node.documentType
      ? [{ id: node.id, documentType: node.documentType }]
      : [],
  );
}

const asHostDocument = (document: PHDocument): HostDocument => ({
  id: document.header.id,
  documentType: document.header.documentType,
  state: (document.state as { global?: unknown }).global,
});

const narrowedBy =
  (filter: ReadableFilter): Readable =>
  (query, column) =>
    applyReadableFilter(query, column, filter);

export function switchboardHost(
  subgraph: Subgraph,
  request: Context,
  now: () => string = () => new Date().toISOString(),
): GrantsHost {
  const read = request.clients.read;
  // Both processors keep one namespace for all drives, so the drive id is not used.
  const index = () => GrantsIndex.query("", subgraph.relationalDb);
  const files = () => GrantsFiles.query("", subgraph.relationalDb);

  let calls: Promise<Readable> | undefined;
  /** The caller's filter for the Grant Management drive. No drive, or no access, reads no row. */
  const callsReadable = () => {
    calls ??= (async () => {
      try {
        const driveId = await subgraph.resolveCanonicalDocumentId(
          CALLS_DRIVE_SLUG,
          request,
        );
        return narrowedBy(await subgraph.indexAccess(request, driveId));
      } catch {
        return narrowedBy({ kind: "none" });
      }
    })();
    return calls;
  };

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
    driveFiles: async (driveId) => filesOf(await read.get(driveId)),
    documents,
    callRows: async (ids) => callRows(index(), await callsReadable(), ids),
    ruledOutRows: async (companyIds, callId) =>
      ruledOutRows(index(), await callsReadable(), companyIds, callId),
    sourceRows: async () => sourceRows(index(), await callsReadable()),
    undoRows: async (driveId, documentIds) =>
      undoRows(
        index(),
        narrowedBy(await subgraph.indexAccess(request, driveId)),
        documentIds,
      ),
    page: (documentId, fileId, page) =>
      pageRow(files(), documentId, fileId, page),
    settingsFor: async (documentId) => {
      const drives = await read.getIncomingRelationships(documentId, "child");
      const ids = drives.results.flatMap((drive) =>
        filesOf(drive)
          .filter((file) => file.documentType === SETTINGS_TYPE)
          .map((file) => file.id),
      );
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
