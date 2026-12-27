/**
 * A processor that starts at the present and finds what it missed in the
 * documents.
 *
 * To the host each version of this package is a new processor, once for every
 * drive. Started from the beginning, the default, each read the log of the
 * whole Switchboard after every update, all apps' operations, with the state
 * after each. Now it starts at the present. The table `heads` holds how many
 * operations of each document its tables have taken in, the documents say how
 * many they have, and only one where the two differ is read.
 */
import type { IReactorReadClient } from "@powerhousedao/reactor";
import {
  type IRelationalDb,
  RelationalDbProcessor,
} from "@powerhousedao/shared/processors";
import type { OperationWithContext } from "document-model";
import type { Kysely } from "kysely";

export interface HeadsTable {
  document_id: string;
  /** The index of the next operation of the document's shared state. */
  head: number;
  /** Which `projection` the document's rows were made by. */
  projection: number;
}
type WithHeads = { heads: HeadsTable };
/** Stands among the heads while a pass is under way: found at the start, the last one was cut off. */
const UNFINISHED = "an unfinished pass";

export async function createHeads(db: IRelationalDb<any>): Promise<void> {
  await db.schema
    .createTable("heads")
    .addColumn("document_id", "varchar(255)", (col) => col.primaryKey())
    .addColumn("head", "integer", (col) => col.notNull())
    .addColumn("projection", "integer", (col) => col.notNull())
    .ifNotExists()
    .execute();
}

/** What it reads of the host. */
export type DocumentReads = Pick<
  IReactorReadClient,
  "find" | "get" | "getOperations"
>;

export type FoundDocument = {
  id: string;
  documentType: string;
  /** Its shared state as it is now. */
  state: unknown;
  /** When it last changed. */
  at: string;
  head: number;
};
export type FoundOperation = OperationWithContext["operation"];

const MAIN = { branch: "main" };
/** A page holds all of a type: a document that changes meanwhile would move to another one. */
const EVERYTHING = { cursor: "", limit: 32_000 };
const OPERATIONS_PAGE = 500;
const RETRY_MS = 5_000;
const LONGEST_RETRY_MS = 10 * 60_000;

const GONE = [
  "DocumentNotFoundError",
  "DocumentPurgedError",
  "DocumentDeletedError",
];
const isGone = (error: unknown) =>
  GONE.includes(String((error as { name?: unknown } | null)?.name));

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

export abstract class CaughtUpProcessor<DB> extends RelationalDbProcessor<DB> {
  /** Set by the factory. Without it nothing is looked for. */
  reads: DocumentReads | null = null;

  /**
   * What the rows are made by. Raise it with a change of what a document's
   * rows say, or the documents that don't change keep their old rows.
   */
  protected abstract readonly projection: number;
  /** The types whose documents are compared. */
  protected abstract readonly caughtUpTypes: readonly string[];
  /** Handles a delivery. It never throws. */
  protected abstract deliver(operations: OperationWithContext[]): Promise<void>;
  /** Takes in a document as it is now, after `since` operations. */
  protected abstract takeIn(
    document: FoundDocument,
    since: number,
  ): Promise<void>;
  /** The documents that the tables have rows of. */
  protected abstract indexed(): Promise<string[]>;
  /** Removes what a document left that is gone. */
  protected abstract takeOut(documentId: string): Promise<void>;
  /** After the last document of a pass. `cutOff` when an earlier one never came this far. */
  protected passed(_cutOff: boolean): Promise<void> {
    return Promise.resolve();
  }

  /** Documents that a delivery could not take in. Their heads stay, so that the next start looks again. */
  protected readonly failed = new Set<string>();

  /** The heads that the tables had when the processor began. */
  private before = new Map<string, number>();
  /** Every document that had one, of an older projection too. */
  private noted: string[] = [];
  /** What a pass took in: an operation from before that is older than the tables. */
  private readonly covered = new Map<string, number>();
  /** Heads that wait for the pass: until it is through, a gap may lie before them. */
  private waitingHeads: Map<string, number> | undefined;
  private cutOff = false;
  private turn: Promise<unknown> = Promise.resolve();
  private retry: ReturnType<typeof setTimeout> | undefined;
  private wait = RETRY_MS;
  /** Its tables are gone, or the host has let it go. */
  protected ended = false;

