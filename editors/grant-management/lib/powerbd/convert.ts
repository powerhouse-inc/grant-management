/**
 * Turning a Power BD funding opportunity into a Grant Call, and the actions
 * that write it. The lead's title, funder, programme, amounts and dates are
 * mapped and marked as set by a person, so later readings leave them alone.
 * A placeholder is never written that way: a lead without a name keeps the
 * call's title empty, and a status Power BD can't vouch for is left to the
 * reading, so a reading can still fill them in.
 *
 * Power BD's conditions are our team's notes, not the funder's words. They
 * become conditions whose source names the Power BD record by a marker id
 * that is no file of the call, so no job fetches the record and no screen
 * shows the note as the funder's quote.
 *
 * The Power BD record is never changed. Each imported call keeps a link to
 * it, stored as a relationship by the caller.
 */
import type { Action } from "document-model";
import { GrantCall } from "document-models/grant-call";
import { strings } from "../../ui/strings.js";

export const POWERBD_OPPORTUNITY_TYPE = "powerbd/opportunity";
export const POWERBD_CONTACT_TYPE = "powerbd/contact";
export const CALL_TYPE = "grant-management/call";

/** The relationship from a migrated call to its Power BD record. */
export const POWERBD_RELATIONSHIP = "powerbd-opportunity";

type Json = Record<string, unknown>;
export type CallStatus = "UPCOMING" | "OPEN" | "CLOSED" | "CANCELLED";
export type DateKind = "OPENS" | "CUT_OFF" | "RESULT";

/** Power BD status to the call's public status. */
const CALL_STATUS: Readonly<Record<string, CallStatus>> = {
  WATCHING: "UPCOMING",
  TO_EVALUATE: "OPEN",
  DECIDING: "OPEN",
  PREPARING: "OPEN",
  SUBMITTED: "OPEN",
  NEXT_STAGE: "OPEN",
  AWARDED: "CLOSED",
  REJECTED: "CLOSED",
  // Withdrawing or saying no-go is our decision about the opportunity, not
  // the funder closing the call. Those stay OPEN so imported leads remain in
  // the Calls list.
  WITHDRAWN: "OPEN",
  NO_GO: "OPEN",
};

/** Power BD step kinds that are dates of the call itself. */
const STEP_DATE_KIND: Readonly<Record<string, DateKind>> = {
  CUT_OFF: "CUT_OFF",
  LETTER_OF_INTENT: "CUT_OFF",
  FULL_PROPOSAL: "CUT_OFF",
  EXPECTED_RESULT: "RESULT",
};

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const asObject = (value: unknown): Json => (isObject(value) ? value : {});

const textOrNull = (value: unknown): string | null =>
  typeof value === "string" && value.trim() !== "" ? value.trim() : null;

const numberOrNull = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

function isoOf(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

function dayIsoOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const day = /^(\d{4}-\d{2}-\d{2})/.exec(value.trim())?.[1];
  if (!day || Number.isNaN(Date.parse(`${day}T00:00:00.000Z`))) return null;
  return `${day}T00:00:00.000Z`;
}

/**
 * A date of the lead as the call stores it. A value without a time of day,
 * or at midnight UTC with no other zone named, is a day: midnight UTC with
 * the time not known.
 */
function momentOf(
  value: unknown,
  timeZone: string | null,
): { at: string; timeKnown: boolean; timeZone: string } | null {
  const at = isoOf(value);
  if (at === null) return null;
  const text = String(value).trim();
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(text);
  const midnightUtc = at.endsWith("T00:00:00.000Z");
  if (dayOnly || (midnightUtc && (timeZone === null || timeZone === "UTC"))) {
    return {
      at: dayIsoOf(text) ?? at,
      timeKnown: false,
      timeZone: timeZone ?? "UTC",
    };
  }
  return { at, timeKnown: true, timeZone: timeZone ?? "UTC" };
}

