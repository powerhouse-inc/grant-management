/**
 * The files processor: fetches and stores the files of calls, and splits
 * the files of calls and of evidence into pages of text.
 *
 * It acts on three operations. `ADD_CALL_FILE` fetches a file from its link,
 * or reads an uploaded copy. When the fetched file is the call's web page,
 * the documents it links to are added as files of the call (ADR 0028), and
 * their own `ADD_CALL_FILE` fetches them. `REQUEST_FETCH` fetches the files the call
 * still waits for. `REQUEST_FILE_READING` reads an evidence file. It answers
 * through the models' own operations, `setFileCopy` and `setFileText`.
 *
 * A fetch never trades a good copy for a worse one, and says whether its
 * text is new, so only new words ask for a reading (ADR 0033). A report that
 * didn't arrive is sent again: on a later delivery, and from the `files`
 * table whenever the call is touched and its file still lacks it.
 *
 * The factory builds one for every Grant Management drive (ADR 0023), each
 * with its drive's own namespace. The host gives every processor the
 * documents of every drive, so this one acts only for documents its own
 * drive holds: with two Grant Management drives a file is still fetched and
 * written once. It learns a document's drive from the reactor's `child`
 * relationships, and from the drive operations that add one. A document whose
 * drive isn't known yet, because its operations came before the drive listed
 * it, waits in the `pending` table. It is handled from its latest state when
 * this drive adds it, or when a later delivery finds it in this drive. A
 * document another drive holds is left to that drive's processor.
 *
 * It never throws, because an error stops a processor until an admin
 * restarts it. A failure is written on the file.
 *
 * The same operation twice changes nothing: the `files` table remembers
 * which request each file last answered. A delivery waits for its fetches,
 * so the host moves on only once the answer is sent.
 */
import { deletedDocumentId } from "@powerhousedao/shared/processors";
import type { Action, OperationWithContext } from "document-model";
import { GrantCall } from "../../document-models/grant-call/index.js";
import type { FileKind } from "../../editors/grant-management/kit/files/index.js";
import { CaughtUpProcessor, type FoundDocument } from "../shared/caught-up.js";
import { up } from "./migrations.js";
import type { DB } from "./schema.js";
import {
  EVIDENCE_FILE_ID,
  fetchCallFile,
  readCallCopy,
  readEvidenceFile,
  type FilesPorts,
  type HeldCopy,
  type PagesRecord,
} from "./work.js";

export const CALL_TYPE = "grant-management/call";
export const EVIDENCE_TYPE = "grant-management/evidence";
export const DRIVE_TYPE = "powerhouse/document-drive";

/** The operations this processor answers or tidies up after, by document type. */
const HANDLED: Readonly<Partial<Record<string, readonly string[]>>> = {
  [CALL_TYPE]: [
    "ADD_CALL_FILE",
    "REQUEST_FETCH",
    "SET_FILE_COPY",
    // The reading waits for every file, so asking for one is when a lost report matters.
    "REQUEST_READING",
  ],
  [EVIDENCE_TYPE]: ["REQUEST_FILE_READING", "SET_FILE"],
};

/** How often a later delivery looks again at the documents that wait for their drive. */
export const RECHECK_MS = 60_000;

/** Whose a document is: this processor's drive's, another drive's, or nobody's yet. */
type Holder = "ours" | "other" | "unknown";

/** What a file of a call will show once a report this processor sent arrives. */
type Expected = { copy?: string; problem: string | null };

const fileKey = (documentId: string, fileId: string) =>
  `${documentId}\u0000${fileId}`;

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

/** How the processor learns which drives hold a document. */
export type DriveReads = {
  /** The ids of the drives that hold the document as a file. Empty while none does. */
  holdersOf: (documentId: string) => Promise<string[]>;
};

export class GrantsFiles extends CaughtUpProcessor<DB> {
  protected override readonly projection = 1;
  protected override readonly caughtUpTypes = [CALL_TYPE, EVIDENCE_TYPE];

