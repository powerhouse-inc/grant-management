/**
 * A small reader for the XML inside Word and Excel files. It keeps element
 * names without their prefix, attributes and text, and nothing else. It
 * doesn't check that the XML is valid: a tag that is never closed just ends
 * where its parent ends.
 */

export type XmlElement = {
  /** The name without its prefix: `w:p` is `p`. */
  name: string;
  /** Attributes by name without prefix: `w:val` is `val`. */
  attributes: Partial<Record<string, string>>;
  children: (XmlElement | string)[];
};

const NAMED: Partial<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

const PIECE =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<![^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;

const ATTRIBUTE = /([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

const local = (name: string) => name.slice(name.indexOf(":") + 1);

function codePoint(code: number, whole: string): string {
  return Number.isInteger(code) && code > 0 && code <= 0x10ffff
    ? String.fromCodePoint(code)
    : whole;
}

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, name: string) => {
    if (name[0] !== "#") return NAMED[name] ?? whole;
    const hex = name[1] === "x" || name[1] === "X";
    return codePoint(
      hex ? parseInt(name.slice(2), 16) : Number(name.slice(1)),
      whole,
    );
  });
}

/** A group of a match, or undefined when that part of the pattern matched nothing. */
const group = (match: RegExpExecArray, index: number): string | undefined =>
  match[index];

function attributesOf(source: string): XmlElement["attributes"] {
  const attributes: XmlElement["attributes"] = {};
  for (const found of source.matchAll(ATTRIBUTE)) {
    attributes[local(found[1])] = decode(group(found, 2) ?? found[3]);
  }
  return attributes;
}

/** Reads XML into a tree. The element returned is a wrapper named `#root`. */
export function parseXml(xml: string): XmlElement {
  const root: XmlElement = { name: "#root", attributes: {}, children: [] };
  const open: XmlElement[] = [root];
  let at = 0;
  for (const piece of xml.matchAll(PIECE)) {
    const parent = open[open.length - 1];
    if (piece.index > at)
      parent.children.push(decode(xml.slice(at, piece.index)));
    at = piece.index + piece[0].length;
    const cdata = group(piece, 1);
    const closing = group(piece, 2);
    const opening = group(piece, 3);
    if (cdata !== undefined) {
      parent.children.push(cdata);
    } else if (closing !== undefined) {
      const index = open.findLastIndex((each) => each.name === local(closing));
      // A closing tag that matches nothing open is skipped.
      if (index > 0) open.length = index;
    } else if (opening !== undefined) {
      const element: XmlElement = {
        name: local(opening),
        attributes: attributesOf(piece[4]),
        children: [],
      };
      parent.children.push(element);
      if (piece[5] === "") open.push(element);
    }
  }
  if (at < xml.length)
    open[open.length - 1].children.push(decode(xml.slice(at)));
  return root;
}

/** The child elements with this name. */
export function childrenNamed(parent: XmlElement, name: string): XmlElement[] {
  return parent.children.filter(
    (child): child is XmlElement =>
      typeof child !== "string" && child.name === name,
  );
}

/** The first element with this name, anywhere below `parent`, or null. */
export function firstNamed(
  parent: XmlElement,
  name: string,
): XmlElement | null {
  for (const child of parent.children) {
    if (typeof child === "string") continue;
    if (child.name === name) return child;
    const below = firstNamed(child, name);
    if (below) return below;
  }
  return null;
}

/** All the text below an element, leaving out the elements named in `skip`. */
export function textOf(element: XmlElement, skip?: Set<string>): string {
  let text = "";
  for (const child of element.children) {
    if (typeof child === "string") text += child;
    else if (!skip?.has(child.name)) text += textOf(child, skip);
  }
  return text;
}
