/**
 * Short, stable fingerprints that jobs build ids from, so the same thing
 * gets the same id on every run. Not a secret and not a check of integrity.
 */

/** A short, stable fingerprint of a text (FNV-1a, 32 bits). */
export function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/** Letters and digits only, in lower case: spaces, capitals and stops don't make a text new. */
export const normalised = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
