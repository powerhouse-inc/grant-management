import { describe, expect, it } from "vitest";
import { TYPES } from "../documents.js";
import { findFacts } from "../jobs/find-facts.js";
import {
  APPLICATION,
  COMPANY,
  COMPANY_DRIVE,
  NOW,
  OPEN,
  PRIVATE,
  SETTINGS,
  asAlice,
  World,
  world,
} from "./world.js";

const EXTRACT =
  "Northwind Tools d.o.o. was registered on 4 May 2025. Registration number 8123456000. Seat: Ljubljana, Slovenia.";

/** A company that asked for its facts, with one readable register extract. */
function asked(): World {
  return world()
    .put(
      TYPES.company,
      "company",
      COMPANY_DRIVE,
      COMPANY.setFact({
        id: "fact-name",
        key: "NAME",
        value: "Northwind Tools d.o.o.",
        source: { kind: "PERSON", seenAt: NOW },
      }),
      COMPANY.requestFacts({ at: NOW }),
    )
    .file("extract", OPEN, [EXTRACT]);
}

const fact = (over: object = {}) => ({
  key: "REGISTERED_ON",
  year: null,
  value: "2025-05-04",
  from: "evidence:extract",
  page: 1,
  words: "registered on 4 May 2025",
  ...over,
});

