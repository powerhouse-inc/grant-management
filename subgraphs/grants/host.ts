/**
 * What the queries need from the server, as one small interface. Every
 * method answers only with what the caller of the request may read, so a
 * query can't forget the check. `switchboard.ts` builds it from a request,
 * and the tests build it over an in-memory database.
 */
import type {
  CallsTable,
  RuledOutTable,
  SourcesTable,
  UndosTable,
} from "../../processors/grants-index/schema.js";
import type { ReadSettings } from "../../editors/grant-management/kit/rules/may-read.js";

export const CALLS_DRIVE_SLUG = "grant-management";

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
  /** The documents a drive lists. The caller must be able to read the drive. */
  driveFiles(driveId: string): Promise<{ id: string; documentType: string }[]>;
  /** The documents among these ids that exist and that the caller may read. */
  documents(ids: string[]): Promise<HostDocument[]>;
  /** Rows of calls the caller may read. With ids, only those. */
  callRows(ids?: string[]): Promise<CallsTable[]>;
  /** Why calls are ruled out for these companies, for calls the caller may read. */
  ruledOutRows(companyIds: string[], callId?: string): Promise<RuledOutTable[]>;
  sourceRows(): Promise<SourcesTable[]>;
  /** The undos on these documents of a drive. */
  undoRows(driveId: string, documentIds: string[]): Promise<UndosTable[]>;
  /** One page of a file, and how many pages the file has. No check: ask `assertCanRead` first. */
  page(
    documentId: string,
    fileId: string,
    page: number,
  ): Promise<{ text: string; pages: number } | null>;
  /** The settings of every drive that holds the document. */
  settingsFor(documentId: string): Promise<ReadSettings[]>;
  /** The link to the Power BD record a migrated call came from, when any. */
  powerBdUrl(documentId: string): Promise<string | null>;
};
