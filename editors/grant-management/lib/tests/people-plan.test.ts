import { describe, expect, it } from "vitest";
import {
  allowedPeople,
  nextMonthStart,
  peopleAfter,
  planPeopleChange,
  spendingState,
} from "../settings.js";
import type { ApplicationPeople, SettingsPerson } from "../settings.js";

const ADA = "0x1111111111111111111111111111111111111111";
const BEN = "0x2222222222222222222222222222222222222222";
const CLEO = "0x3333333333333333333333333333333333333333";

const ada: SettingsPerson = {
  id: "p-ada",
  name: "Ada Example",
  address: ADA,
  email: "ada@company.example",
  mayDecide: true,
};
const ben: SettingsPerson = {
  id: "p-ben",
  name: "Ben Example",
  address: BEN,
  mayDecide: true,
};
const cleo: SettingsPerson = {
  id: "p-cleo",
  name: "Cleo Example",
  address: CLEO,
  mayDecide: false,
};
const dan: SettingsPerson = {
  id: "p-dan",
  name: "Dan Example",
  address: null,
  email: "dan@company.example",
  mayDecide: false,
};

const people = [ada, ben, cleo, dan];
const current = allowedPeople(people);

function application(
  id: string,
  list: ApplicationPeople["people"],
): ApplicationPeople {
  return { id, name: `Application ${id}`, people: list };
}

describe("the people an application copies", () => {
  it("keeps only people with an address, once per address", () => {
    expect(allowedPeople(people)).toEqual([
      { address: ADA, name: "Ada Example", mayDecide: true },
      { address: BEN, name: "Ben Example", mayDecide: true },
      { address: CLEO, name: "Cleo Example", mayDecide: false },
    ]);
    expect(
      allowedPeople([ada, { ...ben, id: "twin", address: ADA.toUpperCase() }]),
    ).toHaveLength(1);
  });

  it("works out the list after a change", () => {
    expect(peopleAfter(people, { kind: "REMOVE", personId: "p-ben" })).toEqual([
      ada,
      cleo,
      dan,
    ]);
    const renamed = { ...cleo, name: "Cleo Sample" };
    expect(peopleAfter(people, { kind: "SAVE", person: renamed })[2]).toEqual(
      renamed,
    );
    const eve = { id: "p-eve", name: "Eve Example", mayDecide: false };
    expect(peopleAfter(people, { kind: "SAVE", person: eve })).toHaveLength(5);
  });
});