  /**
   * One namespace per drive, named here rather than from the class name,
   * which a bundler may change. The subgraph opens it with
   * `GrantsFiles.query(driveId)`. Before ADR 0023 all drives shared one
   * namespace. A new namespace is filled from the documents: the pages from
   * the copies already stored, without fetching or reporting again.
   */
  static override getNamespace(driveId: string): string {
    return `GrantsFiles_${driveId.replaceAll("-", "_")}`;
  }

  /** Set by the factory. Without it the processor only deletes pages. */
  ports: GrantsFilesPorts | null = null;

  /** Set by the factory. Without it no document is known to be this drive's, so each one waits. */
  drives: DriveReads | null = null;

  /** What went wrong last, for a test or a log reader. Empty when all is well. */
  lastFailure: string | null = null;

  /** The drive each document was found in. A document in no drive yet isn't kept here. */
  private readonly holders = new Map<string, "ours" | "other">();

  /** The documents in the `pending` table, read from it when first needed. */
  private waiting: Set<string> | null = null;

  /** When a delivery last looked at the waiting documents, in ms. */
  private lastRecheck = Number.NEGATIVE_INFINITY;

  /**
   * The reports sent that a call doesn't show yet. A state delivered before
   * one arrives is older than what we know, so its file is left alone.
   */
  private readonly awaiting = new Map<string, Expected>();

  /** The reports that couldn't be sent, by file, the latest of each. Tried again on a later delivery. */
  private readonly unsent = new Map<
    string,
    { documentId: string; action: Action }
  >();

  /**
   * A call or an evidence file that changed while no processor listened:
   * what its operations would have done, from its state as it is now.
   */
  protected override async takeIn(document: FoundDocument): Promise<void> {
    const { id, documentType, at } = document;
    const holder = await this.holderOf(id);
    if (holder === "other") return this.forgetPending(id);
    if (holder === "ours") {
      await this.forgetPending(id);
      return this.settleState(id, documentType, document.state, at);
    }
    await this.keepPending(id, documentType, {
      state: JSON.stringify({ global: document.state }),
      index: document.head - 1,
      at,
    });
  }

  protected override async indexed(): Promise<string[]> {
    const rows = await Promise.all(
      (["files", "pages", "pending"] as const).map((table) =>
        this.relationalDb
          .selectFrom(table)
          .select("document_id")
          .distinct()
          .execute(),
      ),
    );
    return rows.flat().map((row) => row.document_id);
  }

  protected override async takeOut(documentId: string): Promise<void> {
    this.holders.delete(documentId);
    await this.deleteDocumentRows(documentId);
    this.waiting?.delete(documentId);
  }

  protected override async deliver(
    operations: OperationWithContext[],
  ): Promise<void> {
    if (this.ports !== null) {
      const now = Date.parse(this.ports.now());
      if (now - this.lastRecheck >= RECHECK_MS) {
        this.lastRecheck = now;
        await this.recheckPending();
        await this.sendUnsent();
      }
    }
    for (const entry of operations) {
      try {
        if (await this.apply(entry)) return;
      } catch (error) {
        this.failed.add(entry.context.documentId);
        this.fail(entry.context.documentId, error);
      }
    }
  }

  /**
   * Looks again for the drive of each document that waits for one. Those in
   * this drive are handled, those in another drive are let go, and the rest
   * keep waiting. Runs on a later delivery, at most every `RECHECK_MS`.
   */
  async recheckPending(): Promise<void> {
    try {
      for (const documentId of [...(await this.pending())]) {
        const holder = await this.holderOf(documentId);
        if (holder === "ours") await this.settlePending(documentId);
        else if (holder === "other") await this.forgetPending(documentId);
      }
    } catch (error) {
      this.fail("the documents that wait for their drive", error);
    }
  }

