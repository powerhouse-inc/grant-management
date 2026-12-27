import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { quoteIsOnPage } from "../../rules/quote-is-on-page.js";
import { PROBLEMS, pagesWithoutText, readFileText } from "../index.js";
import { PAGE_MOST } from "../split-pages.js";
import type { FileHint } from "../index.js";
import {
  makeDocx,
  makePdf,
  makeXlsx,
  pdfLines,
  pdfTable,
  utf8,
  wp,
  wpart,
  wtbl,
} from "./fixtures.js";

const unread = (kind: string, problem: string) => ({
  kind,
  pages: [],
  problem,
});

describe("readFileText on a PDF", () => {
  const call = makePdf([
    `${pdfLines([
      "Javni razpis",
      "Prijavitelj mora biti mikro ali malo podjetje,",
      "ki je bilo registri-",
      "rano pravočasno. Višina sredstev: življenjepis",
    ])} ${pdfTable([
      ["Staff", "3", "12.500,00"],
      ["Total", "", "12.500,00"],
    ])}`,
    pdfLines([
      "The applicant must be a start-",
      "up with a strong European dimension.",
    ]),
  ]);

  it("gives one string per page, in reading order, with table cells apart", async () => {
    expect(await readFileText(call, { name: "call.pdf" })).toStrictEqual({
      kind: "PDF",
      pages: [
        "Javni razpis\nPrijavitelj mora biti mikro ali malo podjetje,\nki je bilo registri-\nrano pravočasno. Višina sredstev: življenjepis\nStaff\t3\t12.500,00\nTotal\t12.500,00",
        "The applicant must be a start-\nup with a strong European dimension.",
      ],
      problem: null,
    });
  });

  it("gives text the quote check works on: line breaks, hyphens, č š ž, the wrong page", async () => {
    const { pages } = await readFileText(call, { name: "call.pdf" });
    expect(quoteIsOnPage("mikro ali malo podjetje, ki je bilo", 1, pages)).toBe(
      true,
    );
    expect(quoteIsOnPage("ki je bilo registrirano pravočasno", 1, pages)).toBe(
      true,
    );
    expect(quoteIsOnPage("Višina sredstev: življenjepis", 1, pages)).toBe(true);
    expect(quoteIsOnPage("registrirano pravocasno", 1, pages)).toBe(false);
    expect(quoteIsOnPage("must be a start-up with", 2, pages)).toBe(true);
    expect(quoteIsOnPage("must be a start-up with", 1, pages)).toBe(false);
  });

  it("leaves the caller's bytes usable, and goes by the bytes when the name is wrong", async () => {
    const first = await readFileText(call, { name: "download.php?id=7" });
    const second = await readFileText(call, {
      name: "call.doc",
      mimeType: "application/msword",
    });
    expect(first.kind).toBe("PDF");
    expect(second).toStrictEqual(first);
    expect(first.pages).toHaveLength(2);
  });

  it("adds what was typed into form fields to the field's page", async () => {
    const form = makePdf(
      [pdfLines(["Application form"]), pdfLines(["Project summary:"])],
      {
        fields: [
          { name: "summary", value: "We build harbour sensors.", page: 2 },
          { name: "cost", value: "12.500,00", page: 2 },
          { name: "empty", value: "", page: 1 },
          { name: "nowhere", value: "On no page", page: 0 },
        ],
      },
    );
    expect(
      (await readFileText(form, { name: "form.pdf" })).pages,
    ).toStrictEqual([
      // A field that sits on no page is put on the first one, so its text isn't lost.
      "Application form\nOn no page",
      "Project summary:\nWe build harbour sensors.\n12.500,00",
    ]);
  });

  it("says a scan without text needs a person", async () => {
    const scan = makePdf(["0 0 612 792 re f", "10 10 100 100 re f"]);
    expect(await readFileText(scan, { name: "scan.pdf" })).toStrictEqual(
      unread("PDF", PROBLEMS.pdfScan),
    );
    expect(PROBLEMS.pdfScan).toContain("by hand");
  });

  it("keeps a scanned page among typed ones as an empty page, so page numbers hold", async () => {
    const mixed = makePdf([
      pdfLines(["Typed page"]),
      "0 0 612 792 re f",
      pdfLines(["Typed again"]),
    ]);
    const file = await readFileText(mixed, { name: "mixed.pdf" });
    expect(file.pages).toStrictEqual(["Typed page", "", "Typed again"]);
    expect(file.problem).toBeNull();
    expect(pagesWithoutText(file)).toStrictEqual([2]);
  });

  it("says so when a PDF is locked, damaged or cut short", async () => {
    const locked = makePdf([pdfLines(["Secret"])], { locked: true });
    expect(await readFileText(locked, { name: "locked.pdf" })).toStrictEqual(
      unread("PDF", PROBLEMS.pdfLocked),
    );
    const garbage = utf8("%PDF-1.4\nthis is not a pdf at all");
    expect(await readFileText(garbage, { name: "broken.pdf" })).toStrictEqual(
      unread("PDF", PROBLEMS.pdfDamaged),
    );
    expect(
      await readFileText(utf8("just some words"), { name: "named.pdf" }),
    ).toStrictEqual(unread("PDF", PROBLEMS.pdfDamaged));
    // The page list names a second page that isn't in the file.
    const short = strToU8(
      new TextDecoder("latin1")
        .decode(makePdf([pdfLines(["First page"]), pdfLines(["Lost page"])]))
        .replace("/Kids [4 0 R 6 0 R]", "/Kids [4 0 R 9 0 R]"),
      true,
    );
    expect(await readFileText(short, { name: "short.pdf" })).toStrictEqual(
      unread("PDF", PROBLEMS.pdfDamaged),
    );
    expect(await readFileText(makePdf([]), { name: "none.pdf" })).toStrictEqual(
      unread("PDF", PROBLEMS.pdfDamaged),
    );
  });
});

