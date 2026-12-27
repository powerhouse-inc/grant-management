/**
 * Reading files: the text of a PDF, DOCX, XLSX, HTML or plain text file,
 * page by page, and writing a zip. It runs the same in a browser and in
 * Node: bytes come in as a `Uint8Array` and nothing here opens a file.
 */
export {
  charsetOf,
  extensionOf,
  kindOfFile,
  mediaTypeOf,
} from "./kind-of-file.js";
export { decodeText } from "./decode-text.js";
export { topicDataLink, topicText } from "./eu-topic.js";
export {
  callDocumentLinks,
  callPageLinks,
  isDocumentLink,
  isSameSite,
  MAX_LINKED_FILES,
  MAX_LINKED_PAGES,
} from "./document-links.js";
export { normalizeText } from "./normalize-text.js";
export { PROBLEMS, problemCode } from "./problems.js";
export type { ProblemCode } from "./problems.js";
export {
  decodeHtml,
  pagesWithoutText,
  readFileText,
} from "./read-file-text.js";
export { checkUploadedForm, formOf, readForm } from "./read-form.js";
export { readHtml } from "./read-html.js";
export { isUnfilledText, needsBrowser } from "./unfilled-page.js";
export { unzipFiles, zipFiles } from "./zip-files.js";
export type { Unzipped } from "./zip-files.js";
export type {
  FileHint,
  FileKind,
  FileText,
  HtmlLink,
  ZipEntry,
} from "./types.js";
