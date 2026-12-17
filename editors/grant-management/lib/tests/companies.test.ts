import { describe, expect, it } from "vitest";
import { GrantCompany } from "document-models/grant-company";
import { GrantEvidence } from "document-models/grant-evidence";
import {
  companyDisplayName,
  groupDriveCompanies,
  validateFactValue,
} from "../companies.js";
import type { DriveNodeLike } from "../companies.js";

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
