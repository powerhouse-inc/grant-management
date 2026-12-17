/**
 * What the index keeps of a call: the fields a list shows, its deadlines,
 * and the conditions code can decide. The fit score is left out on purpose,
 * so no list can show it.
 */
import { deadline } from "../rules/deadline.js";
import type { RuleCondition } from "../rules/types.js";

export type IndexCutOff = {
  id: string;
  at: string;
  timeKnown: boolean;
  timeZone: string;
};

export type IndexCallState = {
  externalId?: string | null;
  sourceId?: string | null;
  title?: string | null;
  funder?: string | null;
  programme?: string | null;
  url?: string | null;
  summary?: string | null;
  status: string;
  rolling: boolean;
  amountMin?: number | null;
  amountMax?: number | null;
  currency?: string | null;
  fundingRate?: number | null;
  aiRule?: { rule: string } | null;
  dates: {
    id: string;
    kind: string;
    at: string;
    timeKnown: boolean;
    timeZone: string;
    gone: boolean;
  }[];
  conditions: (RuleCondition & { text?: string })[];
  reading: string;
  version: number;
};

export type CallRow = {
  externalId: string | null;
  sourceId: string | null;
  title: string | null;
  funder: string | null;
  programme: string | null;
  url: string | null;
  summary: string | null;
  status: string;
  rolling: boolean;
  amountMin: number | null;
  amountMax: number | null;
  currency: string | null;
  fundingRate: number | null;
  aiRule: string;
  reading: string;
  version: number;
  cutOffs: IndexCutOff[];
  /** Only the conditions that can rule a call out: those with a test or a group. */
  conditions: RuleCondition[];
};

export function callRow(state: IndexCallState): CallRow {
  return {
    externalId: state.externalId ?? null,
    sourceId: state.sourceId ?? null,
    title: state.title ?? null,
    funder: state.funder ?? null,
    programme: state.programme ?? null,
    url: state.url ?? null,
    summary: state.summary ?? null,
    status: state.status,
    rolling: state.rolling,
    amountMin: state.amountMin ?? null,
    amountMax: state.amountMax ?? null,
    currency: state.currency ?? null,
    fundingRate: state.fundingRate ?? null,
    aiRule: state.aiRule?.rule ?? "NOT_STATED",
    reading: state.reading,
    version: state.version,
    cutOffs: state.dates
      .filter((date) => date.kind === "CUT_OFF" && !date.gone)
      .map((date) => ({
        id: date.id,
        at: date.at,
        timeKnown: date.timeKnown,
        timeZone: date.timeZone,
      }))
      .sort((a, b) => a.at.localeCompare(b.at)),
    conditions: state.conditions
      .filter(
        (condition) =>
          !condition.gone && (condition.test != null || condition.group),
      )
      .map((condition) => ({
        id: condition.id,
        number: condition.number,
        appliesTo: condition.appliesTo,
        group: condition.group ?? null,
        gone: false,
        test: condition.test ?? null,
      })),
  };
}

/** The groups a call belongs to. Calls in one group exclude each other. */
export function groupsOf(conditions: RuleCondition[]): string[] {
  return [
    ...new Set(
      conditions.flatMap((condition) =>
        !condition.gone && condition.group ? [condition.group] : [],
      ),
    ),
  ];
}

export type PickedCutOff = {
  cutOff: IndexCutOff;
  daysLeft: number;
  passed: boolean;
};

/**
 * The deadline a list shows: the next one that hasn't passed, or the last
 * one when all have. Null when the call gives none.
 */
export function pickCutOff(
  cutOffs: IndexCutOff[],
  context: { now: string; ourZone?: string },
): PickedCutOff | null {
  let last: PickedCutOff | null = null;
  for (const cutOff of cutOffs) {
    const due = deadline(cutOff, context);
    /* v8 ignore next -- a cut-off always has a date */
    if (due.kind !== "DATED") continue;
    const picked = { cutOff, daysLeft: due.daysLeft, passed: due.passed };
    if (!due.passed) return picked;
    last = picked;
  }
  return last;
}
