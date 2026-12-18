/**
 * Pure rules and helpers for the Settings screen.
 */
import { z } from "zod";
import { strings } from "../ui/strings.js";
import { fill } from "./call/text.js";
import { formatDay } from "./dates.js";

export type SettingsPerson = {
  id: string;
  name: string;
  address?: string | null;
  email?: string | null;
  mayDecide: boolean;
};

export type MonthSpendingEntry = {
  month: string;
  eur: number;
};

const ETH_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
// The model's EmailAddress scalar checks with zod's email, so this does too.
const EMAIL = z.email();

/** True when `value` is a valid 40-hex-character Ethereum address with `0x` prefix. */
export function isValidEthereumAddress(value: string): boolean {
  return ETH_ADDRESS.test(value.trim());
}

/** True when the Grant Settings model takes `value` as an email address. */
export function isValidEmail(value: string): boolean {
  return EMAIL.safeParse(value.trim()).success;
}

/** True when at least one person may decide and has an address. */
export function hasDeciderWithAddress(
  people: readonly SettingsPerson[],
): boolean {
  return people.some(
    (person) => person.mayDecide && Boolean(person.address?.trim()),
  );
}

/** True when removing `personId` still leaves at least one decider with an address. */
export function canRemovePerson(
  people: readonly SettingsPerson[],
  personId: string,
): boolean {
  return hasDeciderWithAddress(people.filter((p) => p.id !== personId));
}

/** True when saving `next` (adding or updating) still leaves at least one decider with an address. */
export function canSavePerson(
  people: readonly SettingsPerson[],
  next: SettingsPerson,
): boolean {
  const others = people.filter((p) => p.id !== next.id);
  return hasDeciderWithAddress([...others, next]);
}

/** Total spending in euros for one `YYYY-MM` month. */
export function monthSpendingEur(
  spending: readonly MonthSpendingEntry[],
  month: string,
): number {
  const match = spending.find((entry) => entry.month === month);
  return match ? match.eur : 0;
}

/**
 * The listed person or decider whose address is the Switchboard's own, when
 * one matches without case. Null when no address is known or none matches.
 */
export function switchboardPerson(
  switchboardAddress: string | null | undefined,
  people: readonly SettingsPerson[],
): SettingsPerson | null {
  const wanted = switchboardAddress?.trim().toLowerCase();
  if (!wanted) return null;
  return (
    people.find((person) => person.address?.trim().toLowerCase() === wanted) ??
    null
  );
}

/** Looks up a listed person's name by Ethereum address (case-insensitive). */
export function personNameByAddress(
  people: readonly SettingsPerson[],
  address: string | null | undefined,
): string | undefined {
  if (!address) return undefined;
  const target = address.toLowerCase();
  return people.find((p) => p.address?.toLowerCase() === target)?.name;
}

/** Shortens a long Ethereum address for compact display. */
export function shortAddress(address: string): string {
  const trimmed = address.trim();
  if (trimmed.length <= 12) return trimmed;
  return `${trimmed.slice(0, 6)}…${trimmed.slice(-4)}`;
}

/** Formats an address as the matching person's name, falling back to a short address. */
export function displayActor(
  people: readonly SettingsPerson[],
  address: string | null | undefined,
): string {
  if (!address) return "";
  return personNameByAddress(people, address) ?? shortAddress(address);
}

/** A person as an application lists them: always with an address. */
export type AllowedPerson = {
  address: string;
  name: string;
  mayDecide: boolean;
};

/** What the plan needs to know of one application in the drive. */
export type ApplicationPeople = {
  id: string;
  name: string;
  people: readonly AllowedPerson[];
};

export type PeopleChange =
  | { kind: "SAVE"; person: SettingsPerson }
  | { kind: "REMOVE"; personId: string };

