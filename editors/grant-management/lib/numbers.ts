/**
 * Reading a number a person typed into a form of any screen. People
 * write `50000`, `50 000`, `50,000`, `50.000`, `12.500,50` or `12,500.50`
 * for the same kind of amount, so the separators are read from their
 * places, not from one locale. Input that could mean two numbers is
 * refused, so a correction never saves a number a hundred or a thousand
 * times off.
 */

/**
 * - `AMOUNT`: money. A lone separator before exactly three digits groups
 *   thousands (`50,000` is fifty thousand). At most two decimals.
 * - `DECIMAL`: a rate or points. Decimals are allowed, so a lone separator
 *   before exactly three digits could be either and is refused.
 * - `WHOLE`: a count, a page or a year. Thousands may be grouped; no decimals.
 */
export type NumberKind = "AMOUNT" | "DECIMAL" | "WHOLE";

export type ReadNumber =
  | { ok: true; value: number | null }
  | { ok: false; problem: "NOT_A_NUMBER" | "AMBIGUOUS" };

const notANumber: ReadNumber = { ok: false, problem: "NOT_A_NUMBER" };
const ambiguous: ReadNumber = { ok: false, problem: "AMBIGUOUS" };

/** Spaces of every width (`\s` takes them all) and the apostrophe only ever group thousands. */
const GROUPING_ONLY = /[\s']/;

/** True when digits split at a separator form thousands: 1–3 digits, then threes. */
function groupsOfThree(groups: readonly string[]): boolean {
  return groups.every((group, index) =>
    index === 0 ? /^\d{1,3}$/.test(group) : /^\d{3}$/.test(group),
  );
}

/**
 * The number in `typed`: null when the field is empty. Negative numbers are
 * never asked for, so a sign makes it no number.
 */
export function readNumber(typed: string, kind: NumberKind): ReadNumber {
  const text = typed.trim();
  if (text === "") return { ok: true, value: null };
  if (!/^\d(?:[\d.,\s']*\d)?$/.test(text)) return notANumber;

  // The text holds only digits and ASCII marks here, so splitting it is safe.
  const marks = text.split("").filter((each) => !/\d/.test(each));
  if (marks.length === 0) return { ok: true, value: Number(text) };

  const points = marks.filter((each) => each === ".").length;
  const commas = marks.filter((each) => each === ",").length;
  const grouped = marks.some((each) => GROUPING_ONLY.test(each));

  // Which mark, if any, separates the decimals.
  let decimal: "." | "," | null = null;
  if (points > 0 && commas > 0) {
    // Both: the last one is the decimal mark and comes only once.
    decimal = text.lastIndexOf(".") > text.lastIndexOf(",") ? "." : ",";
    if ((decimal === "." ? points : commas) > 1) return notANumber;
  } else if (points + commas === 1) {
    const mark = points === 1 ? "." : ",";
    const after = text.length - text.indexOf(mark) - 1;
    const before = text.slice(0, text.indexOf(mark));
    if (grouped || after !== 3 || /^0+$/.test(before)) {
      // With spaces for thousands the mark can only be the decimal one.
      decimal = mark;
    } else if (kind === "DECIMAL") {
      return ambiguous;
    }
    // Otherwise it groups thousands, as in 50,000.
  }

  const [whole, fraction = ""] =
    decimal === null ? [text] : text.split(decimal);
  const groups = whole.split(/[.,\s']/);
  if (groups.length > 1 && !groupsOfThree(groups)) return notANumber;
  if (fraction !== "" && !/^\d+$/.test(fraction)) return notANumber;
  if (decimal !== null && kind === "WHOLE") return notANumber;
  if (decimal !== null && kind === "AMOUNT" && fraction.length > 2) {
    return notANumber;
  }
  const digits = groups.join("");
  return {
    ok: true,
    value: Number(fraction === "" ? digits : `${digits}.${fraction}`),
  };
}
