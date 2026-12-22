/**
 * How the Company screen arranges what it shows: facts waiting for a person
 * first, the rest grouped the way a register extract reads, files that need a
 * look first, and the counts at the top of the screen. Pure display helpers:
 * nothing here changes what is saved.
 */
import type { CompanyFact } from "./companies.js";
import { missingFactKeys } from "./companies.js";
import { classifyEvidenceExpiry, proposedDetails } from "./evidence.js";
import type { DetailField } from "./evidence.js";

export const FACT_GROUPS = [
  "IDENTITY",
  "PLACE",
  "SIZE",
  "MONEY",
  "OTHER",
] as const;
export type FactGroup = (typeof FACT_GROUPS)[number];

/** Which group a fact key sits in, in the order the keys read within it. */
const GROUP_KEYS: Record<FactGroup, readonly CompanyFact["key"][]> = {
  IDENTITY: [
    "NAME",
    "LEGAL_FORM",
    "TAX_NUMBER",
    "REGISTRATION_NUMBER",
    "PARTICIPANT_CODE",
    "REGISTERED_ON",
  ],
  PLACE: ["COUNTRY", "REGION", "ADDRESS"],
  SIZE: ["MAIN_ACTIVITY", "SIZE", "EMPLOYEES", "RESEARCH_STAFF"],
  MONEY: ["TURNOVER", "BALANCE_SHEET_TOTAL", "SHARE_CAPITAL"],
  OTHER: ["CODE_PAGE", "OTHER"],
};

const KEY_PLACE = new Map<CompanyFact["key"], { group: FactGroup; at: number }>(
  FACT_GROUPS.flatMap((group) =>
    GROUP_KEYS[group].map((key, at) => [key, { group, at }] as const),
  ),
);

type ArrangedFact = Pick<CompanyFact, "key" | "year" | "confirmedBy">;

/** Key order within its group, then the latest year first; the saved order otherwise. */
function byPlace<T extends ArrangedFact>(a: T, b: T): number {
  const at =
    (KEY_PLACE.get(a.key)?.at ?? 99) - (KEY_PLACE.get(b.key)?.at ?? 99);
  if (at !== 0) return at;
  return (b.year ?? 0) - (a.year ?? 0);
}

export type ArrangedFacts<T> = {
  /** Facts no person has confirmed yet, in register order. */
  toConfirm: T[];
  /** Confirmed facts by group, only the groups that hold any. */
  groups: { group: FactGroup; facts: T[] }[];
};

/** Splits the facts into the ones waiting for a person and the confirmed register. */
export function arrangeFacts<T extends ArrangedFact>(
  facts: readonly T[],
): ArrangedFacts<T> {
  const toConfirm: T[] = [];
  const byGroup = new Map<FactGroup, T[]>();
  for (const fact of facts) {
    if (fact.confirmedBy == null) {
      toConfirm.push(fact);
      continue;
    }
    const group = KEY_PLACE.get(fact.key)?.group ?? "OTHER";
    const list = byGroup.get(group);
    if (list) list.push(fact);
    else byGroup.set(group, [fact]);
  }
  const groupOrder = (fact: T) =>
    FACT_GROUPS.indexOf(KEY_PLACE.get(fact.key)?.group ?? "OTHER");
  return {
    toConfirm: toConfirm.toSorted(
      (a, b) => groupOrder(a) - groupOrder(b) || byPlace(a, b),
    ),
    groups: FACT_GROUPS.flatMap((group) => {
      const list = byGroup.get(group);
      return list ? [{ group, facts: list.toSorted(byPlace) }] : [];
    }),
  };
}

type LookedAtFile = Partial<Record<DetailField, string | null>> & {
  validUntil?: string | null;
  setByPerson?: readonly string[] | null;
};

/** True when a file has expired, expires soon, or holds details AI proposed that no person confirmed. */
export function fileNeedsLook(state: LookedAtFile, today: string): boolean {
  const expiry = classifyEvidenceExpiry(state.validUntil, today);
  return (
    expiry === "expired" ||
    expiry === "expiring_soon" ||
    proposedDetails(state).length > 0
  );
}

/** Files that need a look first, each half in the order it came. */
export function filesNeedingLookFirst<T>(
  files: readonly T[],
  stateOf: (file: T) => LookedAtFile,
  today: string,
): T[] {
  const first: T[] = [];
  const rest: T[] = [];
  for (const file of files) {
    (fileNeedsLook(stateOf(file), today) ? first : rest).push(file);
  }
  return [...first, ...rest];
}

export type CompanyCounts = {
  facts: number;
  confirmed: number;
  toConfirm: number;
  missing: number;
  filesToCheck: number;
};

/** The counts at the top of the Company screen. */
export function companyCounts(
  facts: readonly Pick<CompanyFact, "key" | "confirmedBy">[],
  files: readonly LookedAtFile[],
  today: string,
): CompanyCounts {
  const confirmed = facts.filter((fact) => fact.confirmedBy != null).length;
  return {
    facts: facts.length,
    confirmed,
    toConfirm: facts.length - confirmed,
    missing: missingFactKeys(facts).length,
    filesToCheck: files.filter((file) => fileNeedsLook(file, today)).length,
  };
}
