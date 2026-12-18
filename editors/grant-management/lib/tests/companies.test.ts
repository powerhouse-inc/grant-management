import { describe, expect, it } from "vitest";
import { GrantCompany } from "document-models/grant-company";
import { GrantEvidence } from "document-models/grant-evidence";
import {
  companyDisplayName,
  companyNameTaken,
  evidenceOutsideCompanies,
  factsOutcomeSentence,
  formatFactValue,
  groupDriveCompanies,
  planFactSave,
  sourceDraftOf,
  sourceDraftProblem,
  sourceFromDraft,
  validateFactValue,
  applicationsToRecheck,
} from "../companies.js";
import type { CompanyFact, DriveNodeLike, SourceDraft } from "../companies.js";

function makeCompany(id: string, headerName: string, nameFact?: string) {
  const doc = GrantCompany.utils.createDocument();
  doc.header.id = id;
  doc.header.name = headerName;
  if (nameFact) {
    doc.state.global.facts.push({
      id: "f-name",
      key: "NAME",
      label: null,
      year: null,
      value: nameFact,
      source: {
        kind: "PERSON",
        documentId: null,
        fileId: null,
        url: null,
        page: null,
        quote: null,
        seenAt: "2026-12-01T00:00:00.000Z",
      },
      confirmedBy: null,
      madeBy: "PERSON",
      edited: false,
    });
  }
  return doc;
}

function makeEvidence(id: string, name: string, addedAt: string) {
  const doc = GrantEvidence.utils.createDocument();
  doc.header.id = id;
  doc.header.name = name;
  doc.state.global.addedAt = addedAt;
  return doc;
}

describe("companies helpers", () => {
  it("groups drive folders, company documents and evidence documents", () => {
    const nodes: DriveNodeLike[] = [
      {
        id: "folder-b",
        name: "Beta Folder",
        kind: "folder",
        parentFolder: null,
      },
      {
        id: "folder-a",
        name: "Alpha Folder",
        kind: "folder",
        parentFolder: null,
      },
      {
        id: "co-b",
        name: "Beta",
        kind: "file",
        parentFolder: "folder-b",
        documentType: "grant-management/company",
      },
      {
        id: "co-a",
        name: "Alpha",
        kind: "file",
        parentFolder: "folder-a",
        documentType: "grant-management/company",
      },
      {
        id: "ev-1",
        name: "Tax Cert",
        kind: "file",
        parentFolder: "folder-a",
        documentType: "grant-management/evidence",
      },
      {
        id: "ev-2",
        name: "Personal file 1",
        kind: "file",
        parentFolder: "folder-a",
        documentType: "grant-management/evidence",
      },
      {
        id: "ev-3",
        name: "Other Cert",
        kind: "file",
        parentFolder: "folder-b",
        documentType: "grant-management/evidence",
      },
    ];

    const companies = [
      makeCompany("co-b", "Beta Co", "Beta Widgets Ltd"),
      makeCompany("co-a", "Alpha Co", "Alpha Makers Ltd"),
    ];
    const evidence = [
      makeEvidence("ev-1", "Tax Cert", "2026-12-01T10:00:00.000Z"),
      makeEvidence("ev-2", "Personal file 1", "2026-12-10T10:00:00.000Z"),
      makeEvidence("ev-3", "Other Cert", "2026-12-05T10:00:00.000Z"),
    ];

    const grouped = groupDriveCompanies(nodes, companies, evidence);
    expect(grouped.map((g) => g.displayName)).toEqual([
      "Alpha Makers Ltd",
      "Beta Widgets Ltd",
    ]);
    expect(grouped[0].folderId).toBe("folder-a");
    expect(grouped[0].evidence.map((e) => e.header.id)).toEqual([
      "ev-2",
      "ev-1",
    ]);
    expect(grouped[1].evidence.map((e) => e.header.id)).toEqual(["ev-3"]);
  });

  it("prefers confirmed NAME fact over unconfirmed NAME fact and header", () => {
    const doc = makeCompany("co-1", "Header Name", "Unconfirmed Name");
    doc.state.global.facts.push({
      id: "f-name-2",
      key: "NAME",
      label: null,
      year: null,
      value: "Confirmed Name",
      source: {
        kind: "PERSON",
        documentId: null,
        fileId: null,
        url: null,
        page: null,
        quote: null,
        seenAt: "2026-12-01T00:00:00.000Z",
      },
      confirmedBy: "0x1111111111111111111111111111111111111111",
      madeBy: "PERSON",
      edited: false,
    });
    expect(companyDisplayName(doc, "Folder")).toBe("Confirmed Name");
  });

  it("validates structured fact values", () => {
    expect(validateFactValue("NAME", "  ")).not.toBeNull();
    expect(validateFactValue("COUNTRY", "PT")).toBeNull();
    expect(validateFactValue("COUNTRY", "Portugal")).not.toBeNull();
    expect(validateFactValue("PARTICIPANT_CODE", "123456789")).toBeNull();
    expect(validateFactValue("PARTICIPANT_CODE", "12345")).not.toBeNull();
    expect(validateFactValue("REGISTERED_ON", "2024-03-15")).toBeNull();
    expect(validateFactValue("REGISTERED_ON", "15/03/2024")).not.toBeNull();
    expect(validateFactValue("SIZE", "SMALL")).toBeNull();
    expect(validateFactValue("SIZE", "TINY")).not.toBeNull();
    expect(validateFactValue("EMPLOYEES", "24")).toBeNull();
    expect(validateFactValue("EMPLOYEES", "-5")).not.toBeNull();
  });
});

