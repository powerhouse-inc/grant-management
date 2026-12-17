/**
 * Pure rules and helpers for the Settings screen.
 */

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
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** True when `value` is a valid 40-hex-character Ethereum address with `0x` prefix. */
export function isValidEthereumAddress(value: string): boolean {
  return ETH_ADDRESS.test(value.trim());
}

/** True when `value` looks like an email address. */
export function isValidEmail(value: string): boolean {
  return EMAIL.test(value.trim());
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