export type PeoplePlan = {
  /** The settings list once the change is made. */
  next: SettingsPerson[];
  /** The list every application gets: the people who have an address. */
  allowed: AllowedPerson[];
  /**
   * True when someone leaves the list or loses the right to decide. Then the
   * applications are changed first, so no application is left listing someone
   * the settings no longer do.
   */
  takesAway: boolean;
  /** The applications whose list differs from `allowed`. */
  applications: { id: string; name: string }[];
  /** True when the change would leave nobody who may decide. Nothing is sent then. */
  nobodyMayDecide: boolean;
};

const sameAddress = (a: string, b: string) =>
  a.toLowerCase() === b.toLowerCase();

/** The people an application copies: those with an address, once per address. */
export function allowedPeople(
  people: readonly SettingsPerson[],
): AllowedPerson[] {
  const allowed: AllowedPerson[] = [];
  for (const person of people) {
    const address = person.address?.trim();
    if (!address) continue;
    if (allowed.some((each) => sameAddress(each.address, address))) continue;
    allowed.push({ address, name: person.name, mayDecide: person.mayDecide });
  }
  return allowed;
}

/** The settings list after adding, changing or removing one person. */
export function peopleAfter(
  people: readonly SettingsPerson[],
  change: PeopleChange,
): SettingsPerson[] {
  if (change.kind === "REMOVE") {
    return people.filter((person) => person.id !== change.personId);
  }
  const index = people.findIndex((person) => person.id === change.person.id);
  if (index === -1) return [...people, change.person];
  return people.map((person, at) => (at === index ? change.person : person));
}

function sameList(
  a: readonly AllowedPerson[],
  b: readonly AllowedPerson[],
): boolean {
  if (a.length !== b.length) return false;
  return a.every((person) =>
    b.some(
      (other) =>
        sameAddress(other.address, person.address) &&
        other.name === person.name &&
        other.mayDecide === person.mayDecide,
    ),
  );
}

/**
 * What to send, and in which order, when the people list changes. Every
 * application keeps its own copy of the list, closed ones too, and its
 * reducers check signatures against that copy.
 *
 * An application that has no call yet has no list: it copies the settings
 * when its call is set, so it is left alone here.
 */
export function planPeopleChange(
  people: readonly SettingsPerson[],
  change: PeopleChange,
  applications: readonly ApplicationPeople[],
): PeoplePlan {
  const next = peopleAfter(people, change);
  const before = allowedPeople(people);
  const allowed = allowedPeople(next);
  const takesAway = before.some((person) => {
    const still = allowed.find((each) =>
      sameAddress(each.address, person.address),
    );
    return still === undefined || (person.mayDecide && !still.mayDecide);
  });
  const nobodyMayDecide = !hasDeciderWithAddress(next);
  return {
    next,
    allowed,
    takesAway,
    nobodyMayDecide,
    applications: nobodyMayDecide
      ? []
      : applications
          .filter(
            (application) =>
              application.people.length > 0 &&
              !sameList(application.people, allowed),
          )
          .map(({ id, name }) => ({ id, name })),
  };
}

export type SpendingState = {
  spent: number;
  limit: number;
  /** What is left before AI stops. Never below zero. */
  left: number;
  reached: boolean;
};

/** This month's AI spending against the limit. AI stops once the limit is reached. */
export function spendingState(
  spending: readonly MonthSpendingEntry[],
  monthlyLimitEur: number,
  month: string,
): SpendingState {
  const spent = monthSpendingEur(spending, month);
  return {
    spent,
    limit: monthlyLimitEur,
    left: Math.max(0, monthlyLimitEur - spent),
    reached: spent >= monthlyLimitEur,
  };
}

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** The first day of the month after `month` (`YYYY-MM`), when spending starts again. */
export function nextMonthStart(month: string): string {
  const match = MONTH_PATTERN.exec(month);
  if (!match) return "";
  const first = new Date(Date.UTC(Number(match[1]), Number(match[2]), 1));
  return first.toISOString().slice(0, 10);
}

/** What a Settings change needs of whoever makes it, as the Grant Settings reducers check. */
export type SettingsNeeds = "PERSON" | "DECIDER";

