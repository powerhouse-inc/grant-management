import { describe, expect, it } from "vitest";
import {
  canRemovePerson,
  canSavePerson,
  displayActor,
  hasDeciderWithAddress,
  isValidEmail,
  isValidEthereumAddress,
  monthSpendingEur,
  personNameByAddress,
  shortAddress,
} from "../settings.js";

const ALICE = "0x1111111111111111111111111111111111111111";
const BOB = "0x2222222222222222222222222222222222222222";

describe("settings helpers", () => {
  const people = [
    {
      id: "p1",
      name: "Alice",
      address: ALICE,
      email: "alice@example.com",
      mayDecide: true,
    },
    { id: "p2", name: "Bob", address: BOB, email: null, mayDecide: false },
    { id: "p3", name: "Carol", address: null, email: null, mayDecide: true },
  ];

  it("checks whether a decider with an address remains on remove or update", () => {
    expect(hasDeciderWithAddress(people)).toBe(true);
    expect(hasDeciderWithAddress([people[1], people[2]])).toBe(false);

    // Removing the only decider with an address is refused
    expect(canRemovePerson(people, "p1")).toBe(false);
    // Removing a non-decider or a decider without an address is allowed
    expect(canRemovePerson(people, "p2")).toBe(true);
    expect(canRemovePerson(people, "p3")).toBe(true);

    // Demoting or clearing address of the only decider with an address is refused
    expect(canSavePerson(people, { ...people[0], mayDecide: false })).toBe(
      false,
    );
    expect(canSavePerson(people, { ...people[0], address: null })).toBe(false);
    // Promoting Bob allows removing Alice later
    const twoDeciders = [people[0], { ...people[1], mayDecide: true }];
    expect(canRemovePerson(twoDeciders, "p1")).toBe(true);
  });

  it("validates Ethereum addresses and emails", () => {
    expect(isValidEthereumAddress(ALICE)).toBe(true);
    expect(isValidEthereumAddress("0x123")).toBe(false);
    expect(isValidEmail("name@example.org")).toBe(true);
    expect(isValidEmail("not-an-email")).toBe(false);
  });

  it("reads monthly spending and resolves actor names", () => {
    const spending = [
      { month: "2026-11", eur: 42.5 },
      { month: "2026-12", eur: 18 },
    ];
    expect(monthSpendingEur(spending, "2026-12")).toBe(18);
    expect(monthSpendingEur(spending, "2027-01")).toBe(0);

    expect(personNameByAddress(people, ALICE.toUpperCase())).toBe("Alice");
    expect(displayActor(people, ALICE)).toBe("Alice");
    expect(
      displayActor(people, "0xabcdef1234567890abcdef1234567890abcdef12"),
    ).toBe("0xabcd…ef12");
    expect(shortAddress("0x1234")).toBe("0x1234");
  });
});
