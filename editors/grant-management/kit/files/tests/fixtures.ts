/**
 * Small real files built in memory for the tests: a PDF written object by
 * object, and Word and Excel files zipped from XML strings. Every company,
 * funder and number in them is invented.
 */
import { strToU8, zipSync } from "fflate";

const ascii = (text: string) => strToU8(text, true);

/** The byte each letter gets in the test font, which is Windows-1252 with č and Č added at 200 and 201. */
const BYTES: Partial<Record<string, number>> = {
  č: 200,
  Č: 201,
  š: 0x9a,
  Š: 0x8a,
  ž: 0x9e,
  Ž: 0x8e,
};

/** Text as a PDF string, such as `(Vi\232ina)`. */
export function pdfString(text: string): string {
  let out = "";
  for (const letter of text) {
    const byte = BYTES[letter];
    if (byte !== undefined) out += `\\${byte.toString(8)}`;
    else if ("()\\".includes(letter)) out += `\\${letter}`;
    else out += letter;
  }
  return `(${out})`;
}

/** Page content that writes these lines from the top of the page down. */
export function pdfLines(lines: string[]): string {
  const shown = lines.map((line) => `${pdfString(line)} Tj`).join(" T* ");
  return `BT /F1 12 Tf 14 TL 72 760 Td ${shown} ET`;
}

/** Page content that writes one table row per entry, each cell at its own place across the page. */
export function pdfTable(rows: string[][], top = 600): string {
  const cells = rows.flatMap((row, r) =>
    row.map(
      (cell, c) =>
        `1 0 0 1 ${72 + c * 160} ${top - r * 16} Tm ${pdfString(cell)} Tj`,
    ),
  );
  return `BT /F1 12 Tf ${cells.join(" ")} ET`;
}

/** A filled-in text field. Page 0 puts it on no page. */
export type PdfField = { name: string; value: string; page: number };

/**
 * A PDF with one page per entry of `contents`. Each entry is the page's
 * content stream. `fields` adds a form with filled-in text fields.
 * `locked` marks the file as encrypted with a password nobody knows.
 */
export function makePdf(
  contents: string[],
  options: { fields?: PdfField[]; locked?: boolean } = {},
): Uint8Array {
  const fields = options.fields ?? [];
  const pageId = (index: number) => 4 + index * 2;
  const fieldId = (index: number) => 4 + contents.length * 2 + index;
  const objects: string[] = [];
  const form =
    fields.length > 0
      ? ` /AcroForm << /Fields [${fields.map((_, i) => `${fieldId(i)} 0 R`).join(" ")}] /DA (/F1 12 Tf 0 g) /DR << /Font << /F1 3 0 R >> >> >>`
      : "";
  objects[1] = `<< /Type /Catalog /Pages 2 0 R${form} >>`;
  objects[2] = `<< /Type /Pages /Kids [${contents.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] /Count ${contents.length} >>`;
  objects[3] =
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding << /Type /Encoding /BaseEncoding /WinAnsiEncoding /Differences [200 /ccaron /Ccaron] >> >>";
  contents.forEach((content, index) => {
    const widgets = fields
      .map((field, i) => (field.page === index + 1 ? `${fieldId(i)} 0 R` : ""))
      .filter((each) => each !== "");
    const annotations =
      widgets.length > 0 ? ` /Annots [${widgets.join(" ")}]` : "";
    objects[pageId(index)] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId(index) + 1} 0 R${annotations} >>`;
    objects[pageId(index) + 1] =
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`;
  });
  fields.forEach((field, index) => {
    objects[fieldId(index)] =
      `<< /Type /Annot /Subtype /Widget /FT /Tx /T ${pdfString(field.name)} /V ${pdfString(field.value)} /Rect [72 ${500 - index * 30} 400 ${520 - index * 30}]${field.page > 0 ? ` /P ${pageId(field.page - 1)} 0 R` : ""} /DA (/F1 12 Tf 0 g) >>`;
  });
  const encrypt = objects.length;
  if (options.locked) {
    const key = "0123456789abcdef".repeat(4);
    objects[encrypt] =
      `<< /Filter /Standard /V 1 /R 2 /O <${key}> /U <${key}> /P -44 >>`;
  }

  let file = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = file.length;
    file += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const start = file.length;
  file += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) {
    file += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  const lock = options.locked
    ? ` /Encrypt ${encrypt} 0 R /ID [<00112233445566778899aabbccddeeff> <00112233445566778899aabbccddeeff>]`
    : "";
  file += `trailer\n<< /Size ${objects.length} /Root 1 0 R${lock} >>\nstartxref\n${start}\n%%EOF\n`;
  return ascii(file);
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const W =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';

/** A Word paragraph holding this text. */
export const wp = (text: string) =>
  `<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

/** A Word table with one paragraph per cell. */
export const wtbl = (rows: string[][]) =>
  `<w:tbl><w:tblPr/><w:tblGrid/>${rows
    .map(
      (row) =>
        `<w:tr>${row.map((cell) => `<w:tc><w:tcPr/>${wp(cell)}</w:tc>`).join("")}</w:tr>`,
    )
    .join("")}</w:tbl>`;

/** A Word file. `body` is the XML inside `<w:body>`. `parts` adds or replaces files inside the zip. */
export function makeDocx(
  body: string,
  parts: Record<string, string> = {},
): Uint8Array {
  const files: Record<string, string> = {
    "[Content_Types].xml": `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    "word/document.xml": `${XML}<w:document ${W}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`,
    ...parts,
  };
  return zipSync(
    Object.fromEntries(
      Object.entries(files).map(([path, xml]) => [path, strToU8(xml)]),
    ),
  );
}

/** A header, footer, footnotes or endnotes part of a Word file. */
export const wpart = (root: string, body: string) =>
  `${XML}<w:${root} ${W}>${body}</w:${root}>`;

export type Sheet = {
  name: string;
  /** The XML inside `<sheetData>`. */
  rows: string;
  state?: "hidden" | "veryHidden";
};

/** An Excel file. `parts` adds or replaces files inside the zip. */
export function makeXlsx(
  sheets: Sheet[],
  options: {
    shared?: string[];
    styles?: string;
    date1904?: boolean;
    parts?: Record<string, string | null>;
  } = {},
): Uint8Array {
  const main =
    'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const files: Record<string, string | null> = {
    "xl/workbook.xml": `${XML}<workbook ${main} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr${options.date1904 ? ' date1904="1"' : ""}/><sheets>${sheets
      .map(
        (sheet, i) =>
          `<sheet name="${sheet.name}" sheetId="${i + 1}" r:id="rId${i + 1}"${sheet.state ? ` state="${sheet.state}"` : ""}/>`,
      )
      .join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join("")}</Relationships>`,
    "xl/sharedStrings.xml": `${XML}<sst ${main}>${(options.shared ?? []).join("")}</sst>`,
    ...(options.styles
      ? {
          "xl/styles.xml": `${XML}<styleSheet ${main}>${options.styles}</styleSheet>`,
        }
      : {}),
    ...Object.fromEntries(
      sheets.map((sheet, i) => [
        `xl/worksheets/sheet${i + 1}.xml`,
        `${XML}<worksheet ${main}><sheetData>${sheet.rows}</sheetData></worksheet>`,
      ]),
    ),
    ...options.parts,
  };
  return zipSync(
    Object.fromEntries(
      Object.entries(files)
        .filter((entry): entry is [string, string] => entry[1] !== null)
        .map(([path, xml]) => [path, strToU8(xml)]),
    ),
  );
}

export const utf8 = (text: string) => new TextEncoder().encode(text);