describe("readFileText on a DOCX", () => {
  const body = [
    wp("Predstavitev projekta: pravočasno, Višina, življenjepis"),
    "<w:p><w:r><w:t>We build harbour sensors that re</w:t></w:r><w:r><w:t>port</w:t><w:tab/><w:t>hourly, non</w:t><w:noBreakHyphen/><w:t>stop and with</w:t><w:softHyphen/><w:t>out pause</w:t><w:br/><w:t>second line</w:t><w:cr/><w:t>third line</w:t></w:r></w:p>",
    wtbl([
      ["Cost", "Amount"],
      ["Staff", "12.500,00"],
      ["Total", ""],
    ]),
    "<w:p><w:del><w:r><w:delText>deleted words</w:delText></w:r></w:del><w:ins><w:r><w:t>inserted words</w:t></w:r></w:ins></w:p>",
    '<w:p><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> FORMTEXT </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>typed answer</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>',
    `<w:sdt><w:sdtPr><w:showingPlcHdr/></w:sdtPr><w:sdtContent>${wp("Click here to enter text.")}</w:sdtContent></w:sdt>`,
    `<w:sdt><w:sdtPr><w:alias w:val="Answer"/></w:sdtPr><w:sdtContent>${wp("Filled control")}</w:sdtContent></w:sdt>`,
    `<w:sdt><w:sdtContent>${wp("Bare control")}</w:sdtContent></w:sdt>`,
    `<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><w:txbxContent>${wp("In a text box")}</w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict><w:txbxContent>${wp("In a text box")}</w:txbxContent></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>`,
    wp("Research &amp; development &lt;2026&gt; &#268;as &#x161;e te&#x10D;e"),
  ].join("");

  it("gives paragraphs as lines and table rows as tab-separated lines, in one page", async () => {
    const file = await readFileText(makeDocx(body), { name: "form.docx" });
    expect(file).toStrictEqual({
      kind: "DOCX",
      pages: [
        [
          "Predstavitev projekta: pravočasno, Višina, življenjepis",
          "We build harbour sensors that report\thourly, non-stop and without pause",
          "second line",
          "third line",
          "Cost\tAmount",
          "Staff\t12.500,00",
          "Total",
          "inserted words",
          "typed answer",
          "Filled control",
          "Bare control",
          "In a text box",
          "",
          "Research & development <2026> Čas še teče",
        ].join("\n"),
      ],
      problem: null,
    });
    expect(
      quoteIsOnPage("harbour sensors that report hourly", 1, file.pages),
    ).toBe(true);
  });

  it("adds footnotes, endnotes, headers and footers after the body, and skips other parts", async () => {
    const docx = makeDocx(wp("Body text"), {
      "word/footer1.xml": wpart("ftr", wp("Footer: page 1")),
      "word/header2.xml": wpart("hdr", wp("Second header")),
      "word/header1.xml": wpart("hdr", wp("Header: Fund for Harbours")),
      "word/endnotes.xml": wpart(
        "endnotes",
        `<w:endnote>${wp("An endnote")}</w:endnote>`,
      ),
      "word/footnotes.xml": wpart(
        "footnotes",
        `<w:footnote w:type="separator"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote>${wp("A footnote")}</w:footnote>`,
      ),
      "word/settings.xml": wpart("settings", wp("Never shown")),
      "word/media/note.xml": wpart("document", wp("Never shown")),
    });
    expect(
      (await readFileText(docx, { name: "form.docx" })).pages,
    ).toStrictEqual([
      "Body text\n\nA footnote\n\nAn endnote\n\nHeader: Fund for Harbours\n\nSecond header\n\nFooter: page 1",
    ]);
  });

  it("reads a DOCX that is named .doc or has no name to go by", async () => {
    const docx = makeDocx(wp("Named wrongly"));
    for (const hint of [
      { name: "form.doc" },
      { name: "download", mimeType: "application/octet-stream" },
      { name: "sheet.xlsx" },
    ]) {
      expect(await readFileText(docx, hint)).toStrictEqual({
        kind: "DOCX",
        pages: ["Named wrongly"],
        problem: null,
      });
    }
  });

  it("says so when a Word file has no text", async () => {
    const pictures = makeDocx("<w:p><w:r><w:drawing/></w:r></w:p>");
    expect(await readFileText(pictures, { name: "scan.docx" })).toStrictEqual(
      unread("DOCX", PROBLEMS.docxNoText),
    );
  });
});

