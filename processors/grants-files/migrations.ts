import type { IRelationalDb } from "@powerhousedao/reactor-browser";
import { createHeads } from "../shared/caught-up.js";

/**
 * `pages` holds the text of each page of a call's file or an evidence file.
 * `files` holds one row per file that was handled, with what the reading
 * gave and which request it answered. That row is how a repeated operation
 * is recognised, and where a failure is recorded.
 *
 * `pending` holds the documents whose drive isn't known yet, with the
 * latest state seen, until this processor's drive is found to hold them.
 *
 * Every table has a `document_id` column, so a deleted document's rows go
 * with it.
 */
export async function up(db: IRelationalDb<any>): Promise<void> {
  await db.schema
    .createTable("pages")
    .addColumn("document_id", "varchar(255)", (col) => col.notNull())
    .addColumn("file_id", "varchar(255)", (col) => col.notNull())
    // Counted from 1, as a quote names its page.
    .addColumn("page", "integer", (col) => col.notNull())
    .addColumn("text", "text", (col) => col.notNull())
    .addPrimaryKeyConstraint("pages_pk", ["document_id", "file_id", "page"])
    .ifNotExists()
    .execute();

  await db.schema
    .createTable("files")
    .addColumn("document_id", "varchar(255)", (col) => col.notNull())
    .addColumn("file_id", "varchar(255)", (col) => col.notNull())
    // The copy the pages were read from. Empty when no copy could be had.
    .addColumn("ref", "varchar(255)")
    .addColumn("kind", "varchar(16)")
    .addColumn("pages", "integer", (col) => col.notNull())
    .addColumn("problem", "text")
    // The request this row answers: its `at`, or the time of the operation.
    .addColumn("asked_at", "varchar(32)", (col) => col.notNull())
    .addColumn("read_at", "varchar(32)", (col) => col.notNull())
    .addPrimaryKeyConstraint("files_pk", ["document_id", "file_id"])
    .ifNotExists()
    .execute();

  await db.schema
    .createTable("pending")
    .addColumn("document_id", "varchar(255)", (col) => col.primaryKey())
    .addColumn("document_type", "varchar(255)", (col) => col.notNull())
    // The document's state after the latest operation seen, as JSON.
    .addColumn("state", "text", (col) => col.notNull())
    // The index of the operation that state follows, so an older one never replaces it.
    .addColumn("op_index", "integer", (col) => col.notNull())
    // When the latest operation it waits with happened.
    .addColumn("seen_at", "varchar(32)", (col) => col.notNull())
    .ifNotExists()
    .execute();

  await createHeads(db);
}

export async function down(db: IRelationalDb<any>): Promise<void> {
  await db.schema.dropTable("heads").ifExists().execute();
  await db.schema.dropTable("pending").ifExists().execute();
  await db.schema.dropTable("files").ifExists().execute();
  await db.schema.dropTable("pages").ifExists().execute();
}
