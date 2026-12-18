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
 * The kinds of document the readers take, by the end of the link. Old Word
 * and Excel files aren't read (ADR 0008), and pictures and pages aren't
 * documents of the call.
 */
const DOCUMENT_EXTENSIONS = new Set([
  "pdf",
  "docx",
  "docm",
  "xlsx",
  "xlsm",
  "zip",
]);

/** The parts of a site that are the same on every page, not the call's. */
const SITE_PARTS =
  'header, nav, footer, [role="banner"], [role="navigation"], [role="contentinfo"]';

/** Whether a web link names a document the readers take. */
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
 * The documents a call's page links to, made absolute against `pageUrl`,
 * once each and in the page's order, at most `limit`. Links in the site's
 * header, navigation and footer are left out, and so is anything hidden.
 */
export function callDocumentLinks(
  html: string,
  pageUrl: string,
  limit: number = MAX_LINKED_FILES,
): HtmlLink[] {
  const root = parse(html, { comment: false });
  for (const part of root.querySelectorAll(SITE_PARTS)) part.remove();
  return readHtml(root.toString(), pageUrl)
    .links.filter((link) => isDocumentLink(link.href))
    .slice(0, limit);
}