  /** Handles one operation. True when the namespace is gone and nothing more can be written. */
  private async apply({
    operation,
    context,
  }: OperationWithContext): Promise<boolean> {
    const deleted = deletedDocumentId({ operation, context });
    if (deleted !== undefined) {
      // This processor's drive is gone, and its pages with it.
      if (deleted === this._driveId) {
        this.ended = true;
        await this.dropNamespace();
        this.waiting = null;
        return true;
      }
      this.holders.delete(deleted);
      await this.deleteDocumentRows(deleted);
      this.waiting?.delete(deleted);
      return false;
    }

    const joined = this.joinedDrive({ operation, context });
    if (joined !== undefined && (await this.pending()).has(joined)) {
      await this.settlePending(joined);
    }

    if (context.scope !== "global" || !context.resultingState) return false;
    const { documentId, documentType, resultingState } = context;
    const type = operation.action.type;
    const handled = HANDLED[documentType];
    if (handled === undefined) return false;
    if (!handled.includes(type)) {
      // Keep a waiting document's latest state, so it's handled from that.
      if ((await this.pending()).has(documentId)) {
        await this.relationalDb
          .updateTable("pending")
          .set({ state: resultingState, op_index: operation.index })
          .where("document_id", "=", documentId)
          .where("op_index", "<=", operation.index)
          .execute();
      }
      return false;
    }

    const holder = await this.holderOf(documentId);
    if (holder === "other") {
      await this.forgetPending(documentId);
      return false;
    }
    if (holder === "unknown" || (await this.pending()).has(documentId)) {
      await this.keepPending(documentId, documentType, {
        state: resultingState,
        index: operation.index,
        at: operation.timestampUtcMs,
      });
      // It waited, and now it's known: its latest state covers this operation too.
      if (holder === "ours") await this.settlePending(documentId);
      return false;
    }

    const input = operation.action.input as { id?: string; at?: string };
    if (documentType === CALL_TYPE) {
      const state = this.stateOf<CallState>(resultingState);
      if (state === null) return false;
      if (type === "REQUEST_FETCH") {
        // Only the request the call still waits on. An older one was answered or replaced.
        if (input.at === undefined || state.fetchAskedAt !== input.at)
          return false;
        await this.answerFetch(documentId, state, input.at);
        return false;
      }
      // Every file, so one whose report was lost is brought to rest too.
      for (const file of state.files) {
        await this.settle(
          documentId,
          file,
          operation.timestampUtcMs,
          state.files,
        );
      }
      return false;
    }

    const state = this.stateOf<EvidenceState>(resultingState);
    if (state === null) return false;
    await this.onEvidence(documentId, state, {
      reading: type === "REQUEST_FILE_READING",
      at: input.at,
      timestamp: operation.timestampUtcMs,
    });
    return false;
  }

  /**
   * The document a drive operation puts in this processor's drive, if any.
   * Also forgets what a removal from this drive made out of date.
   */
  private joinedDrive({
    operation,
    context,
  }: OperationWithContext): string | undefined {
    const { type, input } = operation.action;
    if (type === "ADD_RELATIONSHIP" || type === "REMOVE_RELATIONSHIP") {
      const edge = input as {
        sourceId?: string;
        targetId?: string;
        relationshipType?: string;
      };
      if (
        edge.relationshipType !== "child" ||
        edge.sourceId !== this._driveId ||
        typeof edge.targetId !== "string"
      ) {
        return undefined;
      }
      if (type === "REMOVE_RELATIONSHIP") {
        this.holders.delete(edge.targetId);
        return undefined;
      }
      this.holders.set(edge.targetId, "ours");
      return edge.targetId;
    }
    if (
      context.documentType !== DRIVE_TYPE ||
      context.documentId !== this._driveId
    ) {
      return undefined;
    }
    const nodeId = (input as { id?: unknown } | null)?.id;
    if (type === "DELETE_NODE") {
      // A folder takes its files with it, and which ones isn't known here: ask the reactor again.
      this.holders.clear();
      return undefined;
    }
    if (type !== "ADD_FILE" || typeof nodeId !== "string") return undefined;
    this.holders.set(nodeId, "ours");
    return nodeId;
  }

