import { NodeType, parse } from "node-html-parser";
import type { HTMLElement, Node } from "node-html-parser";
import { normalizeText } from "./normalize-text.js";
import type { HtmlLink } from "./types.js";

/** Elements whose content a browser never shows as text on the page. */
const NEVER_SHOWN = new Set([
  "head",
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "canvas",
  "iframe",
  "object",
  "embed",
  "audio",
  "video",
  "datalist",
]);

/** Elements that start on a new line and end with one. */
const BLOCKS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "caption",
  "dd",
  "details",
  "dialog",
  "div",
  "dl",
  "dt",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "li",
  "main",
  "nav",
  "ol",
  "option",
  "p",
  "pre",
  "section",
  "summary",
  "table",
  "tr",
  "ul",
]);

const HIDING_STYLE = /(^|;)\s*(display\s*:\s*none|visibility\s*:\s*hidden)/i;

/** Roles of the parts of a site that are the same on every page: its banner, menus, footer and search. */
const SITE_ROLES = new Set(["banner", "navigation", "contentinfo", "search"]);

/** An id or class that names a cookie or consent notice. */
const SITE_NOTICE = /(?:^|[\s_-])(?:cookies?|consent|gdpr)(?:$|[\s_-])/i;

/** Elements that hold a page's own content. A header or footer inside one is the content's. */
const CONTENT = new Set(["main", "article", "section"]);

/**
 * Whether the element is part of the site rather than of the page: its
 * banner, menus, footer, search, cookie notice, or a dialog kept out of
 * sight such as a sign-in form.
 */
function isSitePart(
  element: HTMLElement,
  tag: string,
  inContent: boolean,
): boolean {
  const role = element.getAttribute("role")?.toLowerCase() ?? "";
  if (SITE_ROLES.has(role) || tag === "nav") return true;
  if ((tag === "header" || tag === "footer") && !inContent) return true;
  if (element.getAttribute("aria-hidden") === "true") return true;
  return SITE_NOTICE.test(
    `${element.getAttribute("id") ?? ""} ${element.getAttribute("class") ?? ""}`,
  );
}

const isElement = (node: Node): node is HTMLElement =>
  node.nodeType === NodeType.ELEMENT_NODE;

/**
 * Whether the page hides this element from a person. Only what the element
 * says itself counts. A rule in a style sheet can't be seen from here.
 */
function isHidden(element: HTMLElement, tag: string): boolean {
  if (NEVER_SHOWN.has(tag)) return true;
  if (element.hasAttribute("hidden")) return true;
  if (tag === "dialog" && !element.hasAttribute("open")) return true;
  return HIDING_STYLE.test(element.getAttribute("style") ?? "");
}

const oneLine = (text: string) => normalizeText(text).replace(/\s+/g, " ");

/** What a link without text of its own is called: its label, its title, or the picture in it. */
function nameOf(link: HTMLElement): string {
  return oneLine(
    link.getAttribute("aria-label") ??
      link.getAttribute("title") ??
      link.querySelector("img[alt]")?.getAttribute("alt") ??
      "",
  );
}

/**
 * A link as a full web address without its fragment, or null when it isn't
 * a web address, such as `mailto:`. Without a base, a relative link stays as
 * the page wrote it.
 */
function addressOf(href: string, base: string | undefined): string | null {
  const written = href.trim();
  try {
    const url = new URL(written, base);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.hash = "";
    return url.href;
  } catch {
    const [path] = written.split("#");
    return path === "" ? null : path;
  }
}

function withoutFragment(address: string | undefined): string | undefined {
  return address === undefined
    ? undefined
    : (addressOf(address, undefined) ?? address);
}

/**
 * Visible text of a web page, and its links made absolute against `baseUrl`.
 * Each link comes once, without its fragment, in the order of the page. A
 * link inside a hidden element is left out, and so is a link to the page
 * itself.
 *
 * With `withoutSiteParts`, the site's header, menus, footer, search, cookie
 * notice and hidden dialogs are left out too, so a call's page gives the
 * call and not the site around it.
 */
export function readHtml(
  html: string,
  baseUrl?: string,
  options: { withoutSiteParts?: boolean } = {},
): { text: string; links: HtmlLink[] } {
  const root = parse(html, { comment: false });
  const page = withoutFragment(baseUrl);
  const ownBase = root.querySelector("base[href]")?.getAttribute("href");
  const base =
    ownBase === undefined ? page : (addressOf(ownBase, page) ?? page);
  const links = new Map<string, string>();
  const out: string[] = [];
  // Whether the line being written is still empty. Two blocks in a row then give one line break, not two.
  let lineIsEmpty = true;
  const breakLine = () => {
    if (!lineIsEmpty) out.push("\n");
    lineIsEmpty = true;
  };

  const visit = (node: Node, keepLines: boolean, inContent: boolean) => {
    if (!isElement(node)) {
      // The parser hands the doctype over as text.
      if (/^\s*<!doctype/i.test(node.rawText)) return;
      const text = keepLines ? node.text : node.text.replace(/\s+/g, " ");
      out.push(text);
      if (text.trim() !== "") lineIsEmpty = false;
      return;
    }
    const tag = node.rawTagName.toLowerCase();
    if (isHidden(node, tag)) return;
    if (options.withoutSiteParts && isSitePart(node, tag, inContent)) return;
    if (tag === "br") out.push("\n");
    const block = BLOCKS.has(tag);
    if (block) breakLine();
    const start = out.length;
    const content =
      inContent ||
      CONTENT.has(tag) ||
      node.getAttribute("role")?.toLowerCase() === "main";
    for (const child of node.childNodes)
      visit(child, keepLines || tag === "pre", content);
    const href =
      tag === "a" || tag === "area" ? node.getAttribute("href") : undefined;
    const address = href === undefined ? null : addressOf(href, base);
    if (address !== null && address !== page) {
      const text = oneLine(out.slice(start).join("")) || nameOf(node);
      if (!links.get(address)) links.set(address, text);
    }
    if (tag === "td" || tag === "th") {
      out.push("\t");
      lineIsEmpty = false;
    }
    if (block) breakLine();
  };
  // The parser's own root has no tag name, so the walk starts at its children.
  for (const child of root.childNodes) visit(child, false, false);

  return {
    text: normalizeText(out.join("")),
    links: [...links].map(([href, text]) => ({ href, text })),
  };
}