describe("planning a change to the people list", () => {
  const applications = [
    application("open", current),
    application("closed", current),
    // No call yet, so no list: it copies the settings when its call is set.
    application("new", []),
  ];

  it("sends the applications first when a person is removed", () => {
    const plan = planPeopleChange(
      people,
      { kind: "REMOVE", personId: "p-ben" },
      applications,
    );
    expect(plan.takesAway).toBe(true);
    expect(plan.nobodyMayDecide).toBe(false);
    expect(plan.allowed.map((person) => person.address)).toEqual([ADA, CLEO]);
    // Closed applications too, and never one without a list.
    expect(plan.applications.map((each) => each.id)).toEqual([
      "open",
      "closed",
    ]);
  });

  it("sends the applications first when a person loses the right to decide", () => {
    const plan = planPeopleChange(
      people,
      { kind: "SAVE", person: { ...ben, mayDecide: false } },
      applications,
    );
    expect(plan.takesAway).toBe(true);
    expect(plan.allowed[1]).toEqual({
      address: BEN,
      name: "Ben Example",
      mayDecide: false,
    });
    expect(plan.applications).toHaveLength(2);
  });

  it("treats a changed or emptied address as the old address losing its rights", () => {
    const moved = planPeopleChange(
      people,
      {
        kind: "SAVE",
        person: {
          ...cleo,
          address: "0x4444444444444444444444444444444444444444",
        },
      },
      applications,
    );
    expect(moved.takesAway).toBe(true);
    const emptied = planPeopleChange(
      people,
      { kind: "SAVE", person: { ...cleo, address: null } },
      applications,
    );
    expect(emptied.takesAway).toBe(true);
    expect(emptied.allowed).toHaveLength(2);
  });

  it("changes the settings first when rights are only added", () => {
    const added = planPeopleChange(
      people,
      {
        kind: "SAVE",
        person: {
          id: "p-eve",
          name: "Eve Example",
          address: "0x5555555555555555555555555555555555555555",
          mayDecide: false,
        },
      },
      applications,
    );
    expect(added.takesAway).toBe(false);
    expect(added.allowed).toHaveLength(4);
    expect(added.applications).toHaveLength(2);

    const promoted = planPeopleChange(
      people,
      { kind: "SAVE", person: { ...cleo, mayDecide: true } },
      applications,
    );
    expect(promoted.takesAway).toBe(false);
  });

  it("sends nothing to applications for a change their list doesn't show", () => {
    // Dan has no address, so no application lists him.
    const removed = planPeopleChange(
      people,
      { kind: "REMOVE", personId: "p-dan" },
      applications,
    );
    expect(removed.takesAway).toBe(false);
    expect(removed.applications).toEqual([]);
    // An email is not part of an application's list either.
    const email = planPeopleChange(
      people,
      { kind: "SAVE", person: { ...ada, email: "new@company.example" } },
      applications,
    );
    expect(email.applications).toEqual([]);
  });

  it("sends a new name, which every application shows", () => {
    const plan = planPeopleChange(
      people,
      { kind: "SAVE", person: { ...cleo, name: "Cleo Sample" } },
      applications,
    );
    expect(plan.takesAway).toBe(false);
    expect(plan.applications).toHaveLength(2);
  });

  it("brings an application with an old list up to date on any change", () => {
    const stale = [application("stale", [current[0]])];
    const plan = planPeopleChange(
      people,
      { kind: "SAVE", person: { ...ada, email: "new@company.example" } },
      stale,
    );
    expect(plan.applications).toEqual([
      { id: "stale", name: "Application stale" },
    ]);
  });

  it("compares addresses without minding their case", () => {
    const upper = current.map((person) => ({
      ...person,
      address: person.address.toUpperCase().replace("0X", "0x"),
    }));
    const plan = planPeopleChange(
      people,
      { kind: "REMOVE", personId: "p-dan" },
      [application("same", upper)],
    );
    expect(plan.applications).toEqual([]);
  });

  it("sends nothing when the change would leave nobody who may decide", () => {
    const plan = planPeopleChange(
      [ada, cleo],
      { kind: "REMOVE", personId: "p-ada" },
      [application("open", allowedPeople([ada, cleo]))],
    );
    expect(plan.nobodyMayDecide).toBe(true);
    expect(plan.applications).toEqual([]);
  });
});

describe("AI spending", () => {
  const spending = [
    { month: "2026-11", eur: 100 },
    { month: "2026-12", eur: 37.5 },
  ];

  it("says what is spent and what is left this month", () => {
    expect(spendingState(spending, 100, "2026-12")).toEqual({
      spent: 37.5,
      limit: 100,
      left: 62.5,
      reached: false,
    });
    expect(spendingState(spending, 100, "2027-01")).toMatchObject({
      spent: 0,
      left: 100,
      reached: false,
    });
  });

  it("is reached at the limit, not only above it", () => {
    expect(spendingState(spending, 100, "2026-11").reached).toBe(true);
    expect(spendingState(spending, 37.5, "2026-12")).toMatchObject({
      left: 0,
      reached: true,
    });
    expect(spendingState(spending, 20, "2026-12").left).toBe(0);
    // A limit of zero stops AI at once.
    expect(spendingState([], 0, "2026-12").reached).toBe(true);
  });

  it("names the day spending starts again", () => {
    expect(nextMonthStart("2026-11")).toBe("2026-12-01");
    expect(nextMonthStart("2026-12")).toBe("2027-01-01");
    expect(nextMonthStart("December")).toBe("");
  });
});
