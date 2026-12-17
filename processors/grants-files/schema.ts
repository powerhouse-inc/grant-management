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

export interface DB {
  pages: PagesTable;
  files: FilesTable;
}
