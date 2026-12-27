import type { HeadsTable } from "../shared/caught-up.js";

/** The table types of `migrations.ts`. Change both together. */

export interface PagesTable {
  document_id: string;
  file_id: string;
  page: number;
  text: string;
}

export interface FilesTable {
  document_id: string;
  file_id: string;
  ref: string | null;
  kind: string | null;
  pages: number;
  problem: string | null;
  asked_at: string;
  read_at: string;
}

export interface PendingTable {
  document_id: string;
  document_type: string;
  state: string;
  op_index: number;
  seen_at: string;
}

export interface DB {
  heads: HeadsTable;
  pages: PagesTable;
  files: FilesTable;
  pending: PendingTable;
}
