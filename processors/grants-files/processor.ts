/**
 * The files processor: fetches and stores the files of calls, and splits
 * the files of calls and of evidence into pages of text.
 *
 * It acts on three operations. `ADD_CALL_FILE` fetches a file from its link,
 * or reads an uploaded copy. `REQUEST_FETCH` fetches the files the call
 * still waits for. `REQUEST_FILE_READING` reads an evidence file. It answers
 * through the models' own operations, `setFileCopy` and `setFileText`.
 *
 * There is one copy, built for the Grant Management drive, with one namespace.
 * It still receives the evidence of every company drive.
 *
 * It never throws, because an error stops a processor until an admin
 * restarts it. A failure is written on the file.
 *
 * The same operation twice changes nothing: the `files` table remembers
 * which request each file last answered. A delivery waits for its fetches,
 * so the host moves on only once the answer is sent.
 */
import {
  deletedDocumentId,
  RelationalDbProcessor,
} from "@powerhousedao/shared/processors";
import type { OperationWithContext } from "document-model";
import { up } from "./migrations.js";
import type { DB } from "./schema.js";
import {
  EVIDENCE_FILE_ID,
  fetchCallFile,
  readCallCopy,
  readEvidenceFile,
  type FilesPorts,
  type PagesRecord,
} from "./work.js";

export const CALL_TYPE = "grant-management/call";
export const EVIDENCE_TYPE = "grant-management/evidence";

const NAMESPACE = "GrantsFiles";

type CallFile = {
  id: string;
  name: string;
  url?: string | null;
  copy?: string | null;
  pages?: number | null;
  problem?: string | null;
};

type CallState = {
  files: CallFile[];
  fetchAskedAt?: string | null;
  fetchWaitsFor?: string[];
};

type EvidenceState = {
  file?: { ref: string; name: string; mimeType?: string | null } | null;
  readAskedAt?: string | null;
  pages?: number | null;
  problem?: string | null;
};

/** What the processor needs from outside, minus the pages table, which is its own. */
export type GrantsFilesPorts = Omit<FilesPorts, "savePages">;

export class GrantsFiles extends RelationalDbProcessor<DB> {
  /** One namespace for all drives, so the pages exist once. */
  static override getNamespace(_driveId: string): string {
    return NAMESPACE;
  }

  /** Set by the factory. Without it the processor only deletes pages. */
  ports: GrantsFilesPorts | null = null;

  /** What went wrong last, for a test or a log reader. Empty when all is well. */
  lastFailure: string | null = null;

  async onOperations(operations: OperationWithContext[]): Promise<void> {
    for (const entry of operations) {
      try {
        if (await this.apply(entry)) return;
      } catch (error) {
        this.lastFailure = `${entry.context.documentId}: ${error instanceof Error ? error.message : String(error)}`;
        console.error(
          `[grants-files] Could not handle an operation of ${this.lastFailure}`,
        );
      }
    }
  }

  /** Handles one operation. True when the namespace is gone and nothing more can be written. */
  private async apply({
    operation,
    context,
  }: OperationWithContext): Promise<boolean> {
    const deleted = deletedDocumentId({ operation, context });
    if (deleted !== undefined) {
      // The Grant Management drive is gone, and the pages with it.
      if (deleted === this._driveId) {
        await this.dropNamespace();
        return true;
      }
      await this.deleteDocumentRows(deleted);
      return false;
    }
    if (context.scope !== "global" || !context.resultingState) return false;
    const type = operation.action.type;
    const documentId = context.documentId;

    if (context.documentType === CALL_TYPE) {
      if (
        type !== "ADD_CALL_FILE" &&
        type !== "REQUEST_FETCH" &&
        type !== "SET_FILE_COPY"
      ) {
        return false;
      }
      const state = this.stateOf<CallState>(context.resultingState);
      const input = operation.action.input as { id?: string; at?: string };
      if (state === null) return false;
      if (type === "REQUEST_FETCH") {
        // Only the request the call still waits on. An older one was answered or replaced.
        if (input.at === undefined || state.fetchAskedAt !== input.at)
          return false;
        for (const fileId of state.fetchWaitsFor ?? []) {
          const file = state.files.find((each) => each.id === fileId);
          if (file?.url == null) continue;
          if (await this.answered(documentId, file.id, input.at)) continue;
          await this.fetch(documentId, file, input.at);
        }
        return false;
      }
      const file = state.files.find((each) => each.id === input.id);
      // A refused operation left no file behind.
      if (file === undefined) return false;
      await this.settle(documentId, file, operation.timestampUtcMs);
      return false;
    }

    if (context.documentType === EVIDENCE_TYPE) {
      if (type !== "REQUEST_FILE_READING" && type !== "SET_FILE") return false;
      const state = this.stateOf<EvidenceState>(context.resultingState);
      if (state === null) return false;
      const held = await this.held(documentId, EVIDENCE_FILE_ID);
      const file = state.file ?? null;
      // A different file replaced the one the pages came from.
      if (held !== undefined && held.ref !== (file?.ref ?? null)) {
        await this.deleteDocumentRows(documentId);
      }
      if (type === "SET_FILE" || file === null || this.ports === null)
        return false;
      const input = operation.action.input as { at?: string };
      const waiting =
        state.readAskedAt != null && state.readAskedAt === input.at;
      const kept = held !== undefined && held.ref === file.ref;
      if (waiting) {
        if (kept && held.asked_at === input.at) return false;
        await readEvidenceFile(this.withPages(), {
          evidenceId: documentId,
          file,
          askedAt: state.readAskedAt as string,
        });
      } else if (!kept && state.readAskedAt == null) {
        // The reading was answered before, and the pages are gone: build them again and say nothing.
        await readEvidenceFile(this.withPages(), {
          evidenceId: documentId,
          file,
          askedAt: input.at ?? operation.timestampUtcMs,
          report: false,
        });
      }
    }
    return false;
  }

