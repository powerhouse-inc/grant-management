/**
 * Confidential items stay out of the chat: what a tool returns is cleaned
 * before the model reads it. Wherever a `confidentialItems` key turns up in a
 * result, its items are replaced by how many were withheld. This is the same
 * guard Power BD uses; Grant Management's own models carry no such key yet,
 * but a vault read or another package's record never slips through either.
 *
 * A call's fit score leaves the server for no one (ADR 0017): it only orders
 * suggestions and would read as a chance of winning. So every `score` key,
 * and anything else named like a chance, is dropped wherever it turns up: a
 * call's `fits`, a SET_FIT operation's input, a history row's details.
 *
 * A filtered read returns the filter's match without the key around it, so a
 * filter on a record must start at one named field other than those items
 * (`$.global.facts…`). Anything that could reach them, a wildcard, a descent
 * or a quoted name with escapes, is refused before the model sees it. A
 * filter that names a score, or reaches into a fit, is refused the same way.
 */

/** What stands where confidential items were withheld. */
export const WITHHELD_NOTE =
  "Confidential items stay out of the chat. People read them on the record in Grant Management.";

const FILTER_REFUSED =
  "Refused: this filter could reach a record's confidential items, which stay out of the chat. Start the filter at one named field, such as $.global.facts, or read the record without a filter.";

const SCORE_REFUSED =
  "Refused: a call's fit score stays out of the chat. Read the call's fits whole, or without a filter: each fit says whether the call fits and why.";

/** Keys whose value would read as a chance of winning. */
const CHANCE_KEY = /^(score|fitScore|chance|probability|likelihood|odds)$/i;

/** A filter that names a chance, or picks more out of a fit than one whole fit. */
function filterMayReachScore(filter: unknown): boolean {
  if (typeof filter !== "string" || filter.trim() === "") return false;
  const text = filter.trim();
  if (/score|chance|probab|likel|odds|\\/i.test(text)) return true;
  const start = FIELD_START.exec(text);
  if (!start || (start[2] || start[4]) !== "fits") return false;
  return !/^(\[\s*(\d+|\*)\s*\])?$/.test(text.slice(start[0].length));
}

/** `$.global.<field>` or `$['global']['<field>']`, and the field's name. */
const FIELD_START =
  /^\$(?:\.(?:global|local)|\[\s*(['"])(?:global|local)\1\s*\])(?:\.([A-Za-z_$][\w$-]*)|\[\s*(['"])([A-Za-z_$][\w$-]*)\3\s*\])(?=$|[.[])/;

/** What stands in for confidential items in a tool result. */
export interface Withheld {
  withheld: number | null;
  note: string;
}

/** A tool's result, MCP envelope or plain value, with confidential items withheld. */
export function redactToolResult(
  args: Record<string, unknown>,
  raw: unknown,
): unknown {
  if (!isEnvelope(raw)) return withhold(raw);
  if (
    filterMayReachConfidential(args.filter) &&
    readsGrantRecord(raw.structuredContent)
  ) {
    return {
      isError: true,
      content: [{ type: "text", text: `Error: ${FILTER_REFUSED}` }],
    };
  }
  if (filterMayReachScore(args.filter)) {
    return {
      isError: true,
      content: [{ type: "text", text: `Error: ${SCORE_REFUSED}` }],
    };
  }
  return {
    ...raw,
    ...(raw.structuredContent !== undefined
      ? { structuredContent: withhold(raw.structuredContent) }
      : {}),
    content: raw.content.map((part) =>
      isTextPart(part) ? { ...part, text: withholdInText(part.text) } : part,
    ),
  };
}

/** Whether a read's filter could select a record's confidential items. */
function filterMayReachConfidential(filter: unknown): boolean {
  if (typeof filter !== "string" || filter.trim() === "") return false;
  const start = FIELD_START.exec(filter.trim());
  if (!start) return true;
  // The field is the dotted name or the quoted one; the other group is unmatched.
  return (start[2] || start[4]) === "confidentialItems";
}

/** Whether a result is a read of a Grant Management record: a document view of a grant-management type. */
function readsGrantRecord(result: unknown): boolean {
  return (
    isObject(result) &&
    Object.values(result).some(
      (view) =>
        isObject(view) &&
        typeof view.documentType === "string" &&
        view.documentType.startsWith("grant-management/"),
    )
  );
}

interface Envelope {
  content: unknown[];
  structuredContent?: unknown;
  isError?: boolean;
}

function isEnvelope(value: unknown): value is Envelope {
  return isObject(value) && Array.isArray(value.content);
}

function isTextPart(part: unknown): part is { type: "text"; text: string } {
  return (
    isObject(part) && part.type === "text" && typeof part.text === "string"
  );
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** JSON text is cleaned like the value it holds; prose is left as it is. */
function withholdInText(text: string): string {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed !== null && typeof parsed === "object"
      ? JSON.stringify(withhold(parsed))
      : text;
  } catch {
    return text;
  }
}

function withhold(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withhold);
  if (!isObject(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !CHANCE_KEY.test(key))
      .map(([key, child]) =>
        key === "confidentialItems"
          ? [key, withheld(child)]
          : [key, withhold(child)],
      ),
  );
}

function withheld(items: unknown): unknown {
  if (Array.isArray(items) && items.length === 0) return items;
  const note: Withheld = { withheld: countOf(items), note: WITHHELD_NOTE };
  return note;
}

/** How many items there were: a list's length, or the `count` a summary gives. */
function countOf(items: unknown): number | null {
  if (Array.isArray(items)) return items.length;
  return isObject(items) && typeof items.count === "number"
    ? items.count
    : null;
}