describe("readFileText on files it can't read", () => {
  const oldOffice = new Uint8Array([
    0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0,
  ]);

  it("asks for a DOCX or PDF copy of an old .doc file", async () => {
    const asked = unread("DOC", PROBLEMS.oldDoc);
    expect(await readFileText(oldOffice, { name: "Form.DOC" })).toStrictEqual(
      asked,
    );
    expect(
      await readFileText(oldOffice, {
        name: "download",
        mimeType: "application/msword",
      }),
    ).toStrictEqual(asked);
    // Some old .doc files are RTF or HTML inside. They get the same answer.
    expect(
      await readFileText(utf8("{\\rtf1 words}"), { name: "form.doc" }),
    ).toStrictEqual(asked);
    expect(PROBLEMS.oldDoc).toMatch(/DOCX or PDF copy/);
  });

  it("asks for a newer copy of other old Office files", async () => {
    expect(await readFileText(oldOffice, { name: "plan.xls" })).toStrictEqual(
      unread("UNKNOWN", PROBLEMS.oldXls),
    );
    expect(
      await readFileText(oldOffice, {
        name: "plan",
        mimeType: "application/vnd.ms-excel",
      }),
    ).toStrictEqual(unread("UNKNOWN", PROBLEMS.oldXls));
    expect(await readFileText(oldOffice, { name: "slides.ppt" })).toStrictEqual(
      unread("UNKNOWN", PROBLEMS.oldOffice),
    );
  });

  it("says an empty file is empty, whatever its kind", async () => {
    const empty = new Uint8Array(0);
    expect(await readFileText(empty, { name: "call.pdf" })).toStrictEqual(
      unread("PDF", PROBLEMS.empty),
    );
    expect(await readFileText(empty, { name: "form.docx" })).toStrictEqual(
      unread("DOCX", PROBLEMS.empty),
    );
    expect(await readFileText(empty, { name: "" })).toStrictEqual(
      unread("UNKNOWN", PROBLEMS.empty),
    );
  });

  it("says a corrupt zip is damaged", async () => {
    const good = makeDocx(wp("Whole"));
    const cut = good.slice(0, good.length - 40);
    expect(await readFileText(cut, { name: "form.docx" })).toStrictEqual(
      unread("DOCX", PROBLEMS.zipDamaged),
    );
    expect(await readFileText(cut, { name: "plan.xlsx" })).toStrictEqual(
      unread("XLSX", PROBLEMS.zipDamaged),
    );
    expect(await readFileText(cut, { name: "files.zip" })).toStrictEqual(
      unread("UNKNOWN", PROBLEMS.zipDamaged),
    );
    expect(
      await readFileText(utf8("not a zip"), { name: "form.docx" }),
    ).toStrictEqual(unread("DOCX", PROBLEMS.zipDamaged));
    expect(
      await readFileText(utf8("not a zip"), { name: "plan.xlsx" }),
    ).toStrictEqual(unread("XLSX", PROBLEMS.zipDamaged));
  });

  it("reads a plain ZIP of text files", async () => {
    const zip = zipSync({ "readme.txt": strToU8("hello") });
    expect(await readFileText(zip, { name: "files.zip" })).toStrictEqual({
      kind: "TEXT",
      pages: ["File: readme.txt\n\nhello"],
      problem: null,
    });
  });

  it("reads ordinary ZIP files in path order, with a header on each first page", async () => {
    const zip = zipSync({
      "notes.markdown": utf8("# Notes\n\n- **Required**"),
      "guide/eligibility.pdf": makePdf([
        pdfLines(["Eligibility"]),
        pdfLines(["Second page"]),
      ]),
      "details.html": utf8("<html><body><p>Details</p></body></html>"),
      "__MACOSX/notes.txt": utf8("Ignore"),
      "guide/.hidden.txt": utf8("Ignore"),
      "Thumbs.db": utf8("Ignore"),
      ".DS_Store": utf8("Ignore"),
      "folder/": new Uint8Array(),
      "nested.zip": zipSync({ "inner.txt": utf8("Ignore") }),
      disguised: zipSync({ "inner.txt": utf8("Ignore") }),
      "picture.png": new Uint8Array([0, 1, 2]),
      "broken.pdf": utf8("Invalid PDF"),
    });
    expect(await readFileText(zip, { name: "files.zip" })).toStrictEqual({
      kind: "TEXT",
      pages: [
        "File: details.html\n\nDetails",
        "File: guide/eligibility.pdf\n\nEligibility",
        "Second page",
        "File: notes.markdown\n\n# Notes\n\n- **Required**",
      ],
      problem: null,
    });
  });

  it("reports when a ZIP contains no readable files", async () => {
    const zip = zipSync({
      "picture.png": new Uint8Array([0, 1, 2]),
      "blank.txt": utf8(" "),
      "nested.zip": zipSync({ "inner.txt": utf8("Ignore") }),
    });
    expect(await readFileText(zip, { name: "files.zip" })).toStrictEqual(
      unread("UNKNOWN", PROBLEMS.zipNoReadableFiles),
    );
  });

  it("reads Word and Excel packages directly and inside an ordinary ZIP", async () => {
    const doc = makeDocx(wp("Application"));
    const sheet = makeXlsx([
      { name: "Budget", rows: '<row r="1"><c r="A1"><v>42</v></c></row>' },
    ]);
    const word = await readFileText(doc, { name: "word.zip" });
    const excel = await readFileText(sheet, { name: "excel.zip" });
    expect(word.kind).toBe("DOCX");
    expect(excel.kind).toBe("XLSX");
    expect(word.problem).toBeNull();
    expect(excel.problem).toBeNull();
    expect(
      await readFileText(
        zipSync({
          "form.docx": doc,
          "plan.xlsx": sheet,
        }),
        { name: "files.zip" },
      ),
    ).toStrictEqual({
      kind: "TEXT",
      pages: [
        "File: form.docx\n\n" + word.pages[0],
        "File: plan.xlsx\n\n" + excel.pages[0],
      ],
      problem: null,
    });
  });

  it("reads a text that starts with the two letters a zip starts with", async () => {
    expect(
      await readFileText(utf8("PKP d.o.o. is an invented company."), {
        name: "notes.txt",
      }),
    ).toStrictEqual({
      kind: "TEXT",
      pages: ["PKP d.o.o. is an invented company."],
      problem: null,
    });
  });

  it("says a kind it doesn't know isn't read", async () => {
    const picture = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0,
    ]);
    expect(await readFileText(picture, { name: "logo.png" })).toStrictEqual(
      unread("UNKNOWN", PROBLEMS.unknownKind),
    );
  });

  it("never throws, even when it is handed nonsense", async () => {
    const nothing = {} as FileHint;
    expect(await readFileText(utf8("words"), nothing)).toStrictEqual(
      unread("UNKNOWN", PROBLEMS.failed),
    );
    expect(
      await readFileText(null as unknown as Uint8Array, { name: "call.pdf" }),
    ).toStrictEqual(unread("PDF", PROBLEMS.failed));
  });
});

