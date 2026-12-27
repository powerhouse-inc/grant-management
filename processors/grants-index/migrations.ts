import type { IRelationalDb } from "@powerhousedao/reactor-browser";
import { createHeads } from "../shared/caught-up.js";

/**
 * The index of calls. `calls`, `ruled_out` and `sources` are what the lists
 * show. `companies` and `applications` hold only what ruling a call out
 * needs, so a change to one company doesn't mean reading every document
 * again. `undos` records each undo, because the platform takes an operation
 * back without calling a reducer.
 *
 * Every table has a `document_id` column, so a deleted document's rows go
 * with it.
 */
export async function up(db: IRelationalDb<any>): Promise<void> {
  await db.schema
    .createTable("calls")
    .addColumn("document_id", "varchar(255)", (col) => col.primaryKey())
    .addColumn("title", "text")
    .addColumn("funder", "text")
    .addColumn("programme", "text")
    .addColumn("url", "text")
    .addColumn("summary", "text")
    .addColumn("status", "varchar(32)", (col) => col.notNull())
    .addColumn("rolling", "boolean", (col) => col.notNull())
    .addColumn("ai_rule", "varchar(32)", (col) => col.notNull())
    .addColumn("reading", "varchar(32)", (col) => col.notNull())
    .addColumn("amount_min", "double precision")
    .addColumn("amount_max", "double precision")
    .addColumn("currency", "varchar(16)")
    .addColumn("funding_rate", "double precision")
    .addColumn("version", "integer", (col) => col.notNull())
    .addColumn("source_id", "varchar(255)")
    .addColumn("external_id", "text")
    // JSON: the call's deadlines, earliest first.
    .addColumn("cut_offs", "text", (col) => col.notNull())
    // JSON: the conditions that can rule the call out.
    .addColumn("conditions", "text", (col) => col.notNull())
    .addColumn("updated_at", "varchar(32)", (col) => col.notNull())
    .ifNotExists()
    .execute();

  await db.schema
    .createTable("ruled_out")
    // The call.
    .addColumn("document_id", "varchar(255)", (col) => col.notNull())
    .addColumn("company_id", "varchar(255)", (col) => col.notNull())
    .addColumn("kind", "varchar(32)", (col) => col.notNull())
    .addColumn("ref", "varchar(600)", (col) => col.notNull())
    .addColumn("condition_id", "varchar(255)")
    .addColumn("condition_number", "text")
    .addColumn("group_name", "text")
    .addColumn("other_call_id", "varchar(255)")
    .addColumn("other_application_id", "varchar(255)")
    .addColumn("award_ids", "text", (col) => col.notNull())
    .addColumn("fact_ids", "text", (col) => col.notNull())
    .addPrimaryKeyConstraint("ruled_out_pk", [
      "document_id",
      "company_id",
      "kind",
      "ref",
    ])
    .ifNotExists()
    .execute();

  await db.schema
    .createTable("sources")
    .addColumn("document_id", "varchar(255)", (col) => col.primaryKey())
    .addColumn("title", "text")
    .addColumn("url", "text")
    .addColumn("reader", "varchar(32)")
    .addColumn("gives", "varchar(32)", (col) => col.notNull())
    .addColumn("active", "boolean", (col) => col.notNull())
    .addColumn("last_check_at", "varchar(32)")
    .addColumn("last_good_at", "varchar(32)")
    .addColumn("last_good_count", "integer")
    .addColumn("problem", "varchar(32)")
    .addColumn("failed", "boolean", (col) => col.notNull())
    .addColumn("updated_at", "varchar(32)", (col) => col.notNull())
    .ifNotExists()
    .execute();

  await db.schema
    .createTable("companies")
    .addColumn("document_id", "varchar(255)", (col) => col.primaryKey())
    // JSON: the facts and awards a coded condition reads.
    .addColumn("facts", "text", (col) => col.notNull())
    .addColumn("awards", "text", (col) => col.notNull())
    .ifNotExists()
    .execute();

  await db.schema
    .createTable("applications")
    .addColumn("document_id", "varchar(255)", (col) => col.primaryKey())
    .addColumn("company_id", "varchar(255)")
    .addColumn("call_id", "varchar(255)")
    .addColumn("stage", "varchar(32)", (col) => col.notNull())
    .ifNotExists()
    .execute();

  await db.schema
    .createTable("undos")
    .addColumn("document_id", "varchar(255)", (col) => col.notNull())
    .addColumn("scope", "varchar(64)", (col) => col.notNull())
    .addColumn("op_index", "integer", (col) => col.notNull())
    .addColumn("document_type", "varchar(255)", (col) => col.notNull())
    .addColumn("action_type", "varchar(32)", (col) => col.notNull())
    .addColumn("target", "varchar(255)")
    .addColumn("by_address", "varchar(255)")
    .addColumn("at", "varchar(32)", (col) => col.notNull())
    .addPrimaryKeyConstraint("undos_pk", ["document_id", "scope", "op_index"])
    .ifNotExists()
    .execute();

  await createHeads(db);
}

export async function down(db: IRelationalDb<any>): Promise<void> {
  for (const table of [
    "heads",
    "undos",
    "applications",
    "companies",
    "sources",
    "ruled_out",
    "calls",
  ]) {
    await db.schema.dropTable(table).ifExists().execute();
  }
}
