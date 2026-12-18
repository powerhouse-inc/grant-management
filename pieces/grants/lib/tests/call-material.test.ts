import { describe, expect, it } from "vitest";
import {
  READING_MOST,
  READING_PARTS_MOST,
  leftOutAfter,
  planReading,
  type FileToRead,
  type PartFile,
} from "../call-material.js";

/** A file of `count` pages of `size` characters each. */
const file = (
  id: string,
  url: string | null,
  count: number,
  size = 900,
  name = id,
): FileToRead => ({
  id,
  name,
  url,
  pages: Array.from({ length: count }, (_, n) =>
    `${id} stran ${n + 1} `.padEnd(size, "č"),
  ),
});

const CALL_URL = "https://www.harbour-agency.example/razpisi/zeleni-pristan";
const OWN = "https://harbour-agency.example/f";

/** Each part as its files' ids, first page and page count. */
const shape = (parts: PartFile[][]) =>
  parts.map((part) =>
    part.map((each) => [each.id, each.firstPage, each.pages.length]),
  );

/** What a part costs: each page's text and its marks. */
const sizeOf = (part: PartFile[]) =>
  part.reduce(
    (sum, each) =>
      sum + each.pages.reduce((all, page) => all + page.length + 100, 0),
    0,
  );

describe("planReading", () => {
  it("sends every file whole in one part when they fit", () => {
    const files = [
      file("page", CALL_URL, 3),
      file("form", `${OWN}/obrazec-1.docx`, 2),
    ];
    const plan = planReading(files, CALL_URL);
    expect(shape(plan.parts)).toStrictEqual([
      [
        ["page", 1, 3],
        ["form", 1, 2],
      ],
    ]);
    expect(plan.parts[0][0].pages).toStrictEqual(files[0].pages);
    expect(plan.leftOut).toStrictEqual([]);
  });

  it("reads the page and the call's own explanations first, then forms and sheets, then model contracts and other sites", () => {
    const files = [
      file("strategy", "https://ministry.example/strategija.pdf", 1),
      file(
        "contract",
        `${OWN}/11_vzorec_pogodbe.docx`,
        1,
        900,
        "Vzorec pogodbe",
      ),
      file("sheet", `${OWN}/03_financni_nacrt.xlsx`, 1),
      file("form", `${OWN}/02_obrazec_2.docx`, 1, 900, "Obrazec 2"),
      file(
        "explanations",
        `${OWN}/0.1_Pojasnila_JR.docx`,
        4,
        900,
        "Pojasnila k razpisu",
      ),
      file("faraway-guide", "https://elsewhere.example/leitfaden.pdf", 1),
      file("faraway-contract", "https://elsewhere.example/vertrag.pdf", 1),
      file("faraway-form", "https://elsewhere.example/annex.pdf", 1),
      file("page", CALL_URL, 2),
      file("upload", null, 1),
      file("guidelines", `${OWN}/Guidelines_for_applicants.pdf`, 9),
    ];
    const plan = planReading(files, CALL_URL);
    expect(plan.parts[0].map((each) => each.id)).toStrictEqual([
      // A person's file and the call's page, the shorter first.
      "upload",
      "page",
      // The call's own explanations and guidelines, in any language.
      "explanations",
      "guidelines",
      // Forms and sheets on the call's site.
      "sheet",
      "form",
      // Model contracts on the call's site.
      "contract",
      // Documents from other sites: guides, then the rest, contracts last.
      "faraway-guide",
      "strategy",
      "faraway-form",
      "faraway-contract",
    ]);
  });

  it("reads a call too long for one ask in parts, each within the budget, with the pages numbered as in the file", () => {
    // Each page costs 1,000 with its marks, so a part of 5,000 holds five pages.
    const files = [
      file("page", CALL_URL, 3),
      file("guide", `${OWN}/navodila.pdf`, 6),
      file("form", `${OWN}/obrazec.docx`, 2),
    ];
    const plan = planReading(files, CALL_URL, { most: 5_000 });
    expect(shape(plan.parts)).toStrictEqual([
      [
        ["page", 1, 3],
        ["guide", 1, 2],
      ],
      [
        ["guide", 3, 4],
        ["form", 1, 1],
      ],
      [["form", 2, 1]],
    ]);
    for (const part of plan.parts) {
      expect(sizeOf(part)).toBeLessThanOrEqual(5_000);
    }
    // The second part carries the guide's own third page.
    expect(plan.parts[1][0].pages[0]).toBe(files[1].pages[2]);
    expect(plan.leftOut).toStrictEqual([]);
  });

  it("stops at the most parts a reading may ask, and leaves out only what didn't fit", () => {
    const files = [
      file("page", CALL_URL, 2),
      file("guide", `${OWN}/navodila.pdf`, 3),
      file("contract", `${OWN}/pogodba.docx`, 8),
      file("note", "https://elsewhere.example/note.pdf", 1, 400),
    ];
    const plan = planReading(files, CALL_URL, { most: 4_500, parts: 2 });
    expect(plan.parts).toHaveLength(2);
    // The second part fills up with the contract's first pages, and then
    // with the short note that still fits after the contract is cut.
    expect(shape(plan.parts)).toStrictEqual([
      [
        ["page", 1, 2],
        ["guide", 1, 2],
      ],
      [
        ["guide", 3, 1],
        ["contract", 1, 3],
        ["note", 1, 1],
      ],
    ]);
    expect(plan.leftOut).toStrictEqual([{ fileId: "contract", pagesRead: 3 }]);
  });

  it("asks at most READING_PARTS_MOST parts of READING_MOST characters", () => {
    const pages = Math.ceil((READING_MOST * (READING_PARTS_MOST + 1)) / 5_100);
    const huge = file("page", CALL_URL, pages, 5_000);
    const plan = planReading([huge], CALL_URL);
    expect(plan.parts).toHaveLength(READING_PARTS_MOST);
    for (const part of plan.parts) {
      expect(sizeOf(part)).toBeLessThanOrEqual(READING_MOST);
    }
    const read = plan.parts
      .flat()
      .reduce((sum, each) => sum + each.pages.length, 0);
    expect(plan.leftOut).toStrictEqual([{ fileId: "page", pagesRead: read }]);
    expect(read).toBeGreaterThan(pages * 0.8);
  });

  it("leaves out a page longer than a whole part, with the rest of its file, and counts empty scanned pages", () => {
    const odd: FileToRead = {
      id: "odd",
      name: "odd",
      url: `${OWN}/a.pdf`,
      pages: ["short", "x".repeat(6_000), "after"],
    };
    const scan: FileToRead = {
      id: "scan",
      name: "scan",
      url: null,
      pages: ["", "", "Podpis"],
    };
    const plan = planReading([odd, scan], `${CALL_URL}/#vsebina`, {
      most: 5_000,
    });
    expect(shape(plan.parts)).toStrictEqual([
      [
        ["scan", 1, 3],
        ["odd", 1, 1],
      ],
    ]);
    expect(plan.leftOut).toStrictEqual([{ fileId: "odd", pagesRead: 1 }]);
  });

  it("goes by the first file's site when the call has no address", () => {
    const files = [
      file("page", "https://harbour-agency.example/razpis", 1),
      file("far", "https://elsewhere.example/a.pdf", 2),
      file("near", "https://harbour-agency.example/b.pdf", 3),
    ];
    const plan = planReading(files, null, { most: 4_000, parts: 1 });
    expect(plan.leftOut).toStrictEqual([{ fileId: "far", pagesRead: 0 }]);
  });

  it("goes by the file's address when one isn't a web address", () => {
    const plan = planReading(
      [file("odd", "not a link", 1), file("page", "also not a link", 1)],
      "nor this",
      { most: 1_000, parts: 1 },
    );
    expect(plan.parts.flat().map((each) => each.id)).toStrictEqual(["odd"]);
  });
});

describe("leftOutAfter", () => {
  it("counts only the first pages read in a row, when a part in the middle wasn't read", () => {
    const files = [
      file("page", CALL_URL, 2),
      file("guide", `${OWN}/navodila.pdf`, 7),
      file("form", `${OWN}/obrazec.docx`, 1),
    ];
    const plan = planReading(files, CALL_URL, { most: 3_000 });
    // page 1-2 + guide 1 | guide 2-4 | guide 5-7 | form
    expect(plan.parts).toHaveLength(4);
    expect(leftOutAfter(files, plan.parts, [true, false, true, true])).toEqual([
      { fileId: "guide", pagesRead: 1 },
    ]);
    expect(leftOutAfter(files, plan.parts, [true, true, true, false])).toEqual([
      { fileId: "form", pagesRead: 0 },
    ]);
    expect(leftOutAfter(files, plan.parts, [false, true, true, true])).toEqual([
      { fileId: "page", pagesRead: 0 },
      { fileId: "guide", pagesRead: 0 },
    ]);
  });
});