const NOW = "2026-12-17T10:00:00.000Z";
const ALICE = "0x1111111111111111111111111111111111111111";

function aFact(values: Partial<CompanyFact> = {}): CompanyFact {
  return {
    id: "f-1",
    key: "EMPLOYEES",
    label: null,
    year: 2025,
    value: "12",
    source: {
      kind: "EVIDENCE",
      documentId: "ev-1",
      fileId: null,
      url: null,
      page: 2,
      quote: "employs 12 people",
      seenAt: "2026-12-01T00:00:00.000Z",
    },
    confirmedBy: null,
    madeBy: "MODEL",
    edited: false,
    ...values,
  };
}

const next = { id: "f-new", now: NOW };

describe("saving a fact", () => {
  it("sends nothing when nothing changed, so a confirmed fact stays confirmed", () => {
    const fact = aFact({ confirmedBy: ALICE });
    expect(
      planFactSave(
        fact,
        { key: "EMPLOYEES", year: 2025, value: " 12 ", source: null },
        next,
      ),
    ).toEqual({ kind: "NOTHING" });
  });

  it("changes an unconfirmed fact in place and keeps its source", () => {
    const fact = aFact();
    const plan = planFactSave(
      fact,
      { key: "EMPLOYEES", year: 2025, value: "13", source: null },
      next,
    );
    expect(plan).toEqual({
      kind: "SET",
      input: {
        id: "f-1",
        key: "EMPLOYEES",
        label: null,
        year: 2025,
        value: "13",
        madeBy: "PERSON",
        source: fact.source,
      },
      // A model found it: still checked against its source.
      confirm: false,
    });
  });

  it("replaces a confirmed fact with a new one in one step when its value changes", () => {
    const plan = planFactSave(
      aFact({ confirmedBy: ALICE }),
      { key: "EMPLOYEES", year: 2025, value: "13", source: null },
      next,
    );
    expect(plan).toMatchObject({
      kind: "SET",
      input: { id: "f-new", replaces: "f-1", value: "13" },
    });
  });

  it("replaces a confirmed fact when only its source changes", () => {
    const web = { kind: "WEB" as const, url: "https://a.example", seenAt: NOW };
    const plan = planFactSave(
      aFact({ confirmedBy: ALICE }),
      { key: "EMPLOYEES", year: 2025, value: "12", source: web },
      next,
    );
    expect(plan).toMatchObject({
      kind: "SET",
      input: { replaces: "f-1", source: web },
    });
  });

  it("adds a new fact as a person's, with a person's source when none is given", () => {
    expect(
      planFactSave(
        undefined,
        { key: "OTHER", label: " Patents ", value: "2", source: null },
        next,
      ),
    ).toEqual({
      kind: "SET",
      input: {
        id: "f-new",
        key: "OTHER",
        label: "Patents",
        year: null,
        value: "2",
        madeBy: "PERSON",
        source: { kind: "PERSON", seenAt: NOW },
      },
      // Typing a value is agreeing with it.
      confirm: true,
    });
  });

  it("confirms a person's own value when they change it, but never a model's", () => {
    const own = aFact({
      madeBy: "PERSON",
      source: { kind: "PERSON", seenAt: NOW } as never,
    });
    expect(
      planFactSave(
        own,
        { key: "EMPLOYEES", year: 2025, value: "14", source: null },
        next,
      ),
    ).toMatchObject({ kind: "SET", input: { id: "f-1" }, confirm: true });
    expect(
      planFactSave(
        { ...own, confirmedBy: ALICE },
        { key: "EMPLOYEES", year: 2025, value: "14", source: null },
        next,
      ),
    ).toMatchObject({ input: { replaces: "f-1" }, confirm: true });
    expect(
      planFactSave(
        aFact({ confirmedBy: ALICE }),
        { key: "EMPLOYEES", year: 2025, value: "14", source: null },
        next,
      ),
    ).toMatchObject({ input: { replaces: "f-1" }, confirm: false });
  });

  it("counts a changed label of an OTHER fact as a change, and ignores a label on other keys", () => {
    const other = aFact({ key: "OTHER", label: "Patents", year: null });
    expect(
      planFactSave(
        other,
        { key: "OTHER", label: "Offices", value: "12", source: null },
        next,
      ).kind,
    ).toBe("SET");
    expect(
      planFactSave(
        aFact(),
        { key: "EMPLOYEES", label: "x", year: 2025, value: "12", source: null },
        next,
      ).kind,
    ).toBe("NOTHING");
  });
});