function webLinkOf(value: unknown): string | null {
  const text = textOrNull(value);
  if (text === null) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text)
    ? text
    : `https://${text}`;
  try {
    const url = new URL(candidate);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    return candidate;
  } catch {
    return null;
  }
}

/** The shared state of a document, whether the state has a global scope or is it. */
export function globalStateOf(document: { state?: unknown }): Json {
  const state = asObject(document.state);
  return isObject(state.global) ? state.global : state;
}

export type PowerBdCallDetails = {
  externalId: string;
  title?: string;
  funder?: string;
  programme?: string;
  url?: string;
  /** Only a status Power BD knows for sure: a round that is over. */
  status?: CallStatus;
  rolling: boolean;
  amountMin?: number;
  amountMax?: number;
  currency?: string;
  fundingRate?: number;
};

export type PowerBdCallDate = {
  id: string;
  kind: DateKind;
  at: string;
  timeKnown: boolean;
  timeZone: string;
};

export type PowerBdCallCondition = {
  id: string;
  number: string;
  text: string;
};

export type ConvertedPowerBdLead = {
  sourceId: string;
  /** The name the lead is listed and the call document created by. */
  title: string;
  /** The status the lead's Power BD stage points to, for the list. */
  status: CallStatus;
  powerBdUrl: string;
  details: PowerBdCallDetails;
  dates: PowerBdCallDate[];
  conditions: PowerBdCallCondition[];
};

export type PowerBdSourceDocument = { id: string; state?: unknown };

/**
 * The call a Power BD opportunity becomes. Missing facts are left out, so
 * the call keeps its own defaults for them.
 */
