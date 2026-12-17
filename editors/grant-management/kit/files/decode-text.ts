/**
 * Turns the bytes of a text file into a string. Most files are UTF-8. Older
 * Slovenian pages and exports use Windows-1250, where č, š and ž are single
 * bytes, so that is the fallback when the bytes aren't UTF-8.
 */

const FALLBACK = "windows-1250";

function decoder(charset: string, fatal = false): TextDecoder | null {
  try {
    return new TextDecoder(charset, { fatal });
  } catch {
    // The file named a charset this runtime doesn't know.
    return null;
  }
}

function byteOrderMark(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
    return "utf-8";
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return "utf-16le";
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return "utf-16be";
  return null;
}

/**
 * @param charset the charset the sender named, if any. A byte order mark at
 * the start of the file wins over it. A file said to be UTF-8 that isn't is
 * read with the fallback, because a wrong label is more common than a file
 * with broken letters.
 */
export function decodeText(bytes: Uint8Array, charset?: string | null): string {
  const named = (byteOrderMark(bytes) ?? charset ?? "").trim();
  const chosen = /^(utf-?8)?$/i.test(named) ? null : decoder(named);
  if (chosen) return chosen.decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder(FALLBACK).decode(bytes);
  }
}

/** The charset a web page names in its own `<meta>` tag, or null. */
export function charsetInHtml(bytes: Uint8Array): string | null {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const found = /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head);
  return found ? found[1] : null;
}

/** Whether a byte order mark says these bytes are text. */
export const hasByteOrderMark = (bytes: Uint8Array) =>
  byteOrderMark(bytes) !== null;
