import { describe, expect, it } from "vitest";
import { TYPES } from "../documents.js";
import { readEvidence } from "../jobs/read-evidence.js";
import {
  APPLICATION,
  COMPANY,
  COMPANY_DRIVE,
  EVIDENCE,
  NOW,
  OPEN,
  PRIVATE,
  REF_B,
  SETTINGS,
  asAlice,
  world,
  type World,
} from "./world.js";

const PAGE_1 =
  "REGISTER EXTRACT. Issued by the Court Register of Ljubljana on 12 January 2027. Valid until 12 April 2027.";
const PAGE_2 =
  "Northwind Tools d.o.o., registration number 8123456000, registered on 4 May 2025. Signed: Mira Example, registrar.";

const named = (name: string) =>
  COMPANY.setFact({
    id: `name-${name}`,
    key: "NAME",
    value: name,
    source: { kind: "PERSON", seenAt: NOW },
  });

function base(): World {
  return world()
    .put(
      TYPES.company,
      "company",
      COMPANY_DRIVE,
      named("Northwind Tools d.o.o."),
    )
    .file("extract", OPEN, [PAGE_1, PAGE_2]);
}

const answer = (over: object = {}) => ({
  title: "Register extract, January 2027",
  issuer: {
    value: "Court Register of Ljubljana",
    page: 1,
    words: "Issued by the Court Register of Ljubljana",
  },
  issuedOn: { value: "2027-01-12", page: 1, words: "on 12 January 2027" },
  validUntil: {
    value: "2027-04-12",
    page: 1,
    words: "Valid until 12 April 2027",
  },
  signedBy: { value: "Mira Example", page: 2, words: "Signed: Mira Example" },
  company: "company",
  facts: [
    {
      key: "REGISTERED_ON",
      year: null,
      value: "2025-05-04",
      from: "evidence:extract",
      page: 2,
      words: "registered on 4 May 2025",
    },
  ],
  ...over,
});