describe("a source a person gives", () => {
  const draft = (values: Partial<SourceDraft>): SourceDraft => ({
    ...sourceDraftOf(undefined),
    ...values,
  });

  it("keeps the source as it was when the person leaves it", () => {
    const source = aFact().source;
    expect(sourceFromDraft(sourceDraftOf(source), source, NOW)).toBeNull();
    const vault = { ...source, kind: "VAULT" as const };
    expect(sourceDraftOf(vault).kind).toBe("AS_IS");
    expect(sourceFromDraft(sourceDraftOf(vault), vault, NOW)).toBeNull();
  });

  it("makes a web page, a page of a file, or a person's note", () => {
    expect(
      sourceFromDraft(
        draft({
          kind: "WEB",
          url: " https://fund.example/winners ",
          quote: "x",
        }),
        undefined,
        NOW,
      ),
    ).toEqual({
      kind: "WEB",
      url: "https://fund.example/winners",
      quote: "x",
      seenAt: NOW,
    });
    expect(
      sourceFromDraft(
        draft({ kind: "EVIDENCE", documentId: "ev-2", page: "4" }),
        aFact().source,
        NOW,
      ),
    ).toEqual({
      kind: "EVIDENCE",
      documentId: "ev-2",
      page: 4,
      quote: null,
      seenAt: NOW,
    });
    expect(
      sourceFromDraft(
        draft({ kind: "EVIDENCE", documentId: "ev-2" }),
        undefined,
        NOW,
      ),
    ).toMatchObject({ page: null });
    expect(
      sourceFromDraft(
        draft({ quote: " told by the director " }),
        aFact().source,
        NOW,
      ),
    ).toEqual({ kind: "PERSON", quote: "told by the director", seenAt: NOW });
    expect(sourceFromDraft(draft({ kind: "AS_IS" }), undefined, NOW)).toEqual({
      kind: "PERSON",
      quote: null,
      seenAt: NOW,
    });
  });

  it("says what a source still needs", () => {
    expect(sourceDraftProblem(draft({}))).toBeNull();
    expect(
      sourceDraftProblem(draft({ kind: "WEB", url: "fund" })),
    ).not.toBeNull();
    expect(
      sourceDraftProblem(draft({ kind: "WEB", url: "ftp://fund.example" })),
    ).not.toBeNull();
    expect(
      sourceDraftProblem(draft({ kind: "WEB", url: "https://fund.example" })),
    ).toBeNull();
    expect(sourceDraftProblem(draft({ kind: "EVIDENCE" }))).not.toBeNull();
    expect(
      sourceDraftProblem(
        draft({ kind: "EVIDENCE", documentId: "ev", page: "0" }),
      ),
    ).not.toBeNull();
    expect(
      sourceDraftProblem(
        draft({ kind: "EVIDENCE", documentId: "ev", page: "3" }),
      ),
    ).toBeNull();
  });
});