  /** Whose a document is. Asks the reactor once, then remembers a drive it found. */
  private async holderOf(documentId: string): Promise<Holder> {
    const known = this.holders.get(documentId);
    if (known !== undefined) return known;
    if (this.drives === null) return "unknown";
    let found: string[];
    try {
      found = await this.drives.holdersOf(documentId);
    } catch (error) {
      // The reactor couldn't say. The document waits, and a later delivery asks again.
      this.fail(`the drive of ${documentId}`, error);
      return "unknown";
    }
    if (this._driveId !== undefined && found.includes(this._driveId)) {
      this.holders.set(documentId, "ours");
      return "ours";
    }
    if (found.length > 0) {
      this.holders.set(documentId, "other");
      return "other";
    }
    return "unknown";
  }

  private async pending(): Promise<Set<string>> {
    if (this.waiting === null) {
      const rows = await this.relationalDb
        .selectFrom("pending")
        .select("document_id")
        .execute();
      this.waiting = new Set(rows.map((row) => row.document_id));
    }
    return this.waiting;
  }

  /**
   * Keeps a document whose drive isn't known yet, with its latest state. An
   * operation delivered again carries an older state, which never replaces
   * a newer one.
   */
  private async keepPending(
    documentId: string,
    documentType: string,
    seen: { state: string; index: number; at: string },
  ): Promise<void> {
    const values = {
      document_type: documentType,
      state: seen.state,
      op_index: seen.index,
      seen_at: seen.at,
    };
    await this.relationalDb
      .insertInto("pending")
      .values({ document_id: documentId, ...values })
      .onConflict((oc) =>
        oc
          .column("document_id")
          .doUpdateSet(values)
          .where("pending.op_index", "<=", seen.index),
      )
      .execute();
    (await this.pending()).add(documentId);
  }

  private async forgetPending(documentId: string): Promise<void> {
    if (!(await this.pending()).has(documentId)) return;
    await this.relationalDb
      .deleteFrom("pending")
      .where("document_id", "=", documentId)
      .execute();
    this.waiting?.delete(documentId);
  }

  /**
   * Handles a waiting document of this drive from its latest state: what
   * every operation it waited with would have done. A file that was handled
   * is left alone, so this is safe to repeat.
   */
  private async settlePending(documentId: string): Promise<void> {
    const row = await this.relationalDb
      .selectFrom("pending")
      .selectAll()
      .where("document_id", "=", documentId)
      .executeTakeFirst();
    await this.forgetPending(documentId);
    if (row === undefined) return;
    await this.settleState(
      documentId,
      row.document_type,
      this.stateOf(row.state),
      row.seen_at,
    );
  }

  /** What every operation up to this state would have done, last changed `at`. */
  private async settleState(
    documentId: string,
    documentType: string,
    found: unknown,
    at: string,
  ): Promise<void> {
    if (found == null) return;
    if (documentType === CALL_TYPE) {
      const state = found as CallState;
      const askedAt = state.fetchAskedAt ?? null;
      const asked = askedAt === null ? [] : (state.fetchWaitsFor ?? []);
      if (askedAt !== null) await this.answerFetch(documentId, state, askedAt);
      for (const file of state.files) {
        if (!asked.includes(file.id)) {
          await this.settle(documentId, file, at, state.files);
        }
      }
      return;
    }
    const state = found as EvidenceState;
    // A file that was never asked to be read has no pages to build.
    const asked =
      state.readAskedAt != null || state.pages != null || state.problem != null;
    await this.onEvidence(documentId, state, {
      reading: asked,
      at: state.readAskedAt ?? undefined,
      timestamp: at,
    });
  }

