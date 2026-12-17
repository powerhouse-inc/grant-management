import { describe, expect, it } from "vitest";
import { quoteIsOnPage } from "../../rules/quote-is-on-page.js";
import { PROBLEMS, readFileText } from "../index.js";
import { numberFormat, readXlsx } from "../read-xlsx.js";
import { makeXlsx } from "./fixtures.js";

const read = (bytes: Uint8Array) => readFileText(bytes, { name: "plan.xlsx" });

/** Cell styles 0 to 9, by the number format each uses. */
const styles = `<numFmts count="6"><numFmt numFmtId="164" formatCode="d. m. yyyy"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode='#,##0.00 "EUR";[Red]-#,##0.00'/><numFmt numFmtId="167" formatCode="0.00E+00"/><numFmt numFmtId="168" formatCode="d. m. yyyy h:mm"/><numFmt numFmtId="169"/></numFmts><cellStyleXfs count="1"><xf numFmtId="14"/></cellStyleXfs><cellXfs count="10"><xf numFmtId="0"/><xf numFmtId="4"/><xf numFmtId="164"/><xf numFmtId="165"/><xf numFmtId="14"/><xf numFmtId="166"/><xf numFmtId="167"/><xf numFmtId="1"/><xf/><xf numFmtId="168"/><xf numFmtId="169"/></cellXfs>`;

describe("readFileText on an XLSX", () => {
  const shared = [
    "<si><r><t>Stro</t></r><r><t>šek</t></r><rPh><t>phonetic</t></rPh><phoneticPr/></si>",
    "<si><t>Znesek</t></si>",
    '<si><t xml:space="preserve">Fund for\nHarbours\t2026 </t></si>',
  ];
  const plan = [
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>',
    '<row r="2"><c r="A2" t="inlineStr"><is><r><t>Sta</t></r><r><t>ff</t></r></is></c><c r="C2" s="1"><v>12500.5</v></c></row>',
    '<row r="3"><c r="A3" t="str"><f>"To"&amp;"tal"</f><v>Total</v></c><c r="C3" s="1"><f>SUM(C2:C2)</f><v>12500.499999999998</v></c></row>',
    '<row r="4"><c r="A4" t="b"><v>1</v></c><c r="B4" t="b"><v>0</v></c><c r="C4" t="e"><v>#DIV/0!</v></c></row>',
    '<row r="5"><c r="A5" s="2"><v>46327</v></c><c r="B5" s="3"><v>0.3</v></c><c r="C5"><v>0.30000000000000004</v></c></row>',
    '<row r="6"><c r="A6" s="1"/><c r="B6" t="s"><v></v></c></row>',
    '<row><c><v>7</v></c><c t="d"><v>2026-11-01T00:00:00Z</v></c><c t="s"><v>2</v></c></row>',
    '<row r="9"><c r="AB9" t="s"><v>99</v></c><c r="AC9" t="n"><v>42</v></c></row>',
  ].join("");

  it("gives one page per sheet, starting with its name, rows as lines and cells apart by tabs", async () => {
    const xlsx = makeXlsx(
      [
        { name: "Finančni načrt", rows: plan },
        {
          name: "Lookups",
          rows: "<row><c><v>999</v></c></row>",
          state: "hidden",
        },
        { name: "Notes", rows: "" },
      ],
      { shared, styles },
    );
    const file = await read(xlsx);
    expect(file).toStrictEqual({
      kind: "XLSX",
      pages: [
        [
          "Finančni načrt",
          "Strošek\t\tZnesek",
          "Staff\t\t12500.50",
          "Total\t\t12500.50",
          "TRUE\tFALSE\t#DIV/0!",
          "2026-11-01\t30.0%\t0.3",
          "7\t2026-11-01T00:00:00Z\tFund for Harbours 2026",
          "\t\t\t42",
        ].join("\n"),
        "Notes",
      ],
      problem: null,
    });
    expect(quoteIsOnPage("Strošek", 1, file.pages)).toBe(true);
    expect(quoteIsOnPage("fund for harbours 2026", 1, file.pages)).toBe(true);
    expect(quoteIsOnPage("Finančni načrt", 2, file.pages)).toBe(false);
  });

  it("shows numbers the way their format does, and dates as dates", async () => {
    const cell = (style: number, value: string) =>
      `<row><c s="${style}"><v>${value}</v></c></row>`;
    const rows = [
      cell(0, "1234.5"),
      cell(1, "1.005"),
      cell(1, "-1234.565"),
      cell(1, "-0.001"),
      cell(3, "0.07"),
      cell(4, "46327"),
      cell(5, "699.985"),
      cell(6, "1234.5"),
      cell(7, "2.5"),
      cell(8, "3.25"),
      cell(9, "46327.5"),
      cell(9, "0.25"),
      cell(2, "46327.25"),
      cell(10, "8"),
      cell(42, "9"),
      cell(1, "1e21"),
      cell(1, "not a number"),
      cell(2, "1e300"),
    ].join("");
    const file = await read(makeXlsx([{ name: "S", rows }], { styles }));
    expect(file.pages[0].split("\n").slice(1)).toStrictEqual([
      "1234.5",
      "1.01",
      "-1234.57",
      "0.00",
      "7.0%",
      "2026-11-01",
      "699.99",
      "1234.5",
      "3",
      "3.25",
      "2026-11-01 12:00:00",
      "06:00:00",
      "2026-11-01 06:00:00",
      "8",
      "9",
      "1e+21",
      "not a number",
      "1e+300",
    ]);
  });

  it("counts days from 1904 when the workbook says so", async () => {
    const rows = '<row><c s="2"><v>366</v></c></row>';
    const file = await read(
      makeXlsx([{ name: "Mac", rows }], { styles, date1904: true }),
    );
    expect(file.pages).toStrictEqual(["Mac\n1905-01-01"]);
  });

  it("reads a workbook without styles, shared strings or a list of its sheets' files", async () => {
    const rows =
      '<row><c r="B2" s="3"><v>0.5</v></c><c r="C2" t="s"><v>0</v></c><c r="D2" t="inlineStr"><is><t>inline</t></is></c></row>';
    const xlsx = makeXlsx(
      [
        { name: "Only", rows },
        { name: "Lost", rows },
      ],
      {
        parts: {
          "xl/_rels/workbook.xml.rels": null,
          "xl/sharedStrings.xml": null,
          "xl/worksheets/sheet2.xml": null,
          "xl/media/picture.xml": "<sheetData/>",
        },
      },
    );
    expect((await read(xlsx)).pages).toStrictEqual([
      "Only\n0.5\tinline",
      "Lost",
    ]);
  });

  it("finds a sheet by the path the workbook gives, whatever its letter case", async () => {
    const xlsx = makeXlsx([{ name: "Moved", rows: "" }], {
      parts: {
        "xl/_rels/workbook.xml.rels":
          '<Relationships><Relationship Id="rId1" Target="/xl/worksheets/Data.xml"/><Relationship/></Relationships>',
        "xl/worksheets/sheet1.xml": null,
        "xl/worksheets/Data.xml":
          "<worksheet><sheetData><row><c><v>5</v></c></row></sheetData></worksheet>",
        "xl/SharedStrings.xml": "<sst/>",
      },
    });
    expect((await read(xlsx)).pages).toStrictEqual(["Moved\n5"]);
  });

  it("says so when no sheet holds a value", async () => {
    const empty = makeXlsx([
      { name: "Empty", rows: '<row r="1"><c r="A1" s="1"/></row>' },
    ]);
    expect(await read(empty)).toStrictEqual({
      kind: "XLSX",
      pages: [],
      problem: PROBLEMS.xlsxNoValues,
    });
    const broken = makeXlsx([], {
      parts: {
        "xl/workbook.xml": "<workbook/>",
        "xl/_rels/workbook.xml.rels": "<nothing/>",
        "xl/styles.xml": "<styleSheet/>",
      },
    });
    expect((await read(broken)).problem).toBe(PROBLEMS.xlsxNoValues);
  });
});

