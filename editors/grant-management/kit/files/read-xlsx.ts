import { strFromU8 } from "fflate";
import { normalizeText } from "./normalize-text.js";
import { PROBLEMS } from "./problems.js";
import type { FileText, ZipEntry } from "./types.js";
import { childrenNamed, firstNamed, parseXml, textOf } from "./xml.js";
import type { XmlElement } from "./xml.js";

/** Whether a path inside an Excel file is one this reader needs. Some programs write the names in another letter case. */
export const isXlsxPart = (path: string) =>
  /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/i.test(
    path,
  );

/** How a cell shows its number: as a date, or rounded to a count of decimals, or as it is stored. */
type NumberFormat = {
  date: boolean;
  decimals: number | null;
  percent: boolean;
};

const AS_STORED: NumberFormat = { date: false, decimals: null, percent: false };
const fixed = (decimals: number, percent = false): NumberFormat => ({
  date: false,
  decimals,
  percent,
});

/** Excel's built-in formats that round, by id. Every other built-in id is a date or shows the number as stored. */
const BUILT_IN: Record<number, NumberFormat> = {
  1: fixed(0),
  2: fixed(2),
  3: fixed(0),
  4: fixed(2),
  5: fixed(0),
  6: fixed(0),
  7: fixed(2),
  8: fixed(2),
  9: fixed(0, true),
  10: fixed(2, true),
  37: fixed(0),
  38: fixed(0),
  39: fixed(2),
  40: fixed(2),
  41: fixed(0),
  42: fixed(0),
  43: fixed(2),
  44: fixed(2),
};

const isBuiltInDate = (id: number) =>
  (id >= 14 && id <= 22) ||
  (id >= 27 && id <= 36) ||
  (id >= 45 && id <= 47) ||
  (id >= 50 && id <= 58);