  /** Fetches the files a call's request still waits for, each once. */
  private async answerFetch(
    callId: string,
    state: CallState,
    askedAt: string,
  ): Promise<void> {
    for (const fileId of state.fetchWaitsFor ?? []) {
      const file = state.files.find((each) => each.id === fileId);
      if (file?.url == null) continue;
      if (await this.answered(callId, file.id, askedAt)) continue;
      await this.fetch(
        callId,
        file,
        askedAt,
        state.files,
        await this.heldCopy(callId, file, askedAt),
      );
    }
  }

  /**
   * The copy the call holds of a file, with the pages it was read into, to
   * compare a new fetch with. When the pages are of another copy, they are
   * built again from the call's copy first. A copy we reported that the
   * state doesn't show yet is the one the call will hold.
   */
  private async heldCopy(
    callId: string,
    file: CallFile,
    askedAt: string,
  ): Promise<HeldCopy | null> {
    let row = await this.held(callId, file.id);
    const copy =
      this.isAwaited(callId, file) && row?.ref != null
        ? row.ref
        : (file.copy ?? null);
    if (copy === null) return null;
    if (row?.ref !== copy) {
      await readCallCopy(this.withPages(), {
        callId,
        file: { ...file, copy },
        askedAt: row?.asked_at ?? askedAt,
        report: false,
      });
      row = await this.held(callId, file.id);
    }
    if (row?.ref !== copy) return { copy, kind: null, pages: null };
    const pages = await this.relationalDb
      .selectFrom("pages")
      .select("text")
      .where("document_id", "=", callId)
      .where("file_id", "=", file.id)
      .orderBy("page")
      .execute();
    return {
      copy,
      kind: (row.kind ?? null) as FileKind | null,
      pages: pages.map((page) => page.text),
    };
  }