describe("readXlsx on odd workbooks", () => {
  it("knows every built-in date format", async () => {
    const dates =
      '<cellXfs><xf numFmtId="22"/><xf numFmtId="30"/><xf numFmtId="46"/><xf numFmtId="55"/><xf numFmtId="49"/><xf numFmtId="23"/></cellXfs>';
    const rows = [0, 1, 2, 3, 4, 5]
      .map((style) => `<row><c s="${style}"><v>46327</v></c></row>`)
      .join("");
    const file = await read(makeXlsx([{ name: "D", rows }], { styles: dates }));
    expect(file.pages[0].split("\n").slice(1)).toStrictEqual([
      "2026-11-01",
      "2026-11-01",
      "2026-11-01",
      "2026-11-01",
      "46327",
      "46327",
    ]);
  });

  it("reads a sheet the workbook gives no name and no id", async () => {
    const xlsx = makeXlsx(
      [{ name: "ignored", rows: "<row><c><v>5</v></c></row>" }],
      {
        parts: {
          "xl/workbook.xml": "<workbook><sheets><sheet/></sheets></workbook>",
        },
      },
    );
    expect((await read(xlsx)).pages).toStrictEqual(["5"]);
  });

  it("says so when it is handed no workbook at all", () => {
    expect(readXlsx([])).toStrictEqual({
      kind: "XLSX",
      pages: [],
      problem: PROBLEMS.xlsxNoValues,
    });
  });
});

describe("numberFormat", () => {
  const stored = { date: false, decimals: null, percent: false };

  it("counts the decimals a format shows", () => {
    expect(numberFormat("0")).toStrictEqual({ ...stored, decimals: 0 });
    expect(numberFormat("#,##0.00")).toStrictEqual({ ...stored, decimals: 2 });
    expect(numberFormat('#,##0.0## "kos"')).toStrictEqual({
      ...stored,
      decimals: 3,
    });
    expect(numberFormat("0.")).toStrictEqual({ ...stored, decimals: 0 });
    expect(numberFormat("0.00%")).toStrictEqual({
      ...stored,
      decimals: 2,
      percent: true,
    });
    expect(numberFormat("_-* #,##0.00\\ [$EUR]_-;-* #,##0.00")).toStrictEqual({
      ...stored,
      decimals: 2,
    });
  });

  it("knows a date from a number", () => {
    expect(numberFormat("dd.mm.yyyy").date).toBe(true);
    expect(numberFormat("[$-424]d. mmmm yyyy").date).toBe(true);
    expect(numberFormat("h:mm AM/PM").date).toBe(true);
    expect(numberFormat('0 "days"').date).toBe(false);
  });

  it("leaves a number as stored when the format isn't a plain count of decimals", () => {
    expect(numberFormat("General")).toStrictEqual(stored);
    expect(numberFormat("@")).toStrictEqual(stored);
    expect(numberFormat("0.00E+00")).toStrictEqual(stored);
    expect(numberFormat("# ?/?")).toStrictEqual(stored);
    expect(numberFormat("")).toStrictEqual(stored);
  });
});