export function convertPowerBdOpportunity(
  document: PowerBdSourceDocument,
  options: {
    funders?: ReadonlyMap<string, string> | Readonly<Record<string, string>>;
    linkBase: string;
  },
): ConvertedPowerBdLead {
  if (!document.id) throw new Error("A Power BD opportunity has no id.");
  const linkBase = options.linkBase.replace(/\/+$/, "");
  if (linkBase === "") {
    throw new Error("The Power BD link base is empty.");
  }
  const s = globalStateOf(document);
  const programme = asObject(s.programme);
  const programmeTitle = textOrNull(programme.title);
  const roundLabel = textOrNull(s.roundLabel);
  // The programme alone recognises a later round; the round only names the lead.
  const programmeText =
    [programmeTitle, roundLabel].filter(Boolean).join(" · ") || null;
  const name = textOrNull(s.name);
  const title = name ?? programmeText ?? strings.settings.powerBdUntitled;
  const amount = numberOrNull(s.amount);
  const rate = numberOrNull(s.fundingRate);
  const rateOk = rate !== null && rate >= 0 && rate <= 100 ? rate : null;
  const currency = textOrNull(s.currency)?.toUpperCase();
  const currencyOk =
    currency !== undefined && /^[A-Z]{3}$/.test(currency) ? currency : null;
  const status = CALL_STATUS[textOrNull(s.status) ?? ""] ?? "UPCOMING";
  const url = webLinkOf(s.whereToApply);

  const details: PowerBdCallDetails = {
    externalId: document.id,
    rolling: s.rolling === true,
  };
  // A placeholder title is never stored as a person's, so a reading can set it.
  if (name !== null) details.title = name;
  // Power BD's stage is our pipeline, not the funder's word on the call. Only
  // a finished round says the call is over; anything else waits for a reading.
  if (status === "CLOSED") details.status = status;
  const funderId = textOrNull(s.funderId);
  let funder: string | null = null;
  if (funderId !== null && options.funders) {
    let value: unknown = null;
    if (options.funders instanceof Map) {
      value = (options.funders as ReadonlyMap<string, string>).get(funderId);
    } else if (isObject(options.funders)) {
      value = options.funders[funderId];
    }
    funder = textOrNull(value);
  }
  if (funder !== null) details.funder = funder;
  if (programmeTitle !== null) details.programme = programmeTitle;
  if (url !== null) details.url = url;
  if (amount !== null && amount >= 0) {
    details.amountMin = amount;
    details.amountMax = amount;
  }
  if (currencyOk !== null) details.currency = currencyOk;
  if (rateOk !== null) details.fundingRate = rateOk;

  const dates: PowerBdCallDate[] = [];
  const usedIds = new Set<string>();
  const uniqueId = (preferred: string): string => {
    let id = preferred;
    let suffix = 1;
    while (usedIds.has(id)) id = `${preferred}-${suffix++}`;
    usedIds.add(id);
    return id;
  };

  const roundOpenedAt = momentOf(s.roundOpenedAt, null);
  const expectedOpening = dayIsoOf(s.expectedOpening);
  if (roundOpenedAt !== null) {
    dates.push({
      id: uniqueId(`powerbd-opens-${document.id}`),
      kind: "OPENS",
      ...roundOpenedAt,
    });
  } else if (expectedOpening !== null) {
    dates.push({
      id: uniqueId(`powerbd-opens-${document.id}`),
      kind: "OPENS",
      at: expectedOpening,
      timeKnown: false,
      timeZone: "UTC",
    });
  }

  const steps = Array.isArray(s.steps) ? s.steps : [];
  for (const rawStep of steps) {
    const step = asObject(rawStep);
    const rawKind = textOrNull(step.kind);
    if (rawKind === null || !Object.hasOwn(STEP_DATE_KIND, rawKind)) {
      continue;
    }
    const kind = STEP_DATE_KIND[rawKind];
    const moment = momentOf(step.at, textOrNull(step.timeZone));
    if (moment === null) continue;
    const stepId = textOrNull(step.id) ?? `powerbd-step-${dates.length + 1}`;
    dates.push({ id: uniqueId(stepId), kind, ...moment });
  }
  dates.sort((a, b) => a.at.localeCompare(b.at));

  const conditions: PowerBdCallCondition[] = [];
  const rawConditions = Array.isArray(s.conditions) ? s.conditions : [];
  for (const rawCondition of rawConditions) {
    const condition = asObject(rawCondition);
    const text = textOrNull(condition.text);
    if (text === null) continue;
    const index = conditions.length + 1;
    conditions.push({
      id: `powerbd-${document.id}-condition-${index}`,
      number: `BD-${index}`,
      text,
    });
  }

  const powerBdUrl = `${linkBase}/${encodeURIComponent(document.id)}`;
  return {
    sourceId: document.id,
    title,
    status,
    powerBdUrl,
    details,
    dates,
    conditions,
  };
}

/** The marker a Power BD note's source carries instead of a file of the call. */
export const POWERBD_NOTE_FILE = "powerbd-record";

/** True when a quote is a Power BD note, not words from a file of the call. */
export function isPowerBdNote(quote: { fileId: string }): boolean {
  return (
    quote.fileId === POWERBD_NOTE_FILE ||
    quote.fileId.startsWith(`${POWERBD_NOTE_FILE}-`)
  );
}

/** The call actions that write a migrated lead: details, dates and conditions. */
export function powerBdLeadActions(lead: ConvertedPowerBdLead): Action[] {
  const actions: Action[] = [];
  actions.push(GrantCall.actions.correctDetails(lead.details));
  for (const date of lead.dates) {
    actions.push(GrantCall.actions.addDate(date));
  }
  for (const condition of lead.conditions) {
    actions.push(
      GrantCall.actions.addItem({
        condition: {
          id: condition.id,
          number: condition.number,
          text: condition.text,
          appliesTo: "EVERYONE",
          checkedBy: "DOCUMENT",
          // The model asks for words; the marker says whose they are.
          source: { fileId: POWERBD_NOTE_FILE, words: condition.text },
        },
      }),
    );
  }
  return actions;
}