/** Text as Windows-1250 bytes, for the three letters the tests use. */
const windows1250 = (text: string) =>
  Uint8Array.from(
    text
      .split("")
      .map(
        (letter) =>
          ({ č: 0xe8, š: 0x9a, ž: 0x9e })[letter] ?? letter.charCodeAt(0),
      ),
  );

describe("readFileText on text and web pages", () => {
  it("gives plain text and CSV as one page", async () => {
    expect(
      await readFileText(utf8("Prva vrstica  \r\n\r\n\r\n\r\nčšž ČŠŽ\n"), {
        name: "notes.txt",
      }),
    ).toStrictEqual({
      kind: "TEXT",
      pages: ["Prva vrstica\n\nčšž ČŠŽ"],
      problem: null,
    });
    expect(
      await readFileText(utf8("funder;amount\nFund for Harbours;12500\n"), {
        name: "winners.csv",
        mimeType: "text/csv",
      }),
    ).toStrictEqual({
      kind: "TEXT",
      pages: ["funder;amount\nFund for Harbours;12500"],
      problem: null,
    });
  });

  it.each([
    { name: "notes.md" },
    { name: "notes.MARKDOWN" },
    { name: "notes", mimeType: "text/markdown; charset=utf-8" },
  ])("keeps Markdown as written ($name)", async (hint) => {
    const markdown = "# Heading\n\n- **Required**  \n    - Nested\n";
    expect(await readFileText(utf8(markdown), hint)).toStrictEqual({
      kind: "TEXT",
      pages: [markdown],
      problem: null,
    });
  });

  it("reads Windows-1250 text, by its charset or because it isn't UTF-8", async () => {
    const bytes = windows1250("Višina: pravočasno");
    expect(
      (await readFileText(bytes, { name: "stari.txt" })).pages,
    ).toStrictEqual(["Višina: pravočasno"]);
    expect(
      (
        await readFileText(bytes, {
          name: "stari",
          mimeType: "text/plain; charset=windows-1250",
        })
      ).pages,
    ).toStrictEqual(["Višina: pravočasno"]);
  });

  it("says so when a text file holds only spaces", async () => {
    expect(
      await readFileText(utf8(" \n\t\n "), { name: "blank.txt" }),
    ).toStrictEqual(unread("TEXT", PROBLEMS.textNoText));
  });

  it("gives the visible text of a web page as one page", async () => {
    const html =
      "<!doctype html><html><head><title>Razpis</title><style>p{color:red}</style></head><body><h1>Javni razpis</h1><p>Višina sredstev: <b>20.000</b> EUR</p><p hidden>Skrito</p><script>track()</script></body></html>";
    expect(
      await readFileText(utf8(html), { name: "razpis.html" }),
    ).toStrictEqual({
      kind: "HTML",
      pages: ["Javni razpis\nVišina sredstev: 20.000 EUR"],
      problem: null,
    });
  });

  it("goes by the charset the page or the server names", async () => {
    const page = (charset: string) =>
      new Uint8Array([
        ...utf8(`<html><head><meta charset="${charset}"></head><body><p>`),
        ...windows1250("Višina: pravočasno"),
        ...utf8("</p></body></html>"),
      ]);
    expect(
      (await readFileText(page("windows-1250"), { name: "stara.htm" })).pages,
    ).toStrictEqual(["Višina: pravočasno"]);
    // The server's word wins over the page's own.
    expect(
      (
        await readFileText(page("utf-8"), {
          name: "stara",
          mimeType: "text/html; charset=windows-1250",
        })
      ).pages,
    ).toStrictEqual(["Višina: pravočasno"]);
    // A page that calls itself UTF-8 and isn't is read by what its bytes look like.
    expect(
      (await readFileText(page("UTF-8"), { name: "stara.htm" })).pages,
    ).toStrictEqual(["Višina: pravočasno"]);
    // A charset nobody knows falls back the same way.
    expect(
      (await readFileText(page("x-nobody-knows"), { name: "stara.htm" })).pages,
    ).toStrictEqual(["Višina: pravočasno"]);
  });

  it("says so when a web page shows no text without a browser", async () => {
    const shell =
      '<html><body><div id="app"></div><script src="app.js"></script></body></html>';
    expect(await readFileText(utf8(shell), { name: "app.html" })).toStrictEqual(
      unread("HTML", PROBLEMS.needsBrowser),
    );
    expect(
      await readFileText(utf8("<html><body><img></body></html>"), {
        name: "app.html",
      }),
    ).toStrictEqual(unread("HTML", PROBLEMS.htmlNoText));
  });

  it("reads a PDF that has a little junk before its mark, when the name says PDF", async () => {
    const pdf = makePdf([pdfLines(["After the junk"])]);
    const junk = new Uint8Array([0x0a, 0x0a, ...pdf]);
    expect(await readFileText(junk, { name: "call.pdf" })).toStrictEqual({
      kind: "PDF",
      pages: ["After the junk"],
      problem: null,
    });
  });

  it("looks at the bytes when the name and the type say nothing", async () => {
    expect(
      await readFileText(
        utf8("<!DOCTYPE html><html><body><p>Razpis</p></body></html>"),
        {
          name: "razpis",
        },
      ),
    ).toStrictEqual({ kind: "HTML", pages: ["Razpis"], problem: null });
    expect(
      await readFileText(utf8("Plain words"), { name: "README" }),
    ).toStrictEqual({ kind: "TEXT", pages: ["Plain words"], problem: null });
    // A byte order mark says text, though UTF-16 is full of zero bytes.
    const utf16 = new Uint8Array([0xff, 0xfe, 0x0d, 0x01, 0x61, 0x00]);
    expect(await readFileText(utf16, { name: "export" })).toStrictEqual({
      kind: "TEXT",
      pages: ["ča"],
      problem: null,
    });
  });
});

