/**
 * Web pages that arrive empty and are filled by script in a browser: what
 * comes over the wire is a menu, "Loading…" and many scripts. Reading that
 * as the call finds nothing and costs a model's time, so such a page is
 * told from a page that is only short, and what it honestly says of itself
 * is kept: its title and description, its structured data, and sentences in
 * the data its scripts start from.
 *
 * Anybody can write a page, and one may be 25 MB: nothing here looks at the
 * same letters again and again, as an open-ended pattern does that starts anew
 * at every word.
 */
import { parse } from "node-html-parser";
import type { HTMLElement, Node } from "node-html-parser";
import { normalizeText } from "./normalize-text.js";
import { problemCode } from "./problems.js";

/** A page with as much text as this says something, whatever else it still loads. */
const SHORT_PAGE = 1000;
/** Sentences of this length in all: the page speaks for itself, and only a part of it loads. */
const OWN_WORDS = 200;
/** What a page says of itself in this many letters of sentences may be the call. */
const ENOUGH_WORDS = 600;
/** Scripts outweigh the text this many times. One in a file of its own counts as so many letters. */
const SCRIPTS_OUTWEIGH = 10;
const SCRIPT_FILE = 2000;

const LOADING =
  /^\s*(?:loading|please wait|just a moment|wird geladen|lädt|nalaganje|chargement|cargando|caricamento|laden)\b[^\p{L}]{0,5}(?:page|content)?[\s.…]*$/imu;
const NEEDS_SCRIPT =
  /\b(?:enable|requires?|turn on|activate)\b.*\bjavascript\b/i;
/** The element an app of its own draws into. */
const ROOTS = "#root, #app, #__next, #__nuxt, #___gatsby, [data-reactroot]";
/** Data that isn't about the page: its interface in every language, and what it looks like. */
const NOT_THE_PAGE =
  /^(?:@.*|.*(?:i18n|messages|translations?|locales?).*|class(?:Name)?|style|d|src|href|url|id|logo|image)$/i;
const NOT_FOUND = /\bpage\b.*\b(?:not|n't|never)\b.*\b(?:exist|found)/i;
/** No word, name of data or such notice is longer; what is isn't looked into. */
const MOST_WORD = 100;
const MOST_NOTICE = 300;
/** Data inside data, this deep, holds no call. */
const MOST_DEPTH = 100;

/** Where a page has its own content, and how much of it says something. */
const CONTENT = 'main, [role="main"], article, table, dl';
const OWN_LETTERS = 30;
/** What a menu holds, and what nobody sees. */
const NOT_CONTENT =
  /^(?:a|button|nav|script|style|noscript|template|svg|iframe)$/i;
/** A year, a sum or a rate: a menu has none, but the line about its rights may. */
const FACT = /[€$£¥%]|\b(?:EUR|USD|GBP|CHF)\b|(?<!\d)20\d\d(?!\d)/;
const RIGHTS = /©|\(c\)|copyright|rights reserved/i;

/** The lines that are sentences: eight words or more, written as people write. */
export function sentencesIn(text: string): string[] {
  return text.split("\n").flatMap((line) => {
    const said = line.trim();
    const words = said.split(/\s+/);
    const plain = words.filter(
      (word) =>
        word.length <= MOST_WORD &&
        /^[\p{P}\p{Sc}+]*[\p{L}\p{N}][\p{L}\p{N}’'.,/%&-]*[\p{P}\p{Sc}+]*$/u.test(
          word,
        ),
    );
    // An icon's lines ("M3 10a2 2 0 0 1…") are made of numbers.
    const spoken = words.filter((word) => /^\P{N}*\p{L}{2}\P{N}*$/u.test(word));
    return words.length >= 8 &&
      /^[\p{P}]*[\p{Lu}\p{N}]/u.test(said) &&
      /[.!?:;,]/.test(said) &&
      plain.length >= words.length * 0.9 &&
      spoken.length >= words.length * 0.5 &&
      !(said.length <= MOST_NOTICE && NOT_FOUND.test(said))
      ? [said]
      : [];
  });
}

const lettersOf = (lines: readonly string[]) =>
  lines.reduce((sum, line) => sum + line.length, 0);

const saysFacts = (text: string) =>
  text.split("\n").some((line) => FACT.test(line) && !RIGHTS.test(line));

/** Whether a page's text is what stands there before a script fills it. */
export const isUnfilledText = (text: string): boolean =>
  text.length < SHORT_PAGE &&
  LOADING.test(text) &&
  !saysFacts(text) &&
  lettersOf(sentencesIn(text)) < OWN_WORDS;

/** Whether nothing of a file is the call's: its page needs a browser. */
export const needsBrowser = (
  problem: string | null | undefined,
  pages: readonly string[],
): boolean =>
  (problem != null && problemCode(problem) === "needsBrowser") ||
  isUnfilledText(pages.join("\n"));

/** What a part of a page shows beside its links and buttons. */
const ownText = (node: Node): string =>
  NOT_CONTENT.test(node.rawTagName ?? "")
    ? ""
    : node.childNodes.length === 0
      ? node.text
      : node.childNodes.map(ownText).join("\n");

/** Whether a short page has content of its own, such as a table or a list. */
const hasContent = (root: HTMLElement): boolean =>
  root
    .querySelectorAll(CONTENT)
    .slice(0, 10)
    .some((part) => {
      const lines = ownText(part)
        .split("\n")
        .map((line) => line.trim())
        .filter((line) => !LOADING.test(line) && !RIGHTS.test(line));
      return lettersOf(lines) >= OWN_LETTERS;
    });

/** Whether scripts outweigh the text, and the page waits for them. */
function waitsForScripts(root: HTMLElement, text: string): boolean {
  const scripts = root
    .querySelectorAll("script")
    .filter((script) => !/json/i.test(script.getAttribute("type") ?? ""));
  if (scripts.length === 0 || text.length >= SHORT_PAGE) return false;
  if (text === "") return true;
  if (lettersOf(sentencesIn(text)) >= OWN_WORDS) return false;
  if (saysFacts(text) || hasContent(root)) return false;
  const weight = scripts.reduce(
    (sum, script) =>
      sum + (script.hasAttribute("src") ? SCRIPT_FILE : script.rawText.length),
    0,
  );
  if (weight < text.length * SCRIPTS_OUTWEIGH) return false;
  return (
    LOADING.test(text) ||
    root
      .querySelectorAll(ROOTS)
      .slice(0, 10)
      .some((each) => each.text.trim() === "") ||
    (text.length < OWN_WORDS &&
      root
        .querySelectorAll("noscript")
        .slice(0, 10)
        .some((each) =>
          NEEDS_SCRIPT.test(each.text.trim().slice(0, MOST_NOTICE)),
        ))
  );
}

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/** Every text and number in some data, with the name it stands under. */
function leaves(
  value: unknown,
  name = "",
  depth = 0,
): { name: string; text: string }[] {
  if (depth > MOST_DEPTH || name.length > MOST_WORD || NOT_THE_PAGE.test(name))
    return [];
  if (typeof value === "string" || typeof value === "number")
    return [{ name, text: String(value) }];
  if (Array.isArray(value))
    return value.flatMap((each) => leaves(each, name, depth + 1));
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, each]) =>
    leaves(each, key, depth + 1),
  );
}

