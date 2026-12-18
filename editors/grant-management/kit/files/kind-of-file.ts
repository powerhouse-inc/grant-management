import type { FileKind } from "./types.js";

const BY_EXTENSION: Partial<Record<string, FileKind>> = {
  pdf: "PDF",
  docx: "DOCX",
  docm: "DOCX",
  dotx: "DOCX",
  dotm: "DOCX",
  xlsx: "XLSX",
  xlsm: "XLSX",
  xltx: "XLSX",
  xltm: "XLSX",
  html: "HTML",
  htm: "HTML",
  xhtml: "HTML",
  txt: "TEXT",
  text: "TEXT",
  csv: "TEXT",
  tsv: "TEXT",
  md: "TEXT",
  markdown: "TEXT",
  json: "TEXT",
  doc: "DOC",
  dot: "DOC",
};

const OFFICE = "application/vnd.openxmlformats-officedocument";

const BY_MEDIA_TYPE: Partial<Record<string, FileKind>> = {
  "application/pdf": "PDF",
  [`${OFFICE}.wordprocessingml.document`]: "DOCX",
  [`${OFFICE}.wordprocessingml.template`]: "DOCX",
  "application/vnd.ms-word.document.macroenabled.12": "DOCX",
  [`${OFFICE}.spreadsheetml.sheet`]: "XLSX",
  [`${OFFICE}.spreadsheetml.template`]: "XLSX",
  "application/vnd.ms-excel.sheet.macroenabled.12": "XLSX",
  "application/xhtml+xml": "HTML",
  "application/msword": "DOC",
  "application/json": "TEXT",
  "application/csv": "TEXT",
};

/** The part of a file name after its last dot, in lower case. A name may be the end of a web address. */
export function extensionOf(name: string): string {
  const [path] = name.trim().split(/[?#]/);
  const last = path.slice(path.lastIndexOf("/") + 1);
  const dot = last.lastIndexOf(".");
  return dot === -1 ? "" : last.slice(dot + 1).toLowerCase();
}

/** A media type without its parameters, in lower case: `Text/HTML; charset=utf-8` is `text/html`. */
export function mediaTypeOf(mimeType?: string | null): string {
  return (mimeType ?? "").split(";")[0].trim().toLowerCase();
}

/** The charset a media type names, or null. */
export function charsetOf(mimeType?: string | null): string | null {
  const found = /;\s*charset\s*=\s*"?([^";\s]+)/i.exec(mimeType ?? "");
  return found ? found[1] : null;
}

/**
 * What a file is, going by its name and then by its media type. The name
 * comes first because servers often send every download as
 * `application/octet-stream`. `readFileText` also looks at the bytes, so a
 * wrong name doesn't stop a file from being read.
 */
export function kindOfFile(name: string, mimeType?: string | null): FileKind {
  const byName = BY_EXTENSION[extensionOf(name)];
  if (byName) return byName;
  const mediaType = mediaTypeOf(mimeType);
  const byType = BY_MEDIA_TYPE[mediaType];
  if (byType) return byType;
  if (mediaType === "text/html") return "HTML";
  if (mediaType.startsWith("text/")) return "TEXT";
  return "UNKNOWN";
}
