import { describe, expect, it } from "vitest";
import {
  arrangeFacts,
  companyCounts,
  fileNeedsLook,
  filesNeedingLookFirst,
} from "../company-view.js";
import type { CompanyFact } from "../companies.js";

type Fact = Pick<CompanyFact, "key" | "year" | "confirmedBy"> & { id: string };

function fact(
  id: string,
  key: CompanyFact["key"],
  confirmed: boolean,
  year: number | null = null,
): Fact {
  return { id, key, year, confirmedBy: confirmed ? "0xperson" : null };
}

const TODAY = "2027-03-01";

/** A file whose expiry date a person set, so it is no proposed detail. */
function until(validUntil: string | null) {
  return { validUntil, setByPerson: ["validUntil"] };
}

describe("arrangeFacts", () => {
  it("lifts the unconfirmed facts out, in register order", () => {
    const arranged = arrangeFacts([
      fact("a", "TURNOVER", false, 2025),
      fact("b", "NAME", true),
      fact("c", "COUNTRY", false),
      fact("d", "OTHER", false),
    ]);
    expect(arranged.toConfirm.map((each) => each.id)).toEqual(["c", "a", "d"]);
    expect(arranged.groups).toEqual([
      { group: "IDENTITY", facts: [fact("b", "NAME", true)] },
    ]);
  });

  it("groups confirmed facts, keeps key order and puts the latest year first", () => {
    const arranged = arrangeFacts([
      fact("t24", "TURNOVER", true, 2024),
      fact("tax", "TAX_NUMBER", true),
      fact("t25", "TURNOVER", true, 2025),
      fact("name", "NAME", true),
      fact("emp", "EMPLOYEES", true, 2025),
      fact("other", "OTHER", true),
      fact("bal", "BALANCE_SHEET_TOTAL", true, 2025),
    ]);
    expect(
      arranged.groups.map(({ group, facts }) => [
        group,
        facts.map((each) => each.id),
      ]),
    ).toEqual([
      ["IDENTITY", ["name", "tax"]],
      ["SIZE", ["emp"]],
      ["MONEY", ["t25", "t24", "bal"]],
      ["OTHER", ["other"]],
    ]);
    expect(arranged.toConfirm).toEqual([]);
  });

  it("gives nothing for no facts", () => {
    expect(arrangeFacts([])).toEqual({ toConfirm: [], groups: [] });
  });
});

describe("fileNeedsLook", () => {
  it("flags expired and soon-expiring files", () => {
    expect(fileNeedsLook(until("2027-02-01"), TODAY)).toBe(true);
    expect(fileNeedsLook(until("2027-03-10"), TODAY)).toBe(true);
    expect(fileNeedsLook(until("2028-03-10"), TODAY)).toBe(false);
    expect(fileNeedsLook(until(null), TODAY)).toBe(false);
  });

  it("flags details AI proposed until a person set them", () => {
    expect(fileNeedsLook({ issuer: "Tax Authority" }, TODAY)).toBe(true);
    expect(
      fileNeedsLook(
        { issuer: "Tax Authority", setByPerson: ["issuer"] },
        TODAY,
      ),
    ).toBe(false);
  });
});

describe("filesNeedingLookFirst", () => {
  it("puts files needing a look first and keeps each half's order", () => {
    const files = [
      { id: "ok1", ...until(null) },
      { id: "old", ...until("2026-01-01") },
      { id: "ok2", ...until("2030-01-01") },
      { id: "soon", ...until("2027-03-05") },
    ];
    expect(
      filesNeedingLookFirst(files, (each) => each, TODAY).map(
        (each) => each.id,
      ),
    ).toEqual(["old", "soon", "ok1", "ok2"]);
  });
});

describe("companyCounts", () => {
  it("counts confirmed, waiting, missing and files to check", () => {
    const counts = companyCounts(
      [fact("a", "NAME", true), fact("b", "TAX_NUMBER", false)],
      [until("2026-12-01"), until(null)],
      TODAY,
    );
    expect(counts).toEqual({
      facts: 2,
      confirmed: 1,
      toConfirm: 1,
      missing: 14,
      filesToCheck: 1,
    });
  });
});