/** Text that may be HTML itself, as plain lines. */
const plainOf = (text: string) =>
  normalizeText(
    /<\w[^<>]*>/.test(text)
      ? parse(text.replace(/<(?:br|\/p|\/li|\/h\d|\/div)\b[^<>]*>/gi, "$&\n"))
          .text
      : text,
  );

const PIECE = "self.__next_f.push([1,";
/** The text that a script of React's hands over; empty for any other. */
function pieceIn(script: string): string {
  const from = script.indexOf(`${PIECE}"`);
  const to = script.lastIndexOf('"])');
  if (from < 0 || to <= from) return "";
  const text = jsonOf(script.slice(from + PIECE.length, to + 1));
  return typeof text === "string" ? text : "";
}

/** What stands between quotes in a text and is long enough for a sentence. */
function quotedIn(text: string): string[] {
  const found: string[] = [];
  let from = -1;
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === "\\") at += 1;
    else if (text[at] === '"') {
      const isLong = from >= 0 && at - from > 40;
      const words = isLong ? jsonOf(text.slice(from, at + 1)) : null;
      if (typeof words === "string") found.push(words);
      from = isLong ? -1 : at;
    }
  }
  return found;
}

/** What the page says of itself outside of what a browser shows. */
function saidOfItself(root: HTMLElement): string[] {
  const meta = (name: string) =>
    root
      .querySelector(`meta[name="${name}"], meta[property="${name}"]`)
      ?.getAttribute("content") ?? "";
  const structured = root
    .querySelectorAll('script[type="application/ld+json"]')
    .flatMap((script) => leaves(jsonOf(script.rawText)))
    .filter(({ text }) => !/^https?:/i.test(text))
    .map(({ name, text }) => `${name}: ${plainOf(text)}`);
  const data = root
    .querySelectorAll('script[type="application/json"]')
    .flatMap((script) => leaves(jsonOf(script.rawText)))
    .map(({ text }) => text);
  // React sends its page as pieces of text, in which the page's words are quoted.
  const quoted = quotedIn(
    root
      .querySelectorAll("script")
      .map((script) => pieceIn(script.rawText))
      .join(""),
  );
  const lines = [
    meta("og:title") || (root.querySelector("title")?.text ?? ""),
    meta("og:description"),
    meta("description"),
    ...structured,
    ...[...data, ...quoted].flatMap((text) => sentencesIn(plainOf(text))),
  ];
  return [...new Set(lines.map((line) => line.trim()).filter(Boolean))];
}

/**
 * Null for a page as it should be. Otherwise what an empty one says of
 * itself, and whether that is enough to be read as the call.
 */
export function unfilledPage(
  html: string,
  text: string,
): { text: string; isEnough: boolean } | null {
  if (text.length >= SHORT_PAGE) return null;
  const root = parse(html, { comment: false });
  if (!waitsForScripts(root, text)) return null;
  const said = [...new Set([...saidOfItself(root), ...sentencesIn(text)])];
  return {
    text: said.join("\n"),
    isEnough: lettersOf(sentencesIn(said.join("\n"))) >= ENOUGH_WORDS,
  };
}
