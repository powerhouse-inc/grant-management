import { extractFormFields, extractTextItems, getDocumentProxy } from "unpdf";
import { normalizeText } from "./normalize-text.js";
import { PROBLEMS } from "./problems.js";
import type { FileText } from "./types.js";

const fail = (problem: string): FileText => ({
  kind: "PDF",
  pages: [],
  problem,
});

type TextItem = {
  str: string;
  width: number;
  fontSize: number;
  hasEOL: boolean;
};

/**
 * A gap this much wider than the letters is the space between two table
 * cells, not the space between two words. It becomes a tab, so "3" in one
 * column and "12.500,00" in the next aren't read as one number.
 */
const CELL_GAP = 1.5;

function pageText(items: TextItem[]): string {
  return items
    .map((item) => {
      const gap =
        item.str.trim() === "" && item.width > item.fontSize * CELL_GAP;
      return (gap ? "\t" : item.str) + (item.hasEOL ? "\n" : "");
    })
    .join("");
}

/** The field types whose value is text a person typed or chose. A box's value is only "Off" or a code. */
const TYPED = new Set(["text", "combobox", "listbox"]);

/**
 * One string per page, in the order the PDF draws its text. What a person
 * filled into the form's fields comes at the end of the field's page: it
 * isn't part of the page's own text. A page without text is an empty string.
 */
export async function readPdf(bytes: Uint8Array): Promise<FileText> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    // PDF.js takes the bytes it is given for itself. It gets a copy, so the caller's bytes stay usable.
    pdf = await getDocumentProxy(bytes.slice(), { verbosity: 0 });
  } catch (error) {
    return fail(
      error instanceof Error && error.name === "PasswordException"
        ? PROBLEMS.pdfLocked
        : PROBLEMS.pdfDamaged,
    );
  }
  try {
    const { items } = await extractTextItems(pdf);
    const pages = items.map(pageText);
    if (pages.length === 0) return fail(PROBLEMS.pdfDamaged);
    // A form that can't be read costs its typed answers, not the text of the pages.
    const fields = await extractFormFields(pdf).catch(() => []);
    for (const field of fields) {
      if (!TYPED.has(field.type) || !field.value) continue;
      const page = Math.min(field.pageNumber ?? 1, pages.length) - 1;
      pages[page] += `\n${field.value}`;
    }
    const cleaned = pages.map(normalizeText);
    return cleaned.some((page) => page !== "")
      ? { kind: "PDF", pages: cleaned, problem: null }
      : fail(PROBLEMS.pdfScan);
  } catch {
    return fail(PROBLEMS.pdfDamaged);
  } finally {
    await pdf.loadingTask.destroy().catch(() => undefined);
  }
}
