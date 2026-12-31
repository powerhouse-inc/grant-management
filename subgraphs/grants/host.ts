/**
 * What the queries need from the server, as one small interface. Every
 * method answers only with what the caller of the request may read, so a
 * query can't forget the check. A method that takes a drive answers only
 * with that drive's own documents, and a drive that isn't a Grant Management
 * drive (ADR 0023) answers like an empty one. `switchboard.ts` builds it from a request,
 * and the tests build it over an in-memory database.
 */
import type {
  CallsTable,
  RuledOutTable,
  SourcesTable,
  UndosTable,
} from "../../processors/grants-index/schema.js";
import type { ReadSettings } from "../../editors/grant-management/kit/rules/may-read.js";
import type { JobsProblem } from "../../pieces/grants/lib/workflows.js";

export type HostDocument = {
  id: string;
  documentType: string;
  /** The document's shared state. */
  state: unknown;
};

export type GrantsHost = {
  now(): string;
  /**
   * The document's id, when the caller may read it. Otherwise it throws the
   * server's own "forbidden" error, which doesn't say whether the document
   * exists.
   */
  assertCanRead(identifier: string): Promise<string>;
  /** The documents a grants drive lists. The caller must be able to read the drive. */
  driveFiles(driveId: string): Promise<{ id: string; documentType: string }[]>;
  /** The documents among these ids that exist and that the caller may read. */
  documents(ids: string[]): Promise<HostDocument[]>;
  /**
   * The same among a grants drive's own files. One look at the caller's rights
   * serves the whole request, so ask this wherever the drive is known.
   */
  documentsIn(driveId: string, ids: string[]): Promise<HostDocument[]>;
  /** Rows of the drive's calls the caller may read. With ids, only those. */
  callRows(driveId: string, ids?: string[]): Promise<CallsTable[]>;
  /** Why the drive's calls are ruled out for these companies of the drive. */
  ruledOutRows(
    driveId: string,
    companyIds: string[],
    callId?: string,
  ): Promise<RuledOutTable[]>;
  /** Rows of the drive's sources the caller may read. */
  sourceRows(driveId: string): Promise<SourcesTable[]>;
  /** The undos on these documents of a drive. */
  undoRows(driveId: string, documentIds: string[]): Promise<UndosTable[]>;
  /**
   * One page of a file, and how many pages the file has, from the grants drive
   * that holds the document. Null when no grants drive holds it. No check: ask
   * `assertCanRead` first.
   */
  page(
    documentId: string,
    fileId: string,
    page: number,
  ): Promise<{ text: string; pages: number } | null>;
  /**
   * The settings of the grants drive that holds the document. Null when no
   * grants drive holds it: another drive's settings never rule it.
   */
  settingsFor(documentId: string): Promise<ReadSettings[] | null>;
  /**
   * The names of the planned grant workflows this server has no switched-on
   * copy of. Empty when all are there, or when the server can't tell.
   */
  missingJobs(): Promise<string[]>;
  /**
   * The switched-on grant workflows that run another version of the grants
   * piece than this server's package, or null when none do or it can't tell.
   */
  outdatedJobs(): Promise<{
    version: string;
    names: string[];
    pinned: string[];
  } | null>;
  /**
   * How the grant workflows stand on this server, for the top bar: whether
   * the server could look, how many are planned and how many run, and the
   * Workflow Studio drives that hold them.
   */
  jobsSummary(): Promise<JobsSummary>;
  /** The link to the Power BD record a migrated call came from, when any. */
  powerBdUrl(documentId: string): Promise<string | null>;
};

/** How the grant workflows stand on a server. */
export type JobsSummary = {
  /** False when the server couldn't list its workflows, so nothing below is known. */
  known: boolean;
  planned: number;
  /** Planned workflows with a switched-on copy. */
  running: number;
  /** The Workflow Studio drives holding Grant workflows, else every one the server has. */
  studios: Array<{ slug: string | null; name: string }>;
  /**
   * The connections the switched-on grant workflows use whose check hasn't
   * passed, such as the Grants connection while its model key is missing.
   */
  needs: Array<{ name: string; problem: string | null }>;
  /**
   * Whether this Switchboard runs workflows at all: OFF when workflows are
   * switched off here or another process holds them, so no trigger fires.
   * UNKNOWN when the server can't say.
   */
  runtime: "RUNNING" | "OFF" | "UNKNOWN";
  /**
   * What stops or troubles the switched-on grant workflows, worst first: a
   * schedule that stopped firing, a publisher without access, a deleted
   * connection, runs that all failed, two copies of one job, a workflow
   * built from an older plan. The runtime's part is only what the caller
   * may read of the workflows (ADR 0036).
   */
  problems: JobsProblem[];
};
