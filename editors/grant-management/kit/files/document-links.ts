/**
 * What a call's web page links to that belongs to the call: its documents,
 * such as its guide, forms and budget sheet, and the pages of its own site
 * that hold the rules or say who was funded. A call added by its page is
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

/** How many pages of its site a call's page brings, at most (ADR 0054). */
export const MAX_LINKED_PAGES = 8;

/** The most of those that say who was funded, so the rules always have room. */
const FUNDED_PAGES_MOST = 3;

/**
 * The start of a word that says a page holds the call's rules, in the
 * languages calls come in.
 */
const RULE_WORDS = [
  "eligib",
  "criteria",
  "guideline",
  "guidance",
  "rule",
  "faq",
  "apply",
  "applying",
  "requirement",
  "terms",
  "how-it-works",
  "pogoj",
  "navodil",
  "pojasnil",
  "vprasanj",
  "razpisn",
  "richtlini",
  "bedingung",
  "bewerb",
  "requisit",
  "criteri",
  "critere",
  "reglement",
  "condizion",
  "bando",
];
/** The start of a word that says a page shows who was funded. */
const FUNDED_WORDS = [
  "grantee",
  "recipient",
  "winner",
  "awarded",
  "awardee",
  "portfolio",
  "funded",
  "invested",
  "cohort",
  "past-project",
  "past-grant",
  "prejemnik",
  "gefordert",
  "beneficia",
];
/** What a list of grants calls the link to the funder's own page of a call. */
const OFFICIAL_PAGE =
  /^(visit-)?(the-)?official-(web-?)?(site|page|call)|^(program|programme|grant|call|funder)-(web-?)?(site|page)$/;
/** Pages about the site or its users, whatever else their link says. */
const NOT_THE_CALL =
  /privac|cookie|login|log-in|sign-?in|sign-?up|account|career|jobs|press|terms-(of-)?(service|use)|terms-and-conditions-of-use|imprint/;

/** Text to look for words in: lower case, no accents, a dash between words. */
const plainWords = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-");

const saysOneOf = (text: string, words: readonly string[]) =>
  words.some((word) => `-${text}`.includes(`-${word}`));

const siteOf = (url: URL) => url.hostname.toLowerCase().replace(/^www\./, "");

/** Whether two web links are on one site, with or without `www`. */
export function isSameSite(a: string, b: string): boolean {
  try {
    return siteOf(new URL(a)) === siteOf(new URL(b));
  } catch {
    return false;
  }
}

const pageKey = (href: string) =>
  documentKey(href)?.replace(/\/$/, "").replace("://www.", "://") ?? null;

/** The part of a site a call's page is in: its folder, its own address at the top of the site, or all of a site it is the front page of. */
function folderOf(pageUrl: string): string {
  const path = new URL(pageUrl).pathname.replace(/\/$/, "");
  const folder = path.slice(0, path.lastIndexOf("/") + 1);
  return folder === "/" || folder === "" ? `${path}/` : folder;
}

/**
 * The pages a call's page links to that hold the call's rules or say who
 * was funded, by what the link says and where it goes: the rules first, once
 * each, at most `MAX_LINKED_PAGES`. They are pages of its own site, and one
 * of another site only where a list of grants names it the official one. The
 * menus of the site count only for links in the call's own folder, so a
 * company's general help pages stay out.
 */
export function callPageLinks(html: string, pageUrl: string): HtmlLink[] {
  const root = parse(html, { comment: false });
  const menus = root.querySelectorAll(SITE_PARTS).map((part) => {
    part.remove();
    return part.toString();
  });
  const folder = folderOf(pageUrl);
  const inMenus = readHtml(menus.join("\n"), pageUrl).links.filter((link) =>
    new URL(link.href).pathname.startsWith(folder),
  );
  const seen = new Set([pageKey(pageUrl)]);
  const rules: HtmlLink[] = [];
  const funded: HtmlLink[] = [];
  for (const link of [
    ...readHtml(root.toString(), pageUrl).links,
    ...inMenus,
  ]) {
    const key = pageKey(link.href);
    if (key === null || seen.has(key)) continue;
    if (isDocumentLink(link.href)) continue;
    const official = OFFICIAL_PAGE.test(plainWords(link.text.trim()));
    if (!official && !isSameSite(link.href, pageUrl)) continue;
    const says = `${plainWords(link.text)}-${plainWords(new URL(link.href).pathname)}`;
    if (NOT_THE_CALL.test(says)) continue;
    const list =
      official || saysOneOf(says, RULE_WORDS)
        ? rules
        : saysOneOf(says, FUNDED_WORDS)
          ? funded
          : null;
    if (list === null) continue;
    seen.add(key);
    list.push(link);
  }
  const room = MAX_LINKED_PAGES - Math.min(funded.length, FUNDED_PAGES_MOST);
  const first = rules.slice(0, room);
  return [...first, ...funded.slice(0, MAX_LINKED_PAGES - first.length)];
}
