/**
 * The SQL of the queries, over the tables of the two processors. Each takes
 * `readable`, which narrows a query to the rows whose document the caller
 * may read. The server's host passes Switchboard's filter, and the tests
 * pass their own, so both run the same statements.
 */
import type { IRelationalQueryBuilder } from "@powerhousedao/shared/processors";
import type { DB as FilesDB } from "../../processors/grants-files/schema.js";
import type { DB as IndexDB } from "../../processors/grants-index/schema.js";

/** Narrows a query to readable rows. `column` holds the document id. */
export type Readable = <Query extends { where(...args: any[]): Query }>(
  query: Query,
  column: string,
) => Query;

type Index = IRelationalQueryBuilder<IndexDB>;
type Files = IRelationalQueryBuilder<FilesDB>;

/** A processor that hasn't started yet has no tables. That is an empty answer, not an error. */
async function orEmpty<Row>(run: () => Promise<Row[]>): Promise<Row[]> {
  try {
    return await run();
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    // Postgres: undefined_table, invalid_schema_name.
    if (code === "42P01" || code === "3F000") return [];
    throw error;
  }
}

export function callRows(index: Index, readable: Readable, ids?: string[]) {
  if (ids !== undefined && ids.length === 0) return Promise.resolve([]);
  return orEmpty(() => {
    let query = readable(index.selectFrom("calls").selectAll(), "document_id");
    if (ids !== undefined) query = query.where("document_id", "in", ids);
    return query.execute();
  });
}

export function ruledOutRows(
  index: Index,
  readable: Readable,
  companyIds: string[],
  callId?: string,
) {
  if (companyIds.length === 0) return Promise.resolve([]);
  return orEmpty(() => {
    let query = readable(
      index
        .selectFrom("ruled_out")
        .selectAll()
        .where("company_id", "in", companyIds),
      "document_id",
    );
    if (callId !== undefined) query = query.where("document_id", "=", callId);
    return query.orderBy("kind").orderBy("ref").execute();
  });
}

export function sourceRows(index: Index, readable: Readable) {
  return orEmpty(() =>
    readable(index.selectFrom("sources").selectAll(), "document_id")
      .orderBy("title")
      .orderBy("document_id")
      .execute(),
  );
}

export function undoRows(
  index: Index,
  readable: Readable,
  documentIds: string[],
) {
  if (documentIds.length === 0) return Promise.resolve([]);
  return orEmpty(() =>
    readable(
      index
        .selectFrom("undos")
        .selectAll()
        .where("document_id", "in", documentIds),
      "document_id",
    ).execute(),
  );
}

export async function pageRow(
  files: Files,
  documentId: string,
  fileId: string,
  page: number,
): Promise<{ text: string; pages: number } | null> {
  const rows = await orEmpty(() =>
    files
      .selectFrom("pages")
      .innerJoin("files", (join) =>
        join
          .onRef("files.document_id", "=", "pages.document_id")
          .onRef("files.file_id", "=", "pages.file_id"),
      )
      .select(["pages.text as text", "files.pages as pages"])
      .where("pages.document_id", "=", documentId)
      .where("pages.file_id", "=", fileId)
      .where("pages.page", "=", page)
      .execute(),
  );
  return rows.at(0) ?? null;
}
