import { checkForm } from "../rules/check-form.js";
import type { ConfirmedForm, ReadForm } from "../rules/check-form.js";
import type { CodeFinding } from "../rules/check-budget.js";
import { pagesWithoutText, readFileText } from "./read-file-text.js";
import type { FileHint, FileText } from "./types.js";

/** What `checkForm` needs, from a file that was already read. */
export function formOf(file: FileText): ReadForm {
  return file.problem === null
    ? { readable: true, text: file.pages.join("\n") }
    : { readable: false, problem: file.problem };
}

/**
 * Reads a funder's form that a person filled in and uploaded, and gives
 * `checkForm` its second argument. A file that couldn't be read comes back
 * as unreadable with the reason, so the check says so instead of passing it.
 */
export async function readForm(
  bytes: Uint8Array,
  hint: FileHint,
): Promise<ReadForm> {
  return formOf(await readFileText(bytes, hint));
}

const listed = (pages: number[]) =>
  pages.length === 1
    ? `Page ${pages[0]} is a scan`
    : `Pages ${pages.slice(0, -1).join(", ")} and ${pages.at(-1)} are scans`;

/**
 * Reads an uploaded form and checks it against what was confirmed. When
 * some pages are scans without text, it adds a finding that says which, so
 * a part that wasn't checked is never passed in silence.
 */
export async function checkUploadedForm(
  confirmed: ConfirmedForm,
  bytes: Uint8Array,
  hint: FileHint,
): Promise<CodeFinding[]> {
  const file = await readFileText(bytes, hint);
  const findings = checkForm(confirmed, formOf(file));
  const unread = pagesWithoutText(file);
  if (unread.length === 0) return findings;
  return [
    ...findings,
    {
      check: "form.pages-unread",
      blocks: false,
      rowId: null,
      text: `${listed(unread)} without text, so ${unread.length === 1 ? "it wasn't" : "they weren't"} checked.`,
    },
  ];
}
