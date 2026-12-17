import { charsetInHtml, decodeText, hasByteOrderMark } from "./decode-text.js";
import {
  charsetOf,
  extensionOf,
  kindOfFile,
  mediaTypeOf,
} from "./kind-of-file.js";
import { normalizeText } from "./normalize-text.js";
import { PROBLEMS } from "./problems.js";
import { isDocxTextPart, readDocx } from "./read-docx.js";
import { readHtml } from "./read-html.js";
import { readPdf } from "./read-pdf.js";
import { isXlsxPart, readXlsx } from "./read-xlsx.js";
import type { FileHint, FileKind, FileText } from "./types.js";
import { unzipFiles } from "./zip-files.js";

const fail = (kind: FileKind, problem: string): FileText => ({
  kind,
  pages: [],
  problem,
});

const startsWith = (bytes: Uint8Array, start: number[]) =>
  start.every((byte, index) => bytes[index] === byte);

const OLD_OFFICE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d];

/** A zip starts with "PK" and one of three pairs of bytes. Two letters alone could be the start of a text. */
const isZip = (bytes: Uint8Array) =>
  startsWith(bytes, [0x50, 0x4b]) &&
  [3, 5, 7].includes(bytes[2]) &&
  bytes[3] === bytes[2] + 1;

/** Whether bytes of an unknown kind could be text: no control bytes that text never holds. */
function looksLikeText(bytes: Uint8Array): boolean {
  if (hasByteOrderMark(bytes)) return true;
  return bytes
    .subarray(0, 4096)
    .every((byte) => byte >= 0x20 || (byte >= 0x09 && byte <= 0x0d));
}

const looksLikeHtml = (text: string) =>
  /^\s*(<!doctype\s+html|<html[\s>])/i.test(text);

/** An old Word, Excel or other Office file. None of them is read, and each asks for the copy that fits. */
function oldOffice(hint: FileHint, hinted: FileKind): FileText {
  const mediaType = mediaTypeOf(hint.mimeType);
  if (hinted === "DOC") return fail("DOC", PROBLEMS.oldDoc);
  if (
    /^xl[st]$/.test(extensionOf(hint.name)) ||
    mediaType === "application/vnd.ms-excel"
  )
    return fail("UNKNOWN", PROBLEMS.oldXls);
  return fail("UNKNOWN", PROBLEMS.oldOffice);
}

function readZip(bytes: Uint8Array, hinted: FileKind): FileText {
  const unzipped = unzipFiles(
    bytes,
    (path) => isDocxTextPart(path) || isXlsxPart(path),
  );
  const kind = hinted === "DOCX" || hinted === "XLSX" ? hinted : "UNKNOWN";
  if (unzipped.problem !== null) return fail(kind, unzipped.problem);
  const paths = unzipped.files.map((file) => file.path.toLowerCase());
  if (paths.includes("word/document.xml")) return readDocx(unzipped.files);
  if (paths.includes("xl/workbook.xml")) return readXlsx(unzipped.files);
  return fail(kind, PROBLEMS.notOffice);
}

/**
 * The bytes of a web page as a string, ready for `readHtml`. The charset the
 * server named wins over the one the page names itself.
 */
export function decodeHtml(
  bytes: Uint8Array,
  mimeType?: string | null,
): string {
  return decodeText(bytes, charsetOf(mimeType) ?? charsetInHtml(bytes));
}

function readPage(bytes: Uint8Array, hint: FileHint): FileText {
  const text = readHtml(decodeHtml(bytes, hint.mimeType)).text;
  return text === ""
    ? fail("HTML", PROBLEMS.htmlNoText)
    : { kind: "HTML", pages: [text], problem: null };
}

function readText(bytes: Uint8Array, hint: FileHint): FileText {
  const text = normalizeText(decodeText(bytes, charsetOf(hint.mimeType)));
  return text === ""
    ? fail("TEXT", PROBLEMS.textNoText)
    : { kind: "TEXT", pages: [text], problem: null };
}

async function read(
  bytes: Uint8Array,
  hint: FileHint,
  hinted: FileKind,
): Promise<FileText> {
  if (bytes.length === 0) return fail(hinted, PROBLEMS.empty);
  // The bytes say more than the name: a download is often called `.doc` and is a DOCX inside.
  if (startsWith(bytes, PDF)) return readPdf(bytes);
  if (startsWith(bytes, OLD_OFFICE)) return oldOffice(hint, hinted);
  if (isZip(bytes)) return readZip(bytes, hinted);
  switch (hinted) {
    case "PDF":
      // A PDF may have a little junk before its mark. The PDF reader looks for it.
      return readPdf(bytes);
    case "DOCX":
    case "XLSX":
      return fail(hinted, PROBLEMS.zipDamaged);
    case "DOC":
      return fail("DOC", PROBLEMS.oldDoc);
    case "HTML":
      return readPage(bytes, hint);
    case "TEXT":
      return readText(bytes, hint);
    default:
      if (!looksLikeText(bytes)) return fail("UNKNOWN", PROBLEMS.unknownKind);
      return looksLikeHtml(decodeText(bytes.subarray(0, 1024)))
        ? readPage(bytes, hint)
        : readText(bytes, hint);
  }
}

/**
 * The text of a file, page by page. A PDF gives one string per page. DOCX,
 * HTML and TEXT give one page. XLSX gives one page per sheet, starting with
 * the sheet's name.
 *
 * Never throws. A file it can't read gives no pages and says why in `problem`.
 */
export async function readFileText(
  bytes: Uint8Array,
  hint: FileHint,
): Promise<FileText> {
  let hinted: FileKind = "UNKNOWN";
  try {
    hinted = kindOfFile(hint.name, hint.mimeType);
    return await read(bytes, hint, hinted);
  } catch {
    return fail(hinted, PROBLEMS.failed);
  }
}

/** The numbers, from 1, of the pages that have no text, such as scanned pages among typed ones. */
export function pagesWithoutText(file: FileText): number[] {
  return file.pages.flatMap((page, index) => (page === "" ? [index + 1] : []));
}