describe("Find facts", () => {
  it("sets the missing facts it can quote, unconfirmed, and ends the search", async () => {
    const w = asked().reply({
      facts: [
        fact(),
        fact({
          key: "REGISTRATION_NUMBER",
          value: "8123456000",
          words: "Registration number 8123456000",
        }),
      ],
    });
    const result = await findFacts(w.ports, "company");
    expect(result).toMatchObject({ set: 2, dropped: 0 });
    const { facts, factsAskedAt } = w.company("company");
    expect(factsAskedAt).toBeNull();
    expect(facts.find((each) => each.key === "REGISTERED_ON")).toEqual({
      id: expect.any(String) as string,
      key: "REGISTERED_ON",
      label: null,
      year: null,
      value: "2025-05-04",
      source: {
        kind: "EVIDENCE",
        documentId: "extract",
        fileId: null,
        url: null,
        page: 1,
        quote: "registered on 4 May 2025",
        seenAt: NOW,
      },
      confirmedBy: null,
      madeBy: "MODEL",
      edited: false,
    });
    expect(w.wrote("company")).toEqual([
      "SET_FACT",
      "SET_FACT",
      "FINISH_FACTS",
    ]);
    expect(w.company("company").factsOutcome).toMatchObject({
      outcome: "FOUND",
      count: 2,
      reason: null,
    });
  });

  it("says when it found none of the missing facts", async () => {
    const w = asked().reply({ facts: [] });
    expect(await findFacts(w.ports, "company")).toMatchObject({ set: 0 });
    expect(w.company("company").factsOutcome).toMatchObject({
      at: expect.any(String) as string,
      outcome: "NOTHING_FOUND",
      count: null,
    });
  });

  it("reads the kinds most likely to state facts first", async () => {
    const w = asked()
      .file("offer", { ...OPEN, kind: "OFFER" }, ["Offer for the press."])
      .reply({ facts: [] });
    await findFacts(w.ports, "company");
    const [{ user }] = w.sent;
    expect(user.indexOf(EXTRACT)).toBeLessThan(
      user.indexOf("Offer for the press."),
    );
  });

  it("tells the model which company and which facts, outside the data", async () => {
    const w = asked().reply({ facts: [] });
    await findFacts(w.ports, "company");
    const [{ system, user }] = w.sent;
    expect(system).toContain("We still miss these facts: TAX_NUMBER,");
    expect(system).not.toContain("NAME,");
    expect(system).not.toContain("Northwind");
    expect(user).toContain("Northwind Tools d.o.o.");
    expect(user).toContain(EXTRACT);
  });

  it("drops a fact whose words aren't on the page, one nobody asked for, and one in the wrong form", async () => {
    const w = asked().reply({
      facts: [
        fact({ words: "registered on 4 May 2024" }),
        fact({
          key: "NAME",
          value: "Another name",
          words: "Northwind Tools d.o.o.",
        }),
        fact({
          key: "COUNTRY",
          value: "Slovenia",
          words: "Ljubljana, Slovenia",
        }),
        fact({
          key: "REGION",
          value: "Ljubljana",
          from: "company",
          words: "Northwind Tools",
        }),
        fact({
          key: "REGISTRATION_NUMBER",
          value: "8123456000",
          words: "Registration number 8123456000",
        }),
        fact({
          key: "REGISTRATION_NUMBER",
          value: "999",
          words: "Registration number 8123456000",
        }),
      ],
    });
    const result = await findFacts(w.ports, "company");
    expect(result).toMatchObject({ set: 1, dropped: 5 });
    expect(w.company("company").facts.map((each) => each.key)).toEqual([
      "NAME",
      "REGISTRATION_NUMBER",
    ]);
  });

  it("keeps the good facts when one has the wrong shape", async () => {
    const w = asked().reply({
      facts: [
        fact(),
        // A key nobody lists, a number for a text and no words at all.
        fact({ key: "FAVOURITE_COLOUR" }),
        fact({ key: "REGISTRATION_NUMBER", value: 8123456000 }),
        { key: "COUNTRY", value: "SI" },
        null,
      ],
    });
    const result = await findFacts(w.ports, "company");
    expect(result).toMatchObject({ set: 1, dropped: 4 });
    expect(result).not.toHaveProperty("stopped");
    expect(w.company("company").facts.map((each) => each.key)).toEqual([
      "NAME",
      "REGISTERED_ON",
    ]);
  });

  it("uses a readable vault note as a source", async () => {
    const w = asked().act(
      "settings",
      asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })),
      asAlice(SETTINGS.approveTopic({ topic: "product" })),
    );
    w.notes = [
      {
        id: "n1",
        title: "About us",
        topics: ["product"],
        text: "Northwind Tools employs 7 people in 2026.",
      },
    ];
    w.reply({
      facts: [
        fact({
          key: "EMPLOYEES",
          year: 2026,
          value: "7",
          from: "note:n1",
          words: "employs 7 people",
        }),
      ],
    });
    await findFacts(w.ports, "company");
    expect(w.company("company").facts.at(-1)).toMatchObject({
      key: "EMPLOYEES",
      year: 2026,
      value: "7",
      source: { kind: "VAULT", documentId: "n1", quote: "employs 7 people" },
    });
  });

  it("does nothing when nobody asked, and nothing for a company that isn't there", async () => {
    const w = world().put(TYPES.company, "company", COMPANY_DRIVE);
    expect(await findFacts(w.ports, "company")).toMatchObject({
      skipped: "NOT_ASKED",
    });
    expect(await findFacts(w.ports, "nobody")).toMatchObject({
      skipped: "NO_COMPANY",
    });
    expect(w.written).toEqual([]);
    expect(w.sent).toEqual([]);
  });

  it("ends the search without a model when there is nothing to read", async () => {
    const w = world().put(
      TYPES.company,
      "company",
      COMPANY_DRIVE,
      COMPANY.requestFacts({ at: NOW }),
    );
    w.put(TYPES.evidence, "unlabelled", COMPANY_DRIVE);
    expect(await findFacts(w.ports, "company")).toMatchObject({
      skipped: "NOTHING_TO_READ",
    });
    expect(w.company("company").factsAskedAt).toBeNull();
    expect(w.company("company").factsOutcome?.outcome).toBe("NOTHING_TO_READ");
    expect(w.sent).toEqual([]);
  });

  it("reads no file of a drive without settings, where nobody said what models may read", async () => {
    const w = new World()
      .put(
        TYPES.company,
        "company",
        COMPANY_DRIVE,
        COMPANY.requestFacts({ at: NOW }),
      )
      .file("extract", OPEN, [EXTRACT]);
    expect(await findFacts(w.ports, "company")).toMatchObject({
      skipped: "NOTHING_TO_READ",
    });
    expect(w.sent).toEqual([]);
    expect(w.pagesRead).toEqual([]);
  });

  it("ends the search without a model when no fact is missing", async () => {
    const w = asked();
    const keys = [
      "TAX_NUMBER",
      "REGISTRATION_NUMBER",
      "PARTICIPANT_CODE",
      "COUNTRY",
      "REGION",
      "ADDRESS",
      "LEGAL_FORM",
      "REGISTERED_ON",
      "MAIN_ACTIVITY",
      "SIZE",
      "EMPLOYEES",
      "TURNOVER",
      "BALANCE_SHEET_TOTAL",
      "SHARE_CAPITAL",
      "RESEARCH_STAFF",
    ] as const;
    const values: Record<string, string> = {
      PARTICIPANT_CODE: "123456789",
      COUNTRY: "SI",
      REGISTERED_ON: "2025-05-04",
      SIZE: "MICRO",
    };
    w.act(
      "company",
      ...keys.map((key) =>
        COMPANY.setFact({
          id: `fact-${key}`,
          key,
          value: values[key] ?? "7",
          source: { kind: "PERSON", seenAt: NOW },
        }),
      ),
    );
    expect(await findFacts(w.ports, "company")).toMatchObject({
      skipped: "NOTHING_MISSING",
    });
    expect(w.company("company").factsOutcome?.outcome).toBe("NOTHING_MISSING");
    expect(w.sent).toEqual([]);
    expect(w.company("company").factsAskedAt).toBeNull();
  });

  it("ends the search when the monthly limit stops it", async () => {
    const w = asked();
    await w.ports.writer.execute("settings", [
      SETTINGS.recordSpending({ month: "2027-03", eur: 100 }),
    ]);
    expect(await findFacts(w.ports, "company")).toMatchObject({
      stopped: "SPENDING_LIMIT",
      set: 0,
    });
    expect(w.company("company").factsAskedAt).toBeNull();
    expect(w.company("company").factsOutcome).toMatchObject({
      outcome: "STOPPED",
      reason: "SPENDING_LIMIT",
    });
    expect(w.sent).toEqual([]);
  });

  it("refreshes the open applications of that company, and no other", async () => {
    const people = [
      {
        address: "0x00000000000000000000000000000000000000a1",
        name: "Alice Example",
        mayDecide: true,
      },
    ];
    const w = asked()
      .put(TYPES.call, "call", COMPANY_DRIVE)
      .put(
        TYPES.application,
        "ours",
        COMPANY_DRIVE,
        APPLICATION.setCall({
          callId: "call",
          companyId: "company",
          role: "ALONE",
          people,
        }),
      )
      .put(
        TYPES.application,
        "other",
        COMPANY_DRIVE,
        APPLICATION.setCall({
          callId: "call",
          companyId: "other-company",
          role: "ALONE",
          people,
        }),
      )
      .put(
        TYPES.application,
        "closed",
        COMPANY_DRIVE,
        APPLICATION.setCall({
          callId: "call",
          companyId: "company",
          role: "ALONE",
          people,
        }),
        asAlice(
          APPLICATION.decide({ go: false, reason: "Too small", at: NOW }),
        ),
      )
      .reply({ facts: [fact()] });
    const result = await findFacts(w.ports, "company");
    expect(result.refresh).toEqual({ refreshed: ["ours"], failed: [] });
    expect(w.refreshed).toEqual(["ours"]);
  });

  it("goes on when one refresh fails", async () => {
    const people = [
      {
        address: "0x00000000000000000000000000000000000000a1",
        name: "Alice Example",
        mayDecide: true,
      },
    ];
    const w = asked()
      .put(
        TYPES.application,
        "a",
        COMPANY_DRIVE,
        APPLICATION.setCall({
          callId: "call",
          companyId: "company",
          role: "ALONE",
          people,
        }),
      )
      .put(
        TYPES.application,
        "b",
        COMPANY_DRIVE,
        APPLICATION.setCall({
          callId: "call",
          companyId: "company",
          role: "ALONE",
          people,
        }),
      )
      .reply({ facts: [] });
    const refresh = w.ports.refresh.application.bind(w.ports.refresh);
    w.ports.refresh.application = (id) =>
      id === "a" ? Promise.reject(new Error("busy")) : refresh(id);
    const result = await findFacts(w.ports, "company");
    expect(result.refresh).toEqual({ refreshed: ["b"], failed: ["a"] });
  });

  describe("what never reaches the model", () => {
    it.each(PRIVATE)("%s", async (_name, labels) => {
      const w = asked()
        .file("private", labels, ["PRIVATE-FILE-TEXT about Northwind Tools"])
        .reply({ facts: [] });
      await findFacts(w.ports, "company");
      expect(w.sent).toHaveLength(1);
      expect(w.sentText()).not.toContain("PRIVATE-FILE-TEXT");
      expect(w.pagesRead).toEqual(["extract|"]);
    });

    it("a file a person kept from models", async () => {
      const w = asked()
        .file("kept", OPEN, ["KEPT-FILE-TEXT"])
        .act(
          "settings",
          asAlice(
            SETTINGS.keepFromModels({ id: "k", documentId: "kept", at: NOW }),
          ),
        )
        .reply({ facts: [] });
      await findFacts(w.ports, "company");
      expect(w.sentText()).not.toContain("KEPT-FILE-TEXT");
      expect(w.pagesRead).toEqual(["extract|"]);
    });

    it("a vault note with an unapproved topic, without topics, or kept", async () => {
      const w = asked().act(
        "settings",
        asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })),
        asAlice(SETTINGS.approveTopic({ topic: "product" })),
        asAlice(
          SETTINGS.keepFromModels({ id: "k", documentId: "n-kept", at: NOW }),
        ),
      );
      w.notes = [
        {
          id: "n-pricing",
          title: "Pricing",
          topics: ["product", "pricing"],
          text: "UNAPPROVED-NOTE-TEXT",
        },
        {
          id: "n-none",
          title: "Loose",
          topics: [],
          text: "TOPICLESS-NOTE-TEXT",
        },
        {
          id: "n-kept",
          title: "Kept",
          topics: ["product"],
          text: "KEPT-NOTE-TEXT",
        },
        {
          id: "n-open",
          title: "Open",
          topics: ["product"],
          text: "OPEN-NOTE-TEXT",
        },
      ];
      w.reply({ facts: [] });
      await findFacts(w.ports, "company");
      const sent = w.sentText();
      expect(sent).toContain("OPEN-NOTE-TEXT");
      for (const text of [
        "UNAPPROVED-NOTE-TEXT",
        "TOPICLESS-NOTE-TEXT",
        "KEPT-NOTE-TEXT",
      ]) {
        expect(sent).not.toContain(text);
      }
    });

    it("any vault note while no topic is approved", async () => {
      const w = asked().act(
        "settings",
        asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })),
      );
      w.notes = [
        {
          id: "n1",
          title: "Note",
          topics: ["product"],
          text: "VAULT-NOTE-TEXT",
        },
      ];
      w.reply({ facts: [] });
      await findFacts(w.ports, "company");
      expect(w.sentText()).not.toContain("VAULT-NOTE-TEXT");
    });

    it("a readable file that quotes a kept text: nothing is sent at all", async () => {
      const secret = "our margin on the Larkspur contract is forty one percent";
      const w = asked()
        .file(
          "minutes",
          { kind: "OTHER", confidential: false, personal: false },
          [`Minutes: ${secret}.`],
        )
        .act(
          "settings",
          asAlice(SETTINGS.keepFromModels({ id: "k", text: secret, at: NOW })),
        );
      expect(await findFacts(w.ports, "company")).toMatchObject({
        stopped: "KEPT_TEXT",
      });
      expect(w.sent).toEqual([]);
    });
  });

  it("writes nothing but facts, the end of the search, and the cost", async () => {
    const w = asked().reply({ facts: [fact()] });
    await findFacts(w.ports, "company");
    expect(w.written.map((each) => `${each.type} ${each.action.type}`)).toEqual(
      [
        "grant-management/settings RECORD_SPENDING",
        "grant-management/company SET_FACT",
        "grant-management/company FINISH_FACTS",
      ],
    );
  });
});