/** Reads a format such as `#,##0.00 "EUR"` or `d. m. yyyy`. Only the part for positive numbers counts. */
export function numberFormat(code: string): NumberFormat {
  const [positive] = code.split(";");
  // Quoted text, escaped characters, colours and padding aren't part of the pattern.
  const pattern = positive.replace(/"[^"]*"|\\.|\[[^\]]*\]|[_*]./g, "");
  if (/[ymdhs]/i.test(pattern)) return { ...AS_STORED, date: true };
  if (!/[0#?]/.test(pattern) || /[E/]/.test(pattern)) return AS_STORED;
  const dot = pattern.indexOf(".");
  const decimals =
    dot === -1 ? 0 : (pattern.slice(dot).match(/[0#?]/g)?.length ?? 0);
  return fixed(decimals, pattern.includes("%"));
}

/** The format of each cell style, in the order the cells refer to them. */
function stylesOf(xml: string | undefined): NumberFormat[] {
  if (xml === undefined) return [];
  const root = parseXml(xml);
  const custom = new Map<number, NumberFormat>();
  const formats = firstNamed(root, "numFmts");
  for (const each of formats ? childrenNamed(formats, "numFmt") : []) {
    custom.set(
      Number(each.attributes.numFmtId),
      numberFormat(each.attributes.formatCode ?? ""),
    );
  }
  const styles = firstNamed(root, "cellXfs");
  return (styles ? childrenNamed(styles, "xf") : []).map((style) => {
    const id = Number(style.attributes.numFmtId ?? 0);
    const own = custom.get(id);
    if (own) return own;
    if (isBuiltInDate(id)) return { ...AS_STORED, date: true };
    return BUILT_IN[id] ?? AS_STORED;
  });
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * A day number as a date. Excel counts days from the end of 1899, or from
 * 1904 in files made on an old Mac. Days before March 1900 come out one day
 * late, because Excel counts a 29 February 1900 that never was.
 */
function shownDate(days: number, from1904: boolean): string {
  const start = from1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const at = new Date(start + Math.round(days * 86400) * 1000);
  if (Number.isNaN(at.getTime())) return String(days);
  const [date, time] = at.toISOString().slice(0, 19).split("T");
  if (days >= 0 && days < 1) return time;
  return (at.getTime() - start) % DAY === 0 ? date : `${date} ${time}`;
}

/** Rounds the way a person does on paper, so 1.005 with two decimals is 1.01. */
function rounded(value: number, decimals: number): string {
  const digits = String(Math.abs(value));
  if (digits.includes("e")) return String(value);
  const result = Number(
    `${Math.round(Number(`${digits}e${decimals}`))}e-${decimals}`,
  ).toFixed(decimals);
  return value < 0 && Number(result) !== 0 ? `-${result}` : result;
}

/** A stored number as the sheet shows it, without thousands separators. */
function shownNumber(
  stored: string,
  format: NumberFormat,
  from1904: boolean,
): string {
  const value = Number(stored);
  if (stored.trim() === "" || !Number.isFinite(value)) return stored.trim();
  if (format.date) return shownDate(value, from1904);
  // Fifteen digits is all Excel keeps. This drops the noise of 0.1 + 0.2.
  const exact = Number(value.toPrecision(15));
  if (format.decimals === null) return String(exact);
  if (!format.percent) return rounded(exact, format.decimals);
  return `${rounded(Number((exact * 100).toPrecision(15)), format.decimals)}%`;
}

/** Phonetic guides repeat the text above them in another script. */
const NOT_TEXT = new Set(["rPh", "phoneticPr"]);

type Workbook = {
  shared: string[];
  styles: NumberFormat[];
  from1904: boolean;
};

function cellText(cell: XmlElement, workbook: Workbook): string {
  const stored = childrenNamed(cell, "v")
    .map((value) => textOf(value))
    .join("");
  switch (cell.attributes.t) {
    case "s":
      // An empty index would count as 0 and name the first string.
      return stored.trim() === ""
        ? ""
        : (workbook.shared[Number(stored)] ?? "");
    case "inlineStr":
      return textOf(cell, new Set([...NOT_TEXT, "f", "v"]));
    case "b":
      return stored === "1" ? "TRUE" : "FALSE";
    case "str":
    case "e":
    case "d":
      return stored;
    default:
      return shownNumber(
        stored,
        workbook.styles[Number(cell.attributes.s ?? 0)] ?? AS_STORED,
        workbook.from1904,
      );
  }
}

/** The column a cell reference names, from 0: `A1` is 0 and `AB7` is 27. */
function columnOf(reference: string | undefined): number | null {
  const letters = /^[A-Za-z]+/.exec(reference ?? "")?.[0];
  if (!letters) return null;
  let column = 0;
  for (const letter of letters.toUpperCase()) {
    column = column * 26 + letter.charCodeAt(0) - 64;
  }
  return column - 1;
}

/**
 * The rows of a sheet as lines, cells separated by tabs. An empty cell keeps
 * its place when its column is used elsewhere in the sheet, so a value stays
 * under its heading. Rows and columns that are empty everywhere are left out.
 */
function sheetLines(xml: string, workbook: Workbook): string[] {
  const data = firstNamed(parseXml(xml), "sheetData");
  const rows: Map<number, string>[] = [];
  const used = new Set<number>();
  for (const row of data ? childrenNamed(data, "row") : []) {
    const cells = new Map<number, string>();
    let next = 0;
    for (const cell of childrenNamed(row, "c")) {
      const column = columnOf(cell.attributes.r) ?? next;
      next = column + 1;
      // A line break or a tab inside a cell would read as a new row or a new cell.
      const text = cellText(cell, workbook).replace(/\s+/g, " ").trim();
      if (text === "") continue;
      cells.set(column, text);
      used.add(column);
    }
    if (cells.size > 0) rows.push(cells);
  }
  const columns = [...used].sort((a, b) => a - b);
  return rows.map((cells) =>
    columns
      .map((column) => cells.get(column) ?? "")
      .join("\t")
      .replace(/\t+$/, ""),
  );
}

/** Where a sheet's XML is inside the file, by the id the workbook gives the sheet. */
function sheetPaths(xml: string | undefined): Map<string, string> {
  const paths = new Map<string, string>();
  if (xml === undefined) return paths;
  const list = firstNamed(parseXml(xml), "Relationships");
  for (const each of list ? childrenNamed(list, "Relationship") : []) {
    const target = each.attributes.Target ?? "";
    paths.set(
      each.attributes.Id ?? "",
      (target.startsWith("/") ? target.slice(1) : `xl/${target}`).toLowerCase(),
    );
  }
  return paths;
}

/**
 * One page per sheet a person can see, in the workbook's order. A page
 * starts with the sheet's name. A formula gives the value Excel saved for it.
 */
export function readXlsx(parts: ZipEntry[]): FileText {
  const part = new Map(
    parts.map((each) => [each.path.toLowerCase(), strFromU8(each.bytes)]),
  );
  const book = parseXml(part.get("xl/workbook.xml") ?? "");
  const strings = firstNamed(
    parseXml(part.get("xl/sharedstrings.xml") ?? ""),
    "sst",
  );
  const workbook: Workbook = {
    shared: (strings ? childrenNamed(strings, "si") : []).map((each) =>
      textOf(each, NOT_TEXT),
    ),
    styles: stylesOf(part.get("xl/styles.xml")),
    from1904: /^(1|true)$/.test(
      firstNamed(book, "workbookPr")?.attributes.date1904 ?? "",
    ),
  };
  const paths = sheetPaths(part.get("xl/_rels/workbook.xml.rels"));
  const sheets = firstNamed(book, "sheets");
  let values = 0;
  const pages: string[] = [];
  (sheets ? childrenNamed(sheets, "sheet") : []).forEach((sheet, index) => {
    // A hidden sheet isn't something a person sees when they open the file.
    if ((sheet.attributes.state ?? "visible") !== "visible") return;
    const path =
      paths.get(sheet.attributes.id ?? "") ??
      `xl/worksheets/sheet${index + 1}.xml`;
    const lines = sheetLines(part.get(path) ?? "", workbook);
    values += lines.length;
    pages.push(
      normalizeText([sheet.attributes.name ?? "", ...lines].join("\n")),
    );
  });
  return values === 0
    ? { kind: "XLSX", pages: [], problem: PROBLEMS.xlsxNoValues }
    : { kind: "XLSX", pages, problem: null };
}