  private get heads(): Kysely<WithHeads> {
    return this.relationalDb as unknown as Kysely<WithHeads>;
  }

  /** One after the other: a pass and the deliveries write the same rows. */
  private inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = this.turn.then(work);
    this.turn = next.catch(() => undefined);
    return next;
  }

  override onOperations(operations: OperationWithContext[]): Promise<void> {
    return this.inTurn(async () => {
      const fresh = operations.filter(
        ({ operation, context }) =>
          context.scope !== "global" ||
          operation.index >= (this.covered.get(context.documentId) ?? 0),
      );
      await this.deliver(fresh);
      await this.noteHeads(fresh);
    });
  }

  /** Reads where the tables stand. Before the first delivery, or a gap would be hidden. */
  async begin(): Promise<void> {
    if (this.reads === null) return;
    this.waitingHeads = new Map();
    this.covered.clear();
    const rows = await this.heads.selectFrom("heads").selectAll().execute();
    this.noted = rows
      .map((row) => row.document_id)
      .filter((id) => id !== UNFINISHED);
    this.cutOff = this.noted.length < rows.length;
    this.before = new Map(
      rows
        .filter((row) => row.projection === this.projection)
        .map((row) => [row.document_id, row.head]),
    );
  }

  /** Finds what was missed. It never throws: what fails is tried again, later each time. */
  async catchUp(): Promise<void> {
    if (this.reads === null || this.ended) return;
    try {
      await this.pass(this.reads);
      this.wait = RETRY_MS;
    } catch (error) {
      if (this.ended) return;
      console.warn(
        `[${this.constructor.name}] Could not catch up yet: ${messageOf(error)}`,
      );
      clearTimeout(this.retry);
      this.retry = setTimeout(() => void this.catchUp(), this.wait);
      this.retry.unref();
      this.wait = Math.min(this.wait * 2, LONGEST_RETRY_MS);
    }
  }

  private async pass(reads: DocumentReads): Promise<void> {
    const failures: string[] = [];
    const attempt = async (what: string, work: () => Promise<void>) => {
      if (this.ended) return;
      try {
        await work();
      } catch (error) {
        failures.push(`${what}: ${messageOf(error)}`);
      }
    };
    /** Before the first change: what `passed` works out would be lost with this process. */
    let marked = false;
    const change = (work: () => Promise<void>) =>
      this.inTurn(async () => {
        if (!marked) await this.writeHeads(new Map([[UNFINISHED, 0]]));
        marked = true;
        await work();
      });
    // The tables before the documents: one made meanwhile isn't a deleted one.
    const missing = new Set([...this.noted, ...(await this.indexed())]);
    for (const type of this.caughtUpTypes) {
      const { results } = await reads.find(
        { type },
        { ...MAIN, scopes: ["document"] },
        EVERYTHING,
      );
      for (const { header } of results) {
        missing.delete(header.id);
        const since = this.before.get(header.id) ?? 0;
        if (since >= (header.revision.global ?? 0)) continue;
        await attempt(header.id, () =>
          change(() => this.bringUpToDate(reads, header.id, since)),
        );
      }
    }
    for (const id of missing) {
      await attempt(id, () =>
        change(async () => {
          if ((await this.found(reads, id)) === undefined) await this.drop(id);
        }),
      );
    }
    await attempt("the end", () =>
      this.inTurn(async () => {
        await this.passed(this.cutOff);
        if (failures.length > 0 || this.ended) return;
        this.cutOff = false;
        await this.heads
          .deleteFrom("heads")
          .where("document_id", "=", UNFINISHED)
          .execute();
      }),
    );
    if (failures.length > 0) throw new Error(failures.join("; "));
    await this.inTurn(async () => {
      const waiting = this.waitingHeads;
      this.waitingHeads = undefined;
      if (waiting) await this.writeHeads(waiting);
    });
  }

  private async bringUpToDate(
    reads: DocumentReads,
    id: string,
    since: number,
  ): Promise<void> {
    if (this.ended) return;
    // Read here and not from the list: it may have changed or gone since.
    const document = await this.found(reads, id);
    if (document === undefined) return this.drop(id);
    this.failed.delete(id);
    await this.takeIn(document, since);
    this.covered.set(id, document.head);
    this.before.set(id, document.head);
    // Something of it is still to be done, such as a report that wasn't sent.
    if (this.failed.has(id)) return;
    await this.writeHeads(new Map([[id, document.head]]));
  }

  private async drop(id: string): Promise<void> {
    if (this.ended) return;
    await this.takeOut(id);
    await this.heads
      .deleteFrom("heads")
      .where("document_id", "=", id)
      .execute();
    this.before.delete(id);
  }

  private async found(
    reads: DocumentReads,
    id: string,
  ): Promise<FoundDocument | undefined> {
    try {
      const { header, state } = await reads.get(id, MAIN);
      return {
        id,
        documentType: header.documentType,
        state: (state as { global?: unknown }).global,
        at: header.lastModifiedAtUtcIso,
        head: header.revision.global ?? 0,
      };
    } catch (error) {
      if (isGone(error)) return undefined;
      throw error;
    }
  }

  /** The operations on a document's shared state, from `since` on. */
  protected async operationsSince(
    id: string,
    since: number,
  ): Promise<FoundOperation[]> {
    const found: FoundOperation[] = [];
    if (this.reads === null) return found;
    let cursor = "";
    do {
      // The host gives a cursor here, and no `next`.
      const page = await this.reads.getOperations(
        id,
        { ...MAIN, scopes: ["global"] },
        { sinceRevision: since },
        { cursor, limit: OPERATIONS_PAGE },
      );
      found.push(...page.results);
      cursor = page.nextCursor ?? "";
    } while (cursor !== "");
    return found;
  }

  private async noteHeads(operations: OperationWithContext[]): Promise<void> {
    if (this.reads === null) return;
    const heads = new Map<string, number>();
    for (const { operation, context } of operations) {
      if (
        context.scope !== "global" ||
        !this.caughtUpTypes.includes(context.documentType) ||
        this.failed.has(context.documentId)
      )
        continue;
      const head = Math.max(
        operation.index + 1,
        heads.get(context.documentId) ?? 0,
      );
      heads.set(context.documentId, head);
    }
    if (this.waitingHeads) {
      for (const [id, head] of heads) this.waitingHeads.set(id, head);
      return;
    }
    try {
      await this.writeHeads(heads);
    } catch (error) {
      // The next start looks at these documents again, no more than that.
      console.warn(
        `[${this.constructor.name}] Could not note what was taken in: ${messageOf(error)}`,
      );
    }
  }

  private async writeHeads(heads: ReadonlyMap<string, number>): Promise<void> {
    if (heads.size === 0 || this.ended) return;
    await this.heads
      .insertInto("heads")
      .values(
        [...heads].map(([document_id, head]) => ({
          document_id,
          head,
          projection: this.projection,
        })),
      )
      .onConflict((oc) =>
        oc
          .column("document_id")
          .doUpdateSet((eb) => ({
            head: eb.ref("excluded.head"),
            projection: eb.ref("excluded.projection"),
          }))
          .where((eb) =>
            eb.or([
              eb("heads.head", "<", eb.ref("excluded.head")),
              eb("heads.projection", "!=", eb.ref("excluded.projection")),
            ]),
          ),
      )
      .execute();
  }

  /** An admin's rebuild: the host delivers nothing old again, so the documents fill the tables. */
  override async clear(): Promise<void> {
    await this.inTurn(async () => {
      await super.clear();
      this.ended = false;
      this.failed.clear();
      await this.begin();
    });
    void this.catchUp();
  }

  override onDisconnect(): Promise<void> {
    this.ended = true;
    clearTimeout(this.retry);
    return Promise.resolve();
  }
}
