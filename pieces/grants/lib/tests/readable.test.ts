import { describe, expect, it } from "vitest";
import type { CompanyState, SettingsState } from "../documents.js";
import type { Doc } from "../ports.js";
import {
  factBlocks,
  isReadable,
  readableEvidence,
  sendable,
  sourceOfFact,
} from "../readable.js";
import { bestNotes } from "../research.js";
import { withCompany } from "./scene.js";
import {
  COMPANY,
  COMPANY_DRIVE,
  NOW,
  OPEN,
  PRIVATE,
  SETTINGS,
  asAlice,
  world,
  type World,
} from "./world.js";

const open = (kind: (typeof OPEN)["kind"]) => ({
  kind,
  confidential: false,
  personal: false,
});

describe("the evidence a model may be sent", () => {
  it("puts the named files first, then the most useful kinds, and stops at the most", async () => {
    const w = world()
      .file("z-letter", open("LETTER"), ["A letter."])
      .file("b-other", open("OTHER"), ["Something else."])
      .file("a-other", open("OTHER"), ["Something."])
      .file("accounts", open("ACCOUNTS"), ["The accounts."])
      .file("extract", OPEN, ["An extract."])
      .file("offer", open("OFFER"), ["An offer."])
      .file("empty", OPEN, []);
    for (const [name, labels] of PRIVATE) w.file(name, labels, ["SECRET"]);
    const settings = w.settings("settings");
    const ids = async (most: number, first?: string[]) =>
      (
        await readableEvidence(w.ports, COMPANY_DRIVE, settings, most, first)
      ).map((each) => each.id);
    expect(await ids(10)).toEqual([
      "extract",
      "accounts",
      "z-letter",
      "offer",
      "a-other",
      "b-other",
    ]);
    expect(await ids(3, ["offer", "a CV", "empty"])).toEqual([
      "offer",
      "extract",
      "accounts",
    ]);
  });

  it("leaves out a file kept from models", async () => {
    const w = world()
      .file("extract", OPEN, ["An extract."])
      .act(
        "settings",
        asAlice(
          SETTINGS.keepFromModels({ id: "k1", documentId: "extract", at: NOW }),
        ),
      );
    const [file] = await w.ports.documents.find({
      type: "grant-management/evidence",
    });
    expect(
      isReadable(
        file as Parameters<typeof isReadable>[0],
        w.settings("settings"),
      ),
    ).toBe(false);
    expect(
      await readableEvidence(w.ports, COMPANY_DRIVE, w.settings("settings"), 5),
    ).toEqual([]);
  });
});

const noteIds = async (
  ports: World["ports"],
  settings: SettingsState,
  words: string,
  most: number,
) => (await bestNotes(ports, settings, [words], most)).map(({ id }) => id);

describe("the notes a model may be sent", () => {
  it("searches only with a vault and with words, and leaves out only notes kept from models", async () => {
    const w = world();
    w.notes = [
      { id: "n1", title: "Open", topics: ["product"], text: "Open." },
      { id: "n2", title: "Kept", topics: ["salaries"], text: "SECRET" },
      { id: "n3", title: "Pricing", topics: ["pricing"], text: "Prices." },
      { id: "n4", title: "No topic", topics: [], text: "Loose." },
    ];
    expect(await noteIds(w.ports, w.settings("settings"), "pilot", 5)).toEqual(
      [],
    );
    w.act(
      "settings",
      asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })),
      asAlice(
        SETTINGS.keepFromModels({ id: "kept-1", documentId: "n2", at: NOW }),
      ),
    );
    const settings = w.settings("settings");
    expect(await noteIds(w.ports, settings, "  ", 5)).toEqual([]);
    expect(await noteIds(w.ports, settings, "pilot", 5)).toEqual([
      "n1",
      "n3",
      "n4",
    ]);
    expect(await noteIds(w.ports, settings, "pilot", 1)).toEqual(["n1"]);
  });
});

describe("the facts and awards a model may be sent", () => {
  it("drops a fact read from a note when there is no vault to check it against", async () => {
    const w = withCompany(world()).act(
      "company",
      COMPANY.setFact({
        id: "from-note",
        key: "REGION",
        value: "Coast",
        source: { kind: "VAULT", documentId: "n1", seenAt: NOW },
      }),
      COMPANY.setFact({
        id: "from-nowhere",
        key: "LEGAL_FORM",
        value: "d.o.o.",
        source: { kind: "VAULT", seenAt: NOW },
      }),
      COMPANY.setFact({
        id: "from-page",
        key: "OTHER",
        label: "Web site",
        value: "https://northwind.example",
        source: { kind: "WEB", url: "https://northwind.example", seenAt: NOW },
      }),
      COMPANY.setFact({
        id: "from-file",
        key: "ADDRESS",
        value: "Harbour street 7",
        source: { kind: "EVIDENCE", seenAt: NOW },
      }),
    );
    w.notes = [{ id: "n1", title: "Open", topics: ["product"], text: "Open." }];
    const company = (await w.ports.documents.get(
      "company",
    )) as Doc<CompanyState>;
    const found = await sendable(
      w.ports,
      company,
      COMPANY_DRIVE,
      w.settings("settings"),
    );
    expect(found.facts.map((each) => each.id)).toEqual([
      "company-name",
      "company-activity",
      "company-country",
      "from-page",
    ]);
  });

  it("writes a fact as one labelled line", () => {
    const fact = (over: object) =>
      ({
        id: "f1",
        key: "EMPLOYEES",
        value: "12",
        year: null,
        label: null,
        source: { kind: "PERSON", seenAt: NOW },
        ...over,
      }) as Parameters<typeof factBlocks>[0][number];
    expect(
      factBlocks([
        fact({ year: 2026 }),
        fact({ id: "f2", key: "OTHER", label: "Owner", value: "A trust" }),
        fact({ id: "f3", key: "OTHER", value: "Something" }),
      ]),
    ).toEqual([
      {
        kind: "OURS",
        key: "fact:f1",
        label: "A fact about the company",
        text: "EMPLOYEES (2026): 12",
      },
      {
        kind: "OURS",
        key: "fact:f2",
        label: "A fact about the company",
        text: "Owner: A trust",
      },
      {
        kind: "OURS",
        key: "fact:f3",
        label: "A fact about the company",
        text: "OTHER: Something",
      },
    ]);
  });

  it("cites a fact by the fact's own source", () => {
    const source = {
      kind: "EVIDENCE" as const,
      documentId: "extract",
      page: 2,
      quote: "registered in 2021",
      seenAt: NOW,
    };
    expect(
      sourceOfFact({ source } as Parameters<typeof sourceOfFact>[0]),
    ).toMatchObject(source);
  });
});