  /**
   * An evidence file: drops the pages of a file that was replaced, and
   * reads the file when a reading is asked for or its pages are gone.
   */
  private async onEvidence(
    documentId: string,
    state: EvidenceState,
    request: { reading: boolean; at: string | undefined; timestamp: string },
  ): Promise<void> {
    const held = await this.held(documentId, EVIDENCE_FILE_ID);
    const file = state.file ?? null;
    // A different file replaced the one the pages came from.
    if (held !== undefined && held.ref !== (file?.ref ?? null)) {
      await this.deleteDocumentRows(documentId);
    }
    if (!request.reading || file === null || this.ports === null) return;
    const waiting =
      state.readAskedAt != null && state.readAskedAt === request.at;
    const kept = held !== undefined && held.ref === file.ref;
    if (waiting) {
      if (kept && held.asked_at === request.at) return;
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
        askedAt: request.at ?? request.timestamp,
        report: false,
      });
    }
  }

  private fail(what: string, error: unknown): void {
    this.lastFailure = `${what}: ${error instanceof Error ? error.message : String(error)}`;
    console.error(`[grants-files] Could not handle ${this.lastFailure}`);
  }

  /**
   * Brings one file of a call to rest: fetched if it never was, its copy
   * read if the pages are missing, and what we hold sent again if the call
   * never got it. A file that was handled is left alone, and so is one
   * whose last report the state doesn't show yet.
   */
  private async settle(
    callId: string,
    file: CallFile,
    askedAt: string,
    files: readonly CallFile[],
  ): Promise<void> {
    if (this.ports === null) return;
    if (this.isAwaited(callId, file)) return;
    const held = await this.held(callId, file.id);
    const copy = file.copy ?? null;
    if (copy === null) {
      if (file.url == null) return;
      if (held === undefined) {
        // Never fetched here. One the call says failed is left for a request to fetch.
        if (file.problem == null)
          await this.fetch(callId, file, askedAt, files);
        return;
      }
      // Fetched once already. A copy, or a failure the call doesn't show, was never reported.
      if (held.ref !== null || file.problem == null) {
        await this.resend(callId, file.id, held);
      }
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
    files: readonly CallFile[],
    held: HeldCopy | null = null,
  ): Promise<void> {
    if (this.ports === null) return;
    await fetchCallFile(this.withPages(), {
      callId,
      file: { id: file.id, name: file.name, url: file.url as string },
      askedAt,
      known: files.map((each) => ({ id: each.id, url: each.url })),
      held,
    });
  }

  /** Sends again what the `files` table holds for a file whose report the call never got. */
  private async resend(
    callId: string,
    fileId: string,
    held: { ref: string | null; pages: number; problem: string | null },
  ): Promise<void> {
    const action =
      held.ref === null
        ? GrantCall.actions.setFileCopy({
            id: fileId,
            problem: held.problem ?? "The file couldn't be fetched.",
            copiedAt: (this.ports as GrantsFilesPorts).now(),
          })
        : GrantCall.actions.setFileCopy({
            id: fileId,
            copy: held.ref as `attachment://v1:${string}`,
            pages: held.pages,
            problem: held.problem,
            copiedAt: (this.ports as GrantsFilesPorts).now(),
            // The call never had this file's text.
            newText: held.pages > 0 && held.problem === null,
          });
    try {
      await this.dispatch(callId, [action]);
    } catch (error) {
      this.fail(`the report on ${callId}/${fileId}`, error);
    }
  }

  /**
   * Sends actions through the host, and remembers what a report should
   * show once it arrives, or the report that couldn't be sent.
   */
  private async dispatch(documentId: string, actions: Action[]): Promise<void> {
    const reports = actions.flatMap((action) =>
      action.type === "SET_FILE_COPY"
        ? [
            {
              action,
              input: action.input as {
                id: string;
                copy?: string | null;
                problem?: string | null;
              },
            },
          ]
        : [],
    );
    try {
      await (this.ports as GrantsFilesPorts).dispatch(documentId, actions);
    } catch (error) {
      // What waits to be sent again is lost with this process: the next start looks.
      this.failed.add(documentId);
      for (const { action, input } of reports) {
        this.unsent.set(fileKey(documentId, input.id), { documentId, action });
      }
      throw error;
    }
    for (const { input } of reports) {
      const key = fileKey(documentId, input.id);
      this.unsent.delete(key);
      if (input.copy != null) {
        this.awaiting.set(key, {
          copy: input.copy,
          problem: input.problem ?? null,
        });
      } else if (input.problem != null) {
        this.awaiting.set(key, { problem: input.problem });
      }
    }
  }

  /** Sends again, in order, the reports that couldn't be sent. */
  private async sendUnsent(): Promise<void> {
    for (const [key, { documentId, action }] of [...this.unsent]) {
      // A later report of the same file may have gone out meanwhile.
      if (this.unsent.get(key)?.action !== action) continue;
      try {
        await this.dispatch(documentId, [action]);
      } catch (error) {
        this.fail(`the report on ${documentId}`, error);
        return;
      }
    }
  }

  /**
   * Whether this state is older than the last report we sent on the file:
   * it doesn't show it yet. Once it does, the report has arrived.
   */
  private isAwaited(documentId: string, file: CallFile): boolean {
    const key = fileKey(documentId, file.id);
    const expected = this.awaiting.get(key);
    if (expected === undefined) return false;
    const shown =
      (expected.copy === undefined || (file.copy ?? null) === expected.copy) &&
      (file.problem ?? null) === expected.problem;
    if (shown) this.awaiting.delete(key);
    return !shown;
  }

  private held(documentId: string, fileId: string) {
    return this.relationalDb
      .selectFrom("files")
      .select(["ref", "kind", "pages", "problem", "asked_at"])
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
      dispatch: (documentId, actions) => this.dispatch(documentId, actions),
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

  override async initAndUpgrade(): Promise<void> {
    await up(this.relationalDb);
    // A rebuild empties the tables, so the waiting documents are read again.
    this.waiting = null;
  }
}
