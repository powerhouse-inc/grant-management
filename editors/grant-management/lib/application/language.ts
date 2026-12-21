/**
 * Which language a person writes a row in. The screens are in English, but
 * an application is written in a language the call takes (FR-27). When the
 * call takes English, nothing needs saying; when it names only others, the
 * row editor says which.
 */
import { strings } from "../../ui/strings.js";
import { fill } from "../call/text.js";

const names = new Intl.DisplayNames(["en"], { type: "language" });

/** "Slovenian" for "sl"; the code itself when the runtime has no name for it. */
export function languageName(code: string): string {
  try {
    const name = names.of(code);
    return name === undefined || name === code ? code : name;
  } catch {
    // Not a language code at all.
    return code;
  }
}

/** The sentence for the row editor, or null when English will do or the call says nothing. */
export function writeInHint(languages: readonly string[]): string | null {
  const codes = [...new Set(languages.map((each) => each.trim()))].filter(
    (each) => each !== "",
  );
  if (codes.length === 0) return null;
  if (codes.some((each) => /^en(-|$)/i.test(each))) return null;
  const [first, ...more] = codes.map(languageName);
  if (more.length === 0)
    return fill(strings.application.writeInOne, { language: first });
  const last = more.pop();
  return fill(strings.application.writeInMany, {
    languages: `${[first, ...more].join(", ")}${strings.application.languageOr}${last}`,
  });
}