describe("Read evidence", () => {
  it("proposes the file's details and the company's facts", async () => {
    const w = base().reply(answer());
    const result = await readEvidence(w.ports, "extract");
    expect(result).toMatchObject({
      proposed: ["title", "issuer", "signedBy", "issuedOn", "validUntil"],
      facts: 1,
      dropped: 0,
    });
    expect(w.evidence("extract")).toMatchObject({
      title: "Register extract, January 2027",
      issuer: "Court Register of Ljubljana",
      issuedOn: "2027-01-12T00:00:00.000Z",
      validUntil: "2027-04-12T00:00:00.000Z",
      signedBy: "Mira Example",
      setByPerson: [],
    });
    expect(w.company("company").facts.at(-1)).toMatchObject({
      key: "REGISTERED_ON",
      value: "2025-05-04",
      confirmedBy: null,
      madeBy: "MODEL",
      source: { kind: "EVIDENCE", documentId: "extract", page: 2 },
    });
    expect(w.written.map((each) => `${each.type} ${each.action.type}`)).toEqual(
      [
        "grant-management/settings RECORD_SPENDING",
        // The facts first: the details also record that the file was read.
        "grant-management/company SET_FACT",
        "grant-management/evidence PROPOSE_DETAILS",
      ],
    );
  });

  describe("stops before anything is opened or sent", () => {
    it.each(PRIVATE)("for %s", async (_name, labels) => {
      const w = world()
        .put(
          TYPES.company,
          "company",
          COMPANY_DRIVE,
          named("Northwind Tools d.o.o."),
        )
        .file("private", labels, ["PRIVATE-FILE-TEXT"]);
      const result = await readEvidence(w.ports, "private");
      expect(result).toMatchObject({
        stopped: "NOT_READABLE",
        proposed: [],
        facts: 0,
      });
      expect(w.sent).toEqual([]);
      expect(w.pagesRead).toEqual([]);
      expect(w.written).toEqual([]);
    });

    it("for a file a person kept from models", async () => {
      const w = base().act(
        "settings",
        asAlice(
          SETTINGS.keepFromModels({ id: "k", documentId: "extract", at: NOW }),
        ),
      );
      expect(await readEvidence(w.ports, "extract")).toMatchObject({
        stopped: "NOT_READABLE",
      });
      expect(w.sent).toEqual([]);
      expect(w.pagesRead).toEqual([]);
    });

    it("for a file without labels, and when there are no settings", async () => {
      const w = world().put(TYPES.evidence, "bare", COMPANY_DRIVE);
      expect(await readEvidence(w.ports, "bare")).toMatchObject({
        stopped: "NOT_READABLE",
      });
      const none = base();
      none.entries.delete("settings");
      expect(await readEvidence(none.ports, "extract")).toMatchObject({
        stopped: "NOT_READABLE",
      });
      expect(none.sent).toEqual([]);
    });

    it("for a file that was made confidential after it was read into pages", async () => {
      const w = base().act(
        "extract",
        EVIDENCE.setPrivacy({
          kind: "REGISTER_EXTRACT",
          confidential: true,
          personal: false,
        }),
      );
      expect(await readEvidence(w.ports, "extract")).toMatchObject({
        stopped: "NOT_READABLE",
      });
      expect(w.sent).toEqual([]);
    });
  });

  it("asks no model again when the event for the same file comes again", async () => {
    const w = base().reply(answer());
    await readEvidence(w.ports, "extract");
    expect(w.evidence("extract").detailsReadFrom).toBe(
      w.evidence("extract").file?.ref,
    );
    const before = w.written.length;
    // The runtime forgets an event after a day and may hand it over again.
    expect(await readEvidence(w.ports, "extract")).toMatchObject({
      skipped: "READ_ALREADY",
      proposed: [],
      facts: 0,
    });
    expect(w.sent).toHaveLength(1);
    expect(w.written.slice(before)).toEqual([]);
    expect(w.company("company").facts).toHaveLength(2);

    // A new file in the same document is read.
    w.act(
      "extract",
      EVIDENCE.setFile({
        file: {
          ref: REF_B,
          name: "extract-2.pdf",
          mimeType: "application/pdf",
        },
        at: NOW,
        ...OPEN,
      }),
      EVIDENCE.setFileText({ pages: 2 }),
    ).reply(answer({ facts: [] }));
    expect(await readEvidence(w.ports, "extract")).not.toHaveProperty(
      "skipped",
    );
    expect(w.sent).toHaveLength(2);
    expect(w.evidence("extract").detailsReadFrom).toBe(REF_B);
  });

  it("reads again after a run the model service stopped", async () => {
    const w = base().reply("Sorry.", answer());
    expect(await readEvidence(w.ports, "extract")).toMatchObject({
      stopped: "BAD_ANSWER",
    });
    expect(w.evidence("extract").detailsReadFrom).toBeNull();
    expect(await readEvidence(w.ports, "extract")).toMatchObject({ facts: 1 });
  });

  it("skips a file that gave no text, and one that isn't there", async () => {
    const w = base().act(
      "extract",
      EVIDENCE.setFileText({ problem: "A scan without text." }),
    );
    expect(await readEvidence(w.ports, "extract")).toMatchObject({
      skipped: "NO_TEXT",
    });
    expect(await readEvidence(w.ports, "nothing")).toMatchObject({
      skipped: "NO_EVIDENCE",
    });
    expect(w.sent).toEqual([]);
  });

  it("drops a detail or a fact whose words aren't on its page", async () => {
    const w = base().reply(
      answer({
        issuer: {
          value: "Ministry of Everything",
          page: 1,
          words: "Issued by the Ministry of Everything",
        },
        validUntil: {
          value: "2027-04-12",
          page: 2,
          words: "Valid until 12 April 2027",
        },
        facts: [
          {
            key: "REGISTERED_ON",
            year: null,
            value: "2025-05-04",
            from: "evidence:extract",
            page: 1,
            words: "registered on 4 May 2025",
          },
          {
            key: "COUNTRY",
            year: null,
            value: "SI",
            from: "companies",
            page: 1,
            words: "Northwind Tools",
          },
        ],
      }),
    );
    const result = await readEvidence(w.ports, "extract");
    expect(result).toMatchObject({
      proposed: ["title", "signedBy", "issuedOn"],
      facts: 0,
      dropped: 3,
    });
    expect(w.evidence("extract")).toMatchObject({
      issuer: null,
      validUntil: null,
    });
    expect(w.company("company").facts).toHaveLength(1);
  });

  it("leaves out a day that isn't a day, and an empty title", async () => {
    const w = base().reply(
      answer({
        title: "  ",
        issuedOn: {
          value: "12 January 2027",
          page: 1,
          words: "on 12 January 2027",
        },
        issuer: null,
        signedBy: null,
        validUntil: null,
        facts: [],
      }),
    );
    expect(await readEvidence(w.ports, "extract")).toMatchObject({
      proposed: [],
    });
    // Only that the file was read.
    expect(w.wrote("extract")).toEqual(["PROPOSE_DETAILS"]);
    expect(w.evidence("extract")).toMatchObject({
      title: null,
      issuedOn: null,
      detailsReadFrom: w.evidence("extract").file?.ref,
    });
  });

  it("proposes the rest when the dates contradict each other", async () => {
    const w = base().reply(
      answer({
        issuedOn: {
          value: "2027-04-12",
          page: 1,
          words: "Valid until 12 April 2027",
        },
        validUntil: {
          value: "2027-01-12",
          page: 1,
          words: "on 12 January 2027",
        },
        facts: [],
      }),
    );
    const result = await readEvidence(w.ports, "extract");
    expect(result.proposed).toEqual(["title", "issuer", "signedBy"]);
    expect(w.evidence("extract")).toMatchObject({
      issuer: "Court Register of Ljubljana",
      issuedOn: null,
      validUntil: null,
    });
  });

  it("proposes nothing when only contradicting dates were read", async () => {
    const w = base().reply(
      answer({
        title: null,
        issuer: null,
        signedBy: null,
        issuedOn: {
          value: "2027-04-12",
          page: 1,
          words: "Valid until 12 April 2027",
        },
        validUntil: {
          value: "2027-01-12",
          page: 1,
          words: "on 12 January 2027",
        },
        facts: [],
      }),
    );
    expect((await readEvidence(w.ports, "extract")).proposed).toEqual([]);
  });

  it("leaves a field a person set as it is", async () => {
    const w = base()
      .act("extract", EVIDENCE.setDetails({ issuer: "District Court" }))
      .reply(answer({ facts: [] }));
    await readEvidence(w.ports, "extract");
    expect(w.evidence("extract").issuer).toBe("District Court");
  });

  it("proposes no facts when the file names none of our companies, or an unknown one", async () => {
    for (const company of [null, "someone-else"]) {
      const w = base().reply(answer({ company }));
      const result = await readEvidence(w.ports, "extract");
      expect(result).toMatchObject({ facts: 0, dropped: 1 });
      expect(w.company("company").facts).toHaveLength(1);
    }
  });

  it("gives the facts to the company the file is about, of several", async () => {
    const w = base()
      .put(
        TYPES.company,
        "second",
        COMPANY_DRIVE,
        named("Southwind Labs d.o.o."),
      )
      .reply(answer({ company: "second" }));
    await readEvidence(w.ports, "extract");
    expect(w.company("second").facts.map((each) => each.key)).toEqual([
      "NAME",
      "REGISTERED_ON",
    ]);
    expect(w.company("company").facts).toHaveLength(1);
    expect(w.sent[0].user).toContain(
      "company: Northwind Tools d.o.o.\nsecond: Southwind Labs d.o.o.",
    );
  });

  it("throws when the details can't be written at all, so the step is tried again", async () => {
    const w = base().reply(answer());
    w.ports.writer.execute = () => Promise.reject(new Error("reactor is down"));
    await expect(readEvidence(w.ports, "extract")).rejects.toThrow(
      "reactor is down",
    );
  });

  it("does nothing more when the model's answer is refused", async () => {
    const w = base().reply("Sorry.");
    expect(await readEvidence(w.ports, "extract")).toMatchObject({
      stopped: "BAD_ANSWER",
      proposed: [],
    });
    expect(w.wrote("extract")).toEqual([]);
  });

  it("refreshes applications of the company that got facts, and those that use the file", async () => {
    const people = [
      {
        address: "0x00000000000000000000000000000000000000a1",
        name: "Alice Example",
        mayDecide: true,
      },
    ];
    const set = (companyId: string) =>
      APPLICATION.setCall({ callId: "call", companyId, role: "ALONE", people });
    const w = base()
      .put(TYPES.application, "of-company", COMPANY_DRIVE, set("company"))
      .put(TYPES.application, "of-other", COMPANY_DRIVE, set("other"))
      .reply(answer());
    expect((await readEvidence(w.ports, "extract")).refresh.refreshed).toEqual([
      "of-company",
    ]);

    // An application of another company that uses the file in a row.
    const used = base()
      .put(TYPES.application, "uses-file", COMPANY_DRIVE, set("other"))
      .reply(answer({ facts: [] }));
    const find = used.ports.documents.find.bind(used.ports.documents);
    used.ports.documents.find = async (search) =>
      (await find(search)).map((each) =>
        each.id === "uses-file"
          ? {
              ...each,
              state: {
                ...used.application("uses-file"),
                rows: [{ evidenceIds: ["extract"] }],
              },
            }
          : each,
      );
    expect(
      (await readEvidence(used.ports, "extract")).refresh.refreshed,
    ).toEqual(["uses-file"]);

    const none = base()
      .put(TYPES.application, "of-company", COMPANY_DRIVE, set("company"))
      .reply(answer({ facts: [] }));
    expect(
      (await readEvidence(none.ports, "extract")).refresh.refreshed,
    ).toEqual([]);
  });
});