describe("readFileText on long files without pages of their own", () => {
  /** An invented paragraph of a call, about 200 characters. */
  const paragraph = (n: number) =>
    `${n}. Prijavitelj mora na dan oddaje vloge imeti sedež v regiji Zelena dolina in najmanj tri (3) zaposlene osebe, kar dokazuje z izjavo št. ${n} in potrdilom »Urada za delo«.`;
  const paragraphs = Array.from({ length: 150 }, (_, n) => paragraph(n + 1));
  const bounded = (pages: string[]) =>
    pages.length > 1 && pages.every((page) => page.length <= PAGE_MOST);

  it("splits a long Word file into pages, so a quote's page means something", async () => {
    const file = await readFileText(makeDocx(paragraphs.map(wp).join("")), {
      name: "vzorec-pogodbe.docx",
    });
    expect(file.kind).toBe("DOCX");
    expect(bounded(file.pages)).toBe(true);
    const page = file.pages.findIndex((each) => each.includes("št. 120 ")) + 1;
    expect(page).toBeGreaterThan(1);
    expect(quoteIsOnPage(paragraph(120), page, file.pages)).toBe(true);
    expect(quoteIsOnPage(paragraph(120), 1, file.pages)).toBe(false);
  });

  it("splits a long web page and a long text the same way", async () => {
    const html = `<html><body>${paragraphs.map((each) => `<p>${each}</p>`).join("")}</body></html>`;
    const page = await readFileText(utf8(html), { name: "razpis.html" });
    expect(page.kind).toBe("HTML");
    expect(bounded(page.pages)).toBe(true);
    const text = await readFileText(utf8(paragraphs.join("\n\n")), {
      name: "razpis.txt",
    });
    expect(bounded(text.pages)).toBe(true);
    expect(text.pages.join("\n\n")).toBe(paragraphs.join("\n\n"));
  });

  it("splits a long sheet, and keeps a short one as one page", async () => {
    const rows = paragraphs
      .map(
        (each, i) =>
          `<row r="${i + 1}"><c r="A${i + 1}" t="inlineStr"><is><t>${each}</t></is></c></row>`,
      )
      .join("");
    const file = await readFileText(
      makeXlsx([
        { name: "Stroški", rows },
        {
          name: "Povzetek",
          rows: '<row r="1"><c r="A1" t="inlineStr"><is><t>Skupaj</t></is></c></row>',
        },
      ]),
      { name: "financni-nacrt.xlsx" },
    );
    expect(file.kind).toBe("XLSX");
    expect(file.pages.length).toBeGreaterThan(2);
    expect(file.pages.every((each) => each.length <= PAGE_MOST)).toBe(true);
    expect(file.pages[0].startsWith("Stroški")).toBe(true);
    expect(file.pages.at(-1)).toContain("Skupaj");
  });

  it("keeps a PDF's own pages as the file has them", async () => {
    const file = await readFileText(
      makePdf([pdfLines(["Prva stran"]), pdfLines(["Druga stran"])]),
      { name: "navodila.pdf" },
    );
    expect(file.pages).toStrictEqual(["Prva stran", "Druga stran"]);
  });
});