  /**
   * Brings one file of a call to rest: fetched if it never was, its copy
   * read if the pages are missing. A file that was handled is left alone.
   */
  private async settle(
    callId: string,
    file: CallFile,
    askedAt: string,
  ): Promise<void> {
    if (this.ports === null) return;
    const held = await this.held(callId, file.id);
    const copy = file.copy ?? null;
    if (copy === null) {
      // Fetched once already, or it failed and the call says so.
      if (held !== undefined || file.problem != null || file.url == null)
        return;
      await this.fetch(callId, file, askedAt);
      return;
    }
    if (held?.ref === copy) return;
    await readCallCopy(this.withPages(), {
      callId,
      file: { ...file, copy },
      askedAt,
      // The call already knows the result: these are only the pages, built again.
      report: file.pages == null && file.problem == null,
    });
  }

  private async fetch(
    callId: string,
    file: CallFile,
    askedAt: string,
  ): Promise<void> {
    if (this.ports === null) return;
    await fetchCallFile(this.withPages(), {
      callId,
      file: { id: file.id, name: file.name, url: file.url as string },
      askedAt,
    });
  }

  private held(documentId: string, fileId: string) {
    return this.relationalDb
      .selectFrom("files")
      .select(["ref", "asked_at"])
      .where("document_id", "=", documentId)
      .where("file_id", "=", fileId)
      .executeTakeFirst();
  }

  /** Whether this file already answered this very request. */
  private async answered(
    documentId: string,
    fileId: string,
    askedAt: string,
  ): Promise<boolean> {
    const held = await this.held(documentId, fileId);
    return held?.asked_at === askedAt;
  }

  private stateOf<State>(resultingState: string): State | null {
    const parsed = JSON.parse(resultingState) as { global?: State } | null;
    return parsed?.global ?? null;
  }

  private withPages(): FilesPorts {
    return {
      ...(this.ports as GrantsFilesPorts),
      savePages: (record) => this.savePages(record),
    };
  }

  /** Replaces a file's pages and its row in one step, so a reader never sees half a file. */
  async savePages(record: PagesRecord): Promise<void> {
    const pages = record.pages.map((text, index) => ({
      document_id: record.documentId,
      file_id: record.fileId,
      page: index + 1,
      // Postgres can't store a zero byte in text.
      text: text.replaceAll("\u0000", ""),
    }));
    const values = {
      ref: record.ref,
      kind: record.kind,
      pages: pages.length,
      problem: record.problem,
      asked_at: record.askedAt,
      read_at: (this.ports as GrantsFilesPorts).now(),
    };
    await this.relationalDb.transaction().execute(async (trx) => {
      // A fetch that failed keeps the pages of the copy we still hold.
      if (record.ref !== null) {
        await trx
          .deleteFrom("pages")
          .where("document_id", "=", record.documentId)
          .where("file_id", "=", record.fileId)
          .execute();
        // In parts, so one statement never carries a whole book.
        for (let at = 0; at < pages.length; at += 50) {
          await trx
            .insertInto("pages")
            .values(pages.slice(at, at + 50))
            .execute();
        }
      }
      const kept =
        record.ref === null
          ? { problem: values.problem, asked_at: values.asked_at }
          : values;
      await trx
        .insertInto("files")
        .values({
          document_id: record.documentId,
          file_id: record.fileId,
          ...values,
        })
        .onConflict((oc) =>
          oc.columns(["document_id", "file_id"]).doUpdateSet(kept),
        )
        .execute();
    });
  }

  onDisconnect(): Promise<void> {
    return Promise.resolve();
  }

  override async initAndUpgrade(): Promise<void> {
    await up(this.relationalDb);
  }
}