describe("a fact's value as people read it", () => {
  it("names a size, shows a day, and marks thousands and euros", () => {
    expect(formatFactValue({ key: "SIZE", value: "SMALL" })).toBe("Small");
    expect(formatFactValue({ key: "REGISTERED_ON", value: "2025-03-03" })).toBe(
      "3 Mar 2025",
    );
    expect(formatFactValue({ key: "EMPLOYEES", value: "1250" })).toBe("1,250");
    expect(formatFactValue({ key: "TURNOVER", value: "125000.4" })).toBe(
      "€125,000.40",
    );
    expect(formatFactValue({ key: "TAX_NUMBER", value: "123" })).toBe("123");
    expect(formatFactValue({ key: "TURNOVER", value: "about" })).toBe("about");
    expect(formatFactValue({ key: "REGISTERED_ON", value: "soon" })).toBe(
      "soon",
    );
  });
});

describe("evidence and names across companies", () => {
  it("finds evidence that belongs to no company", () => {
    const kept = makeEvidence("ev-1", "Kept", "2026-12-01T00:00:00.000Z");
    const loose = makeEvidence("ev-2", "Loose", "2026-12-02T00:00:00.000Z");
    const older = makeEvidence("ev-3", "Older", "2026-11-02T00:00:00.000Z");
    expect(
      evidenceOutsideCompanies(
        [{ evidence: [kept] }],
        [kept, older, loose],
      ).map((doc) => doc.header.id),
    ).toEqual(["ev-2", "ev-3"]);
  });

  it("tells when a company name is taken, whatever its case and spacing", () => {
    const companies = [{ displayName: "Alpha  Makers Ltd" }];
    expect(companyNameTaken(" alpha makers ltd ", companies)).toBe(true);
    expect(companyNameTaken("Alpha Makers", companies)).toBe(false);
  });
});

describe("how the last search for facts ended", () => {
  const at = "2026-12-17T10:00:00.000Z";
  it("says it in words, and nothing when it isn't known", () => {
    expect(factsOutcomeSentence(null)).toBeNull();
    expect(
      factsOutcomeSentence({ at, outcome: "FOUND", count: 1, reason: null })
        ?.text,
    ).toContain("found 1 fact");
    expect(
      factsOutcomeSentence({ at, outcome: "FOUND", count: 3, reason: null }),
    ).toMatchObject({
      tone: "green",
      text: expect.stringContaining("3 facts") as string,
    });
    expect(
      factsOutcomeSentence({
        at,
        outcome: "NOTHING_TO_READ",
        count: null,
        reason: null,
      }),
    ).toMatchObject({
      tone: "amber",
      text: expect.stringContaining("confidential") as string,
    });
    expect(
      factsOutcomeSentence({
        at,
        outcome: "NOTHING_FOUND",
        count: 0,
        reason: null,
      })?.tone,
    ).toBe("blue");
    expect(
      factsOutcomeSentence({
        at,
        outcome: "NOTHING_MISSING",
        count: null,
        reason: null,
      })?.text,
    ).toContain("every usual fact");
    expect(
      factsOutcomeSentence({
        at,
        outcome: "STOPPED",
        count: null,
        reason: "SPENDING_LIMIT",
      })?.text,
    ).toContain("spending limit");
    expect(
      factsOutcomeSentence({
        at,
        outcome: "STOPPED",
        count: null,
        reason: "NEW",
      })?.text,
    ).toContain("ended early");
    expect(
      factsOutcomeSentence({
        at,
        outcome: "STOPPED",
        count: null,
        reason: null,
      })?.text,
    ).toContain("ended early");
  });
});

describe("applicationsToRecheck", () => {
  const app = (id: string, companyId: string | null, stage: string) => ({
    header: { id },
    state: { global: { companyId, stage } },
  });

  it("names the company's applications still being decided or prepared", () => {
    expect(
      applicationsToRecheck(
        [
          app("a", "northwind", "CONSIDERING"),
          app("b", "northwind", "PREPARING"),
          app("c", "northwind", "SUBMITTED"),
          app("d", "other", "CONSIDERING"),
          app("e", null, "CONSIDERING"),
        ],
        "northwind",
      ),
    ).toEqual(["a", "b"]);
  });
});
