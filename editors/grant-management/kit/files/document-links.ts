/**
 * The documents a call's web page links to: its guide, forms, budget sheet
 * and the like, which are the call's own files. A call added by its page is
 * read from these as well as from the page.
 */
import { parse } from "node-html-parser";
import { extensionOf } from "./kind-of-file.js";
import { readHtml } from "./read-html.js";
import type { HtmlLink } from "./types.js";

/** How many of a page's documents become files of the call, at most. */
export const MAX_LINKED_FILES = 15;

/**
 * The kinds of document a call's page brings, by the end of the link: the
 * ones the readers take, and old Word and Excel files. Those aren't read
 * (ADR 0008), but a funder's form often comes as one. As a file of the call
 * it is fetched, and its problem asks for a DOCX, XLSX or PDF copy, so a
 * person learns the form exists (ADR 0028). Pictures and pages aren't
 * documents of the call.
 */
const DOCUMENT_EXTENSIONS = new Set([
  "pdf",
  "docx",
  "docm",
  "xlsx",
  "xlsm",
  "zip",
  "doc",
  "xls",
]);

/** The parts of a site that are the same on every page, not the call's. */
const SITE_PARTS =
  'header, nav, footer, [role="banner"], [role="navigation"], [role="contentinfo"]';

/** Whether a web link names a document of the call: one the readers take, or an old Word or Excel file. */
export function isDocumentLink(href: string): boolean {
  try {
    const url = new URL(href);
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    return DOCUMENT_EXTENSIONS.has(extensionOf(url.pathname));
  } catch {
    return false;
  }
}

/**
 * What names one document whatever its link carries after the path: the
 * link without its query and fragment. A site that signs its links, or adds
 * `?v=2`, gives the same document a new link on every visit. Null for a
 * link that isn't http or https.
 */
export function documentKey(href: string): string | null {
  try {
    const url = new URL(href);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return `${url.origin}${url.pathname}`;
  } catch {
    return null;
  }
}

/**
 * The documents a call's page links to, made absolute against `pageUrl`,
 * once each and in the page's order, at most `limit`. Two links that differ
 * only in their query or fragment are one document, the first one. Links in
 * the site's header, navigation and footer are left out, and so is anything
 * hidden.
 */
export function callDocumentLinks(
  html: string,
  pageUrl: string,
  limit: number = MAX_LINKED_FILES,
): HtmlLink[] {
  const root = parse(html, { comment: false });
  for (const part of root.querySelectorAll(SITE_PARTS)) part.remove();
  const seen = new Set<string>();
  return readHtml(root.toString(), pageUrl)
    .links.filter((link) => {
      const key = documentKey(link.href);
      if (key === null || seen.has(key) || !isDocumentLink(link.href)) {
        return false;
      }
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}