/** Why a change can't be made by the person signed in now. */
export type SettingsWhyNot = "SIGN_IN" | "NOT_LISTED" | "DECIDER";

export type SettingsRight =
  { ok: true } | { ok: false; why: SettingsWhyNot; deciders: string[] };

/** The names of the people who may decide and can sign, with an address. */
export function deciderNames(people: readonly SettingsPerson[]): string[] {
  return people
    .filter((person) => person.mayDecide && Boolean(person.address?.trim()))
    .map((person) => person.name);
}

/**
 * Whether the person signed in as `address` may make a Settings change that
 * needs `needs`. A change is always signed, so signing out refuses it. The
 * people list's own changes need a decider, except while nobody may decide:
 * then anyone signed in adds the first decider (`peopleChange`).
 */
export function settingsRight(
  people: readonly SettingsPerson[],
  address: string | null | undefined,
  needs: SettingsNeeds,
  { peopleChange = false }: { peopleChange?: boolean } = {},
): SettingsRight {
  const deciders = deciderNames(people);
  if (!address) return { ok: false, why: "SIGN_IN", deciders };
  if (peopleChange && !hasDeciderWithAddress(people)) return { ok: true };
  const wanted = address.toLowerCase();
  const person = people.find(
    (each) => each.address?.trim().toLowerCase() === wanted,
  );
  if (person === undefined) {
    return {
      ok: false,
      why: needs === "PERSON" ? "NOT_LISTED" : "DECIDER",
      deciders,
    };
  }
  if (needs === "DECIDER" && !person.mayDecide) {
    return { ok: false, why: "DECIDER", deciders };
  }
  return { ok: true };
}

/** True when another person already has this address. Addresses compare without case. */
export function addressTaken(
  people: readonly SettingsPerson[],
  address: string | null | undefined,
  exceptId?: string,
): boolean {
  const wanted = address?.trim().toLowerCase();
  if (!wanted) return false;
  return people.some(
    (person) =>
      person.id !== exceptId && person.address?.trim().toLowerCase() === wanted,
  );
}

/**
 * Takes a right away from someone who has it now: removing them, or no longer
 * letting them decide. Such a change is confirmed first.
 */
export function takesRightsAway(
  people: readonly SettingsPerson[],
  change: PeopleChange,
): boolean {
  if (change.kind === "REMOVE") return true;
  const before = people.find((person) => person.id === change.person.id);
  return before !== undefined && before.mayDecide && !change.person.mayDecide;
}

/** The sentence that says why a Settings change is closed, or undefined when it is open. */
export function rightSentence(right: SettingsRight): string | undefined {
  if (right.ok) return undefined;
  const text = strings.settings;
  if (right.why === "SIGN_IN") return text.rightSignIn;
  if (right.why === "NOT_LISTED") return text.rightNotListed;
  return right.deciders.length > 0
    ? fill(text.rightDecider, { names: right.deciders.join(", ") })
    : text.rightDeciderNobody;
}

/** A `YYYY-MM` month as people read it, e.g. `Dec 2026`. */
export function monthLabel(month: string): string {
  if (!MONTH_PATTERN.test(month)) return month;
  return formatDay(`${month}-01`).replace(/^1 /, "");
}

/** The months before `month` that have spending, the latest first. */
export function earlierSpending(
  spending: readonly MonthSpendingEntry[],
  month: string,
): MonthSpendingEntry[] {
  return spending
    .filter((entry) => entry.month < month)
    .toSorted((a, b) => b.month.localeCompare(a.month));
}

/**
 * Why an erasure is still waiting, in the app's words. The clean-up job
 * records one of two English reasons and the model keeps no code for them,
 * so those two are recognised; any other is shown as the job wrote it.
 */
export function erasureReason(why: string): string {
  const text = strings.settings;
  if (why.startsWith("No erasure connection"))
    return text.erasureWhyNoConnection;
  if (why.startsWith("The server did not confirm the erasure"))
    return text.erasureWhyNotConfirmed;
  return why;
}
