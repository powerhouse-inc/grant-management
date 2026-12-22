/**
 * What Draft and Review share about an application's rows: what a row was
 * asked for, and which rows can change now.
 */
import type { ApplicationState, CallState } from "./documents.js";

export type Row = ApplicationState["rows"][number];

/** What a row answers: an item of the call, or one the lead or the funder added. */
export type AskedItem = {
  from: "CALL" | "LEAD" | "FUNDER";
  number: string | null;
  text: string;
  kind: "ANSWER" | "DOCUMENT" | "DECLARATION" | "BUDGET";
  limit: number | null;
  limitUnit: string | null;
};

/** The item a row answers, or null when the call no longer lists it. */
export function askedOf(
  application: Pick<ApplicationState, "extraItems">,
  call: Pick<CallState, "requirements">,
  row: Pick<Row, "askedById">,
): AskedItem | null {
  const extra = application.extraItems.find(
    (each) => each.id === row.askedById,
  );
  if (extra !== undefined) {
    return {
      from: extra.from,
      number: null,
      text: extra.text,
      kind: extra.kind,
      limit: extra.limit ?? null,
      limitUnit: extra.limitUnit ?? null,
    };
  }
  const asked = call.requirements.find((each) => each.id === row.askedById);
  if (asked === undefined || asked.gone) return null;
  return {
    from: "CALL",
    number: asked.number,
    text: asked.text,
    kind: asked.kind,
    limit: asked.limit ?? null,
    limitUnit: asked.limitUnit ?? null,
  };
}

/** The rows that can change now: all while preparing, and those of open requests while answering. */
export function changeableRows(
  application: Pick<ApplicationState, "stage" | "rows" | "requests">,
): Row[] {
  if (application.stage === "PREPARING") return application.rows;
  if (application.stage !== "ANSWERING") return [];
  const named = new Set(
    application.requests
      .filter((request) => request.answeredAt == null)
      .flatMap((request) => request.rowIds),
  );
  return application.rows.filter((row) => named.has(row.id));
}

/** The number and unit of an item's limit in words, or null when it has none. */
export const limitWords = (asked: AskedItem): string | null =>
  asked.limit === null || asked.limitUnit === null
    ? null
    : `at most ${asked.limit} ${asked.limitUnit.toLowerCase()}`;

/** One line that says what an item asks for, for a model's data block. */
export function itemLine(asked: AskedItem): string {
  const limit = limitWords(asked);
  return `${asked.number === null ? "" : `[${asked.number}] `}${asked.text}${limit === null ? "" : ` (${limit})`}`;
}
