/**
 * Why a file couldn't be read. These sentences are stored with the file, so
 * each one says what to do next where there is something to do. They stay
 * English and never change: a screen finds a stored sentence's code with
 * `problemCode` and says it from its own strings file.
 */
export const PROBLEMS = {
  empty: "The file is empty.",
  oldDoc: "An old .doc file. Upload a DOCX or PDF copy as well.",
  oldXls: "An old .xls file. Upload an XLSX or PDF copy as well.",
  oldOffice: "An old Office file. Upload a DOCX, XLSX or PDF copy as well.",
  unknownKind:
    "This kind of file isn't read. Upload a PDF, DOCX or XLSX copy as well.",
  pdfDamaged: "This PDF is damaged and couldn't be opened.",
  pdfLocked:
    "This PDF is locked with a password. Upload a copy without the password.",
  pdfScan:
    "This PDF is a scan without text. A person must enter its items by hand.",
  zipDamaged: "This file is damaged and couldn't be opened.",
  zipTooBig: "This file is too big to read.",
  zipNoReadableFiles:
    "This ZIP has no file we can read. Put PDF, Word, Excel, web page or text files in it.",
  zipTooManyFiles:
    "This ZIP has too many files. Split it into smaller ZIP files.",
  notOffice: "This zip file is neither a Word file nor an Excel file.",
  docxNoText:
    "This Word file has no text. If it holds scans, a person must enter its items by hand.",
  xlsxNoValues: "This Excel file has no values in its sheets.",
  htmlNoText:
    "This web page has no text to read. It may only show its text in a browser.",
  needsBrowser:
    "This page shows its text only in a browser. Add the page as a PDF, or paste its text.",
  textNoText: "The file has no text.",
  failed: "The file couldn't be read.",
} as const;

export type ProblemCode = keyof typeof PROBLEMS;

/** The code of a stored problem sentence, or null for one written elsewhere. */
export function problemCode(text: string): ProblemCode | null {
  const trimmed = text.trim();
  const found = (Object.keys(PROBLEMS) as ProblemCode[]).find(
    (code) => PROBLEMS[code] === trimmed,
  );
  return found ?? null;
}
