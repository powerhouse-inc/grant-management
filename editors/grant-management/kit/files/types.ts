/** What a file is, as far as reading its text goes. `DOC` is an old Word file, which isn't read. */
export type FileKind =
  | "PDF"
  | "DOCX"
  | "XLSX"
  | "HTML"
  | "TEXT"
  | "DOC"
  | "UNKNOWN";

/**
 * The text of a file, page by page. A file that couldn't be read has no
 * pages and a problem. A file that was read has pages and no problem. A web
 * page that only a browser fills has the problem, and may have a page with the
 * little it says of itself. A PDF
 * page without text, such as one scanned page among typed ones, is an empty
 * string, so the page numbers still match the file.
 */
export type FileText = {
  kind: FileKind;
  pages: string[];
  problem: string | null;
};

/** What is known about a file besides its bytes. The media type may carry a charset. */
export type FileHint = { name: string; mimeType?: string | null };

export type HtmlLink = { href: string; text: string };

export type ZipEntry = { path: string; bytes: Uint8Array };
