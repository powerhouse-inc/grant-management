import { describe, expect, it } from "vitest";
import { GrantSettings } from "document-models/grant-settings";
import {
  addressTaken,
  canRemovePerson,
  deciderNames,
  earlierSpending,
  erasureReason,
  monthLabel,
  rightSentence,
  settingsRight,
  takesRightsAway,
  canSavePerson,
  displayActor,
  hasDeciderWithAddress,
  isValidEmail,
  isValidEthereumAddress,
  monthSpendingEur,
  personNameByAddress,
  shortAddress,
  switchboardPerson,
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
    // The model's own check decides: what it refuses, the screen refuses too.
    for (const email of [
      "a@b",
      "a..b@example.org",
      "name@example.org",
      "x@y.co",
    ]) {
      let modelTakes = true;
      try {
        GrantSettings.actions.setPerson({
          id: "p1",
          name: "A",
          email,
          mayDecide: false,
        });
      } catch {
        modelTakes = false;
      }
      expect(isValidEmail(email), email).toBe(modelTakes);
    }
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

  it("says who may change Settings, from the signer's address", () => {
    expect(deciderNames(people)).toEqual(["Alice"]);
    expect(settingsRight(people, undefined, "PERSON")).toEqual({
      ok: false,
      why: "SIGN_IN",
      deciders: ["Alice"],
    });
    expect(
      settingsRight(people, ALICE.toUpperCase().replace("0X", "0x"), "DECIDER"),
    ).toEqual({ ok: true });
    expect(settingsRight(people, BOB, "PERSON")).toEqual({ ok: true });
    expect(settingsRight(people, BOB, "DECIDER")).toMatchObject({
      ok: false,
      why: "DECIDER",
    });
    const stranger = "0x3333333333333333333333333333333333333333";
    expect(settingsRight(people, stranger, "PERSON")).toMatchObject({
      ok: false,
      why: "NOT_LISTED",
    });
    expect(settingsRight(people, stranger, "DECIDER")).toMatchObject({
      why: "DECIDER",
    });
    // While nobody may decide, anyone signed in adds the first decider.
    const nobody = [people[1]];
    expect(
      settingsRight(nobody, stranger, "DECIDER", { peopleChange: true }),
    ).toEqual({ ok: true });
    expect(settingsRight(nobody, stranger, "DECIDER")).toMatchObject({
      ok: false,
    });
    expect(
      settingsRight(nobody, undefined, "DECIDER", { peopleChange: true }),
    ).toMatchObject({ why: "SIGN_IN" });
  });

  it("finds the person or decider whose address is the Switchboard's", () => {
    expect(switchboardPerson(ALICE, people)).toEqual(people[0]);
    expect(switchboardPerson(ALICE.toUpperCase(), people)).toEqual(people[0]);
    expect(switchboardPerson(` ${BOB.toUpperCase()} `, people)).toEqual(
      people[1],
    );
    expect(people[0]?.mayDecide).toBe(true);
    expect(
      switchboardPerson("0x3333333333333333333333333333333333333333", people),
    ).toBeNull();
    expect(switchboardPerson(null, people)).toBeNull();
    expect(switchboardPerson(undefined, people)).toBeNull();
    expect(switchboardPerson("   ", people)).toBeNull();
  });

  it("finds an address another person already has", () => {
    expect(addressTaken(people, ALICE.toLowerCase())).toBe(true);
    expect(addressTaken(people, ALICE, "p1")).toBe(false);
    expect(addressTaken(people, "")).toBe(false);
    expect(addressTaken(people, null)).toBe(false);
  });

  it("knows a change that takes a right away", () => {
    expect(takesRightsAway(people, { kind: "REMOVE", personId: "p2" })).toBe(
      true,
    );
    expect(
      takesRightsAway(people, {
        kind: "SAVE",
        person: { ...people[0], mayDecide: false },
      }),
    ).toBe(true);
    expect(
      takesRightsAway(people, {
        kind: "SAVE",
        person: { ...people[1], mayDecide: true },
      }),
    ).toBe(false);
    expect(
      takesRightsAway(people, {
        kind: "SAVE",
        person: { id: "new", name: "Dan", mayDecide: false },
      }),
    ).toBe(false);
  });

  it("says why a change is closed, naming who may decide", () => {
    expect(rightSentence({ ok: true })).toBeUndefined();
    expect(rightSentence({ ok: false, why: "SIGN_IN", deciders: [] })).toBe(
      "Sign in to change this.",
    );
    expect(
      rightSentence({ ok: false, why: "NOT_LISTED", deciders: [] }),
    ).toMatch(/people list/);
    expect(
      rightSentence({ ok: false, why: "DECIDER", deciders: ["Alice", "Dan"] }),
    ).toBe(
      "Only a person who may decide can change this. Who may decide: Alice, Dan.",
    );
    expect(rightSentence({ ok: false, why: "DECIDER", deciders: [] })).toBe(
      "Only a person who may decide can change this.",
    );
  });

  it("names months and lists the earlier ones, latest first", () => {
    expect(monthLabel("2026-12")).toBe("Dec 2026");
    expect(monthLabel("soon")).toBe("soon");
    expect(
      earlierSpending(
        [
          { month: "2026-10", eur: 3 },
          { month: "2026-12", eur: 9 },
          { month: "2026-11", eur: 5 },
        ],
        "2026-12",
      ),
    ).toEqual([
      { month: "2026-11", eur: 5 },
      { month: "2026-10", eur: 3 },
    ]);
  });

  it("words the clean-up job's reasons for a waiting erasure", () => {
    expect(erasureReason("No erasure connection is configured.")).toBe(
      "No erasure connection is configured.",
    );
    expect(
      erasureReason("The server did not confirm the erasure request."),
    ).toBe("The server did not confirm the erasure request.");
    expect(erasureReason("Something else.")).toBe("Something else.");
  });
});
