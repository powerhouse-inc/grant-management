import { charsetInHtml, decodeText, hasByteOrderMark } from "./decode-text.js";
import { topicText } from "./eu-topic.js";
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
import { splitPages } from "./split-pages.js";
import type { FileHint, FileKind, FileText } from "./types.js";
import { unfilledPage } from "./unfilled-page.js";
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

function wantedEntry(path: string): boolean {
  return (
    !path
      .split(/[\\/]/)
      .some(
        (part) =>
          part.startsWith(".") || /^(?:__MACOSX|Thumbs\.db)$/i.test(part),
      ) && extensionOf(path) !== "zip"
  );
}

async function readZip(
  bytes: Uint8Array,
  hinted: FileKind,
  allowArchive: boolean,
): Promise<FileText> {
  const unzipped = unzipFiles(
    bytes,
    (path) => isDocxTextPart(path) || isXlsxPart(path),
  );
  const kind = hinted === "DOCX" || hinted === "XLSX" ? hinted : "UNKNOWN";
  if (unzipped.problem !== null) return fail(kind, unzipped.problem);
  const paths = unzipped.files.map((file) => file.path.toLowerCase());
  if (paths.includes("word/document.xml")) return readDocx(unzipped.files);
  if (paths.includes("xl/workbook.xml")) return readXlsx(unzipped.files);
  if (!allowArchive) return fail(kind, PROBLEMS.notOffice);

  const entries = unzipFiles(bytes, wantedEntry);
  if (entries.problem !== null) return fail(kind, entries.problem);
  const pages: string[] = [];
  for (const entry of entries.files.sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  )) {
    const file = await readFile(entry.bytes, { name: entry.path }, false);
    if (file.problem !== null) continue;
    const [first, ...rest] = file.pages;
    pages.push(
      `File: ${entry.path.replace(/[\r\n]/g, " ")}\n\n${first}`,
      ...rest,
    );
  }
  // TEXT fits the combined extracted pages and keeps the existing FileKind contract.
  return pages.length === 0
    ? fail("UNKNOWN", PROBLEMS.zipNoReadableFiles)
    : { kind: "TEXT", pages, problem: null };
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
  const html = decodeHtml(bytes, hint.mimeType);
  // A page that is all header or menu still gives its text.
  const text =
    readHtml(html, undefined, { withoutSiteParts: true }).text ||
    readHtml(html).text;
  const unfilled = unfilledPage(html, text);
  // What it says of itself is kept beside the problem, so other files can be read with it.
  if (unfilled !== null)
    return {
      kind: "HTML",
      pages: unfilled.text === "" ? [] : [unfilled.text],
      problem: unfilled.isEnough ? null : PROBLEMS.needsBrowser,
    };
  return text === ""
    ? fail("HTML", PROBLEMS.htmlNoText)
    : { kind: "HTML", pages: [text], problem: null };
}

function readText(bytes: Uint8Array, hint: FileHint): FileText {
  const decoded = decodeText(bytes, charsetOf(hint.mimeType));
  // A topic of the EU portal comes as JSON, and is read as its page shows it.
  const topic = decoded.trimStart().startsWith("{") ? topicText(decoded) : null;
  if (topic !== null) {
    return topic === ""
      ? fail("TEXT", PROBLEMS.textNoText)
      : { kind: "TEXT", pages: [topic], problem: null };
  }
  const markdown =
    /^(md|markdown)$/.test(extensionOf(hint.name)) ||
    mediaTypeOf(hint.mimeType) === "text/markdown";
  const text = markdown ? decoded : normalizeText(decoded);
  return text.trim() === ""
    ? fail("TEXT", PROBLEMS.textNoText)
    : { kind: "TEXT", pages: [text], problem: null };
}

/**
 * A file's text with every page of at most `PAGE_MOST` characters. A PDF
 * keeps the pages it has, so a page number matches the printed one.
 */
async function read(
  bytes: Uint8Array,
  hint: FileHint,
  hinted: FileKind,
  allowArchive: boolean,
): Promise<FileText> {
  const file = await readWhole(bytes, hint, hinted, allowArchive);
  return file.kind === "PDF"
    ? file
    : { ...file, pages: splitPages(file.pages) };
}

async function readWhole(
  bytes: Uint8Array,
  hint: FileHint,
  hinted: FileKind,
  allowArchive: boolean,
): Promise<FileText> {
  if (bytes.length === 0) return fail(hinted, PROBLEMS.empty);
  // The bytes say more than the name: a download is often called `.doc` and is a DOCX inside.
  if (startsWith(bytes, PDF)) return readPdf(bytes);
  if (startsWith(bytes, OLD_OFFICE)) return oldOffice(hint, hinted);
  if (isZip(bytes)) return readZip(bytes, hinted, allowArchive);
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
 * HTML and TEXT give their text cut into pages of at most `PAGE_MOST`
 * characters, and XLSX each sheet so, starting with the sheet's name. A
 * ZIP combines the pages of its readable files. A web page leaves out the
 * site's header, menus and footer.
 *
 * Never throws. A file it can't read gives no pages and says why in `problem`.
 */
export async function readFileText(
  bytes: Uint8Array,
  hint: FileHint,
): Promise<FileText> {
  return readFile(bytes, hint, true);
}

async function readFile(
  bytes: Uint8Array,
  hint: FileHint,
  allowArchive: boolean,
): Promise<FileText> {
  let hinted: FileKind = "UNKNOWN";
  try {
    hinted = kindOfFile(hint.name, hint.mimeType);
    return await read(bytes, hint, hinted, allowArchive);
  } catch {
    return fail(hinted, PROBLEMS.failed);
  }
}

/** The numbers, from 1, of the pages that have no text, such as scanned pages among typed ones. */
export function pagesWithoutText(file: FileText): number[] {
  return file.pages.flatMap((page, index) => (page === "" ? [index + 1] : []));
}
