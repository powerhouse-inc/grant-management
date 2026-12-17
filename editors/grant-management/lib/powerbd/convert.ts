/**
 * Turning a Power BD funding opportunity into a Grant Call, and the actions
 * that write it. The lead's title, funder, programme, amounts, status and
 * dates are mapped, with the fields and dates marked as set by a person so
 * later jobs leave them alone.
 *
 * The Power BD record is never changed. Each imported call keeps a link to
 * it, stored as a relationship by the caller.
 */
import type { Action } from "document-model";
import { GrantCall } from "document-models/grant-call";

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
  title: string;
  funder?: string;
  programme?: string;
  url?: string;
  status: CallStatus;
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
  title: string;
  powerBdUrl: string;
  /** The call file that links back to the Power BD record, when conditions cite it. */
  recordFile: { id: string; name: string; url: string } | null;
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
  const programmeText =
    [programmeTitle, roundLabel].filter(Boolean).join(" · ") || null;
  const title =
    textOrNull(s.name) ?? programmeText ?? "Untitled funding opportunity";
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
    title,
    status,
    rolling: s.rolling === true,
  };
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
  if (programmeText !== null) details.programme = programmeText;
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

  const roundOpenedAt = isoOf(s.roundOpenedAt);
  const expectedOpening = dayIsoOf(s.expectedOpening);
  if (roundOpenedAt !== null) {
    dates.push({
      id: uniqueId(`powerbd-opens-${document.id}`),
      kind: "OPENS",
      at: roundOpenedAt,
      timeKnown: true,
      timeZone: "UTC",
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
    const at = isoOf(step.at);
    if (at === null) continue;
    const stepId = textOrNull(step.id) ?? `powerbd-step-${dates.length + 1}`;
    dates.push({
      id: uniqueId(stepId),
      kind,
      at,
      timeKnown: true,
      timeZone: textOrNull(step.timeZone) ?? "UTC",
    });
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
    powerBdUrl,
    recordFile:
      conditions.length > 0
        ? {
            id: `powerbd-record-${document.id}`,
            name: "Power BD record",
            url: powerBdUrl,
          }
        : null,
    details,
    dates,
    conditions,
  };
}

/** The call actions that write a migrated lead: details, dates and conditions. */
export function powerBdLeadActions(lead: ConvertedPowerBdLead): Action[] {
  const actions: Action[] = [];
  if (lead.recordFile !== null) {
    actions.push(
      GrantCall.actions.addCallFile({
        id: lead.recordFile.id,
        name: lead.recordFile.name,
        url: lead.recordFile.url,
      }),
    );
  }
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
          source: {
            fileId: lead.recordFile?.id ?? "",
            words: condition.text,
          },
        },
      }),
    );
  }
  return actions;
}
