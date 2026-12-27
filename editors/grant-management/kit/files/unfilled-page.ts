/**
 * Web pages that arrive empty and are filled by script in a browser: what
 * comes over the wire is a menu, "Loading…" and many scripts. Reading that
 * as the call finds nothing and costs a model's time, so such a page is
 * told from a page that is only short, and what it honestly says of itself
 * is kept: its title and description, its structured data, and sentences in
 * the data its scripts start from.
 */
import { parse } from "node-html-parser";
import type { HTMLElement } from "node-html-parser";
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

/** The lines that are sentences: eight words or more, written as people write. */
export function sentencesIn(text: string): string[] {
  return text.split("\n").flatMap((line) => {
    const said = line.trim();
    const words = said.split(/\s+/);
    const plain = words.filter((word) =>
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
      !NOT_FOUND.test(said)
      ? [said]
      : [];
  });
}

const lettersOf = (lines: readonly string[]) =>
  lines.reduce((sum, line) => sum + line.length, 0);

/** Whether a page's text is what stands there before a script fills it. */
export const isUnfilledText = (text: string): boolean =>
  text.length < SHORT_PAGE &&
  LOADING.test(text) &&
  lettersOf(sentencesIn(text)) < OWN_WORDS;

/** Whether nothing of a file is the call's: its page needs a browser. */
export const needsBrowser = (
  problem: string | null | undefined,
  pages: readonly string[],
): boolean =>
  (problem != null && problemCode(problem) === "needsBrowser") ||
  isUnfilledText(pages.join("\n"));

/** Whether scripts outweigh the text, and the page waits for them. */
function waitsForScripts(root: HTMLElement, text: string): boolean {
  const scripts = root
    .querySelectorAll("script")
    .filter((script) => !/json/i.test(script.getAttribute("type") ?? ""));
  if (scripts.length === 0 || text.length >= SHORT_PAGE) return false;
  if (text === "") return true;
  if (lettersOf(sentencesIn(text)) >= OWN_WORDS) return false;
  const weight = scripts.reduce(
    (sum, script) =>
      sum + (script.hasAttribute("src") ? SCRIPT_FILE : script.rawText.length),
    0,
  );
  if (weight < text.length * SCRIPTS_OUTWEIGH) return false;
  return (
    LOADING.test(text) ||
    root.querySelectorAll(ROOTS).some((each) => each.text.trim() === "") ||
    (text.length < OWN_WORDS &&
      root
        .querySelectorAll("noscript")
        .some((each) => NEEDS_SCRIPT.test(each.text)))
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
function leaves(value: unknown, name = ""): { name: string; text: string }[] {
  if (NOT_THE_PAGE.test(name)) return [];
  if (typeof value === "string" || typeof value === "number")
    return [{ name, text: String(value) }];
  if (Array.isArray(value)) return value.flatMap((each) => leaves(each, name));
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, each]) => leaves(each, key));
}

/** Text that may be HTML itself, as plain lines. */
const plainOf = (text: string) =>
  normalizeText(
    /<\w+[^>]*>/.test(text)
      ? parse(text.replace(/<(?:br|\/p|\/li|\/h\d|\/div)\b[^>]*>/gi, "$&\n"))
          .text
      : text,
  );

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
  const pushed = root.querySelectorAll("script").flatMap((script) => {
    const piece = /self\.__next_f\.push\(\[1,(".*")\]\)/s
      .exec(script.rawText)
      ?.at(1);
    const text = piece === undefined ? null : jsonOf(piece);
    return typeof text === "string" ? [text] : [];
  });
  const quoted = [
    ...pushed.join("").matchAll(/"(?:[^"\\]|\\.){40,}"/g),
  ].flatMap(([each]) => {
    const text = jsonOf(each);
    return typeof text === "string" ? [text] : [];
  });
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
