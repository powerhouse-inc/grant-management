import { describe, expect, it } from "vitest";
import { GrantEvidence } from "document-models/grant-evidence";
import {
  evidenceTitle,
  factSourceView,
  missingFactKeys,
} from "../companies.js";
import type { CompanyFact } from "../companies.js";
import { formatDayTime, requestState, todayHere } from "../dates.js";

function evidence(id: string, name: string) {
  const doc = GrantEvidence.utils.createDocument();
  doc.header.id = id;
  doc.header.name = name;
  return doc;
}

function source(values: Partial<CompanyFact["source"]>): CompanyFact["source"] {
  return {
    kind: "PERSON",
    documentId: null,
    fileId: null,
    url: null,
    page: null,
    quote: null,
    seenAt: "2026-12-01T10:00:00.000Z",
    ...values,
  };
}

describe("missing facts", () => {
  it("lists the keys without a fact, in any year, confirmed or not", () => {
    const missing = missingFactKeys([
      { key: "NAME" },
      { key: "TURNOVER" },
      { key: "OTHER" },
    ]);
    expect(missing).not.toContain("NAME");
    expect(missing).not.toContain("TURNOVER");
    expect(missing).toContain("TAX_NUMBER");
    // OTHER is named by its label, so it is never missing.
    expect(missing).not.toContain("OTHER");
    expect(missing).toHaveLength(14);
  });
});

describe("a fact's source", () => {
  it("names an evidence file by its title and can show its page", () => {
    const file = evidence("ev-1", "Register extract 2026");
    file.state.global.title = "Court register extract";
    const view = factSourceView(
      {
        source: source({
          kind: "EVIDENCE",
          documentId: "ev-1",
          page: 2,
          quote: " registered on 3 March 2025 ",
        }),
      },
      [file],
    );
    expect(view).toEqual({
      kind: "EVIDENCE",
      documentTitle: "Court register extract",
      documentId: null,
      page: 2,
      url: null,
      quote: "registered on 3 March 2025",
      seenAt: "2026-12-01T10:00:00.000Z",
      pageOf: "ev-1",
      foundByModel: true,
      editedByPerson: false,
    });
  });

  it("goes by who the fact says found it, and marks a model's value a person changed", () => {
    const cited = source({ kind: "EVIDENCE", documentId: "ev-1", page: 1 });
    expect(
      factSourceView({ source: cited, madeBy: "PERSON" }, []).foundByModel,
    ).toBe(false);
    expect(
      factSourceView({ source: cited, madeBy: "MODEL", edited: true }, []),
    ).toMatchObject({ foundByModel: true, editedByPerson: true });
    expect(
      factSourceView({ source: source({}), madeBy: "PERSON", edited: true }, [])
        .editedByPerson,
    ).toBe(false);
  });

  it("names a file of another company, from every file in the drive", () => {
    const other = evidence("ev-other", "Their extract");
    const view = factSourceView(
      { source: source({ kind: "EVIDENCE", documentId: "ev-other", page: 3 }) },
      [evidence("ev-1", "Ours"), other],
    );
    expect(view.documentTitle).toBe("Their extract");
    expect(view.pageOf).toBe("ev-other");
  });

  it("falls back to the document id for a file it can't find", () => {
    const view = factSourceView(
      { source: source({ kind: "EVIDENCE", documentId: "gone", page: 1 }) },
      [],
    );
    expect(view.documentTitle).toBeNull();
    expect(view.documentId).toBe("gone");
    // The server may still hold the page, so the page can still be asked for.
    expect(view.pageOf).toBe("gone");
  });

  it("shows no page for a vault note, or for evidence without a page", () => {
    expect(
      factSourceView(
        { source: source({ kind: "VAULT", documentId: "note-1", page: 1 }) },
        [],
      ),
    ).toMatchObject({ pageOf: null, documentId: "note-1", foundByModel: true });
    expect(
      factSourceView(
        { source: source({ kind: "EVIDENCE", documentId: "ev-1" }) },
        [evidence("ev-1", "Extract")],
      ).pageOf,
    ).toBeNull();
  });

  it("does not mark a person's own value as found by a model", () => {
    const view = factSourceView({ source: source({ quote: "  " }) }, []);
    expect(view.foundByModel).toBe(false);
    expect(view.quote).toBeNull();
  });

  it("names a file by its title, then its file name, then its document name", () => {
    const file = evidence("ev-1", "Personal file 3");
    expect(evidenceTitle(file)).toBe("Personal file 3");
    file.state.global.file = {
      ref: "attachment://v1:abc",
      name: "cv.pdf",
      mimeType: "application/pdf",
    };
    expect(evidenceTitle(file)).toBe("cv.pdf");
    file.state.global.title = " CV, lead developer ";
    expect(evidenceTitle(file)).toBe("CV, lead developer");
  });
});

describe("days and requests", () => {
  it("takes today from where we are, not from UTC", () => {
    // 23:30 UTC on the 17th is already the 18th in Ljubljana.
    expect(todayHere(new Date("2026-12-17T23:30:00.000Z"))).toBe("2026-12-18");
    expect(todayHere(new Date("2026-12-17T12:00:00.000Z"))).toBe("2026-12-17");
    expect(
      todayHere(new Date("2026-12-17T23:30:00.000Z"), "America/Los_Angeles"),
    ).toBe("2026-12-17");
  });

  it("writes an instant as a day and a time where we are", () => {
    expect(formatDayTime("2026-11-01T05:02:00.000Z")).toBe("1 Nov 2026, 06:02");
    expect(formatDayTime("2026-07-01T22:30:00.000Z")).toBe("2 Jul 2026, 00:30");
    expect(formatDayTime(null)).toBe("");
    expect(formatDayTime("not a time")).toBe("");
  });

  it("calls a request late after an hour, as the Now list does", () => {
    const now = Date.parse("2026-12-17T10:00:00.000Z");
    expect(requestState(null, now)).toBe("NONE");
    expect(requestState("not a time", now)).toBe("NONE");
    expect(requestState("2026-12-17T09:30:00.000Z", now)).toBe("WAITING");
    expect(requestState("2026-12-17T09:00:00.000Z", now)).toBe("WAITING");
    expect(requestState("2026-12-17T08:59:59.999Z", now)).toBe("LATE");
  });
});