describe("readFileText on a call's web page", () => {
  it("leaves out the site's header, menus, footer, cookie notice and hidden dialogs", async () => {
    const html = `<!doctype html><html><body>
      <a class="skip" href="#vsebina">Skoči na vsebino</a>
      <header role="banner"><form role="search"><input placeholder="Išči"></form>
        <nav><ul><li><a href="/razpisi">Odprti razpisi</a></li><li>Publikacije</li></ul></nav></header>
      <div role="navigation"><a href="/sl">Slovensko</a></div>
      <main id="vsebina">
        <article>
          <header><h1>Javni razpis Zeleni Pristan 2027</h1></header>
          <p>Rok za oddajo vlog: 3. 6. 2027 do 12.00.</p>
          <aside><dl><dt>Razpisana vrednost</dt><dd>2.000.000,00 EUR</dd></dl></aside>
          <footer><p>Objavljeno 13. 11. 2026</p></footer>
        </article>
      </main>
      <footer role="contentinfo"><p>© 2026 Agencija za pristane. Vse pravice pridržane.</p></footer>
      <div id="cookie-consent" class="cookie-banner"><p>Spletno mesto uporablja piškotke.</p></div>
      <div class="modal" aria-hidden="true"><p>Prijava za registrirane uporabnike</p></div>
    </body></html>`;
    const file = await readFileText(utf8(html), {
      name: "razpis.html",
      mimeType: "text/html",
    });
    expect(file.pages).toStrictEqual([
      [
        "Skoči na vsebino",
        "Javni razpis Zeleni Pristan 2027",
        "Rok za oddajo vlog: 3. 6. 2027 do 12.00.",
        "Razpisana vrednost",
        "2.000.000,00 EUR",
        "Objavljeno 13. 11. 2026",
      ].join("\n"),
    ]);
  });

  it("keeps the whole page when nothing else is left", async () => {
    const html =
      "<html><body><header><h1>Razpis</h1><p>Rok: 3. 6. 2027</p></header></body></html>";
    expect(
      (await readFileText(utf8(html), { name: "razpis.html" })).pages,
    ).toStrictEqual(["Razpis\nRok: 3. 6. 2027"]);
  });
});
