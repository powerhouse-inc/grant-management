import { strFromU8 } from "fflate";
import { normalizeText } from "./normalize-text.js";
import { PROBLEMS } from "./problems.js";
import type { FileText, ZipEntry } from "./types.js";
import { childrenNamed, parseXml } from "./xml.js";
import type { XmlElement } from "./xml.js";

/** Whether a path inside a Word file holds text a reader sees. */
export const isDocxTextPart = (path: string) =>
  /^word\/(document|footnotes|endnotes|header\d*|footer\d*)\.xml$/.test(path);

/**
 * Parts of a Word file that hold no text a reader sees: settings, text that
 * a tracked change deleted, the code of a field, and the older copy of a
 * shape that Word keeps beside the new one.
 */
const NOT_SHOWN = new Set([
  "pPr",
  "rPr",
  "tblPr",
  "tblGrid",
  "trPr",
  "tcPr",
  "sectPr",
  "sdtPr",
  "del",
  "moveFrom",
  "delText",
  "instrText",
  "delInstrText",
  "Fallback",
]);

/** A content control that still shows its prompt, such as "Click here to enter text", holds no answer. */
function showsPrompt(control: XmlElement): boolean {
  return childrenNamed(control, "sdtPr").some(
    (settings) => childrenNamed(settings, "showingPlcHdr").length > 0,
  );
}

function inRun(child: XmlElement): string | null {
  switch (child.name) {
    case "tab":
      return "\t";
    case "br":
    case "cr":
      return "\n";
    case "noBreakHyphen":
      return "-";
    default:
      return null;
  }
}

/**
 * The text below an element. A paragraph ends with a line break. The cells
 * of a table row are separated by tabs and the row ends with a line break,
 * so a row reads as one line when each cell holds one paragraph.
 */
function read(element: XmlElement, inside: string): string {
  let text = "";
  for (const child of element.children) {
    if (typeof child === "string") {
      // Text counts only inside a text element. Between elements it is layout of the XML.
      if (element.name === "t") text += child;
      continue;
    }
    if (NOT_SHOWN.has(child.name)) continue;
    if (child.name === "sdt" && showsPrompt(child)) continue;
    const mark = inside === "r" ? inRun(child) : null;
    if (mark !== null) {
      text += mark;
      continue;
    }
    const below = read(child, child.name);
    if (child.name === "p") text += `${below}\n`;
    else if (child.name === "tc") text += `${below.replace(/\n+$/, "")}\t`;
    else if (child.name === "tr") text += `${below.replace(/\t+$/, "")}\n`;
    else text += below;
  }
  return text;
}

/** Where a part comes in the page: the body first, then its notes, then headers and footers. */
function order(path: string): number {
  if (path === "word/document.xml") return 0;
  if (path === "word/footnotes.xml") return 1;
  if (path === "word/endnotes.xml") return 2;
  return path.startsWith("word/header") ? 3 : 4;
}

/** A Word file is one page: it only gets page numbers when it is printed. */
export function readDocx(parts: ZipEntry[]): FileText {
  const text = parts
    .filter((part) => isDocxTextPart(part.path))
    .sort(
      (a, b) => order(a.path) - order(b.path) || a.path.localeCompare(b.path),
    )
    .map((part) => normalizeText(read(parseXml(strFromU8(part.bytes)), "")))
    .filter((each) => each !== "")
    .join("\n\n");
  return text === ""
    ? { kind: "DOCX", pages: [], problem: PROBLEMS.docxNoText }
    : { kind: "DOCX", pages: [text], problem: null };
}
