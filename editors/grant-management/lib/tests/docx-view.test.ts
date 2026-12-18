import { describe, expect, it } from "vitest";
import { zipFiles } from "../../kit/files/zip-files.js";
import type { ZipEntry } from "../../kit/files/types.js";
import { DOCX_MOST_BLOCKS, layoutDocx } from "../docx-view.js";
import type {
  DocxBlock,
  DocxInline,
  DocxLayout,
  DocxParagraph,
  DocxTable,
} from "../docx-view.js";

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ' +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:v="urn:schemas-microsoft-com:vml" ' +
  'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"';

const bytes = (text: string) => new TextEncoder().encode(text);

type DocxOptions = {
  body: string | string[];
  styles?: string;
  numbering?: string;
  rels?: string;
  footnotes?: string;
  endnotes?: string;
  header?: string;
  footer?: string;
  parts?: Record<string, string | Uint8Array>;
};

function makeDocxFile(options: DocxOptions): Uint8Array {
  const files = new Map<string, Uint8Array>();
  const setBytes = (path: string, content: Uint8Array) =>
    files.set(path, content);
  const add = (path: string, inner: string) =>
    setBytes(path, bytes(`${XML}${inner}`));
  setBytes(
    "[Content_Types].xml",
    bytes(
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
    ),
  );
  const body = Array.isArray(options.body)
    ? options.body.join("")
    : options.body;
  setBytes(
    "word/document.xml",
    bytes(`${XML}<w:document ${NS}><w:body>${body}</w:body></w:document>`),
  );
  if (options.styles !== undefined)
    add("word/styles.xml", `<w:styles ${NS}>${options.styles}</w:styles>`);
  if (options.numbering !== undefined)
    add(
      "word/numbering.xml",
      `<w:numbering ${NS}>${options.numbering}</w:numbering>`,
    );
  if (options.rels !== undefined)
    add(
      "word/_rels/document.xml.rels",
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${options.rels}</Relationships>`,
    );
  if (options.footnotes !== undefined)
    add(
      "word/footnotes.xml",
      `<w:footnotes ${NS}>${options.footnotes}</w:footnotes>`,
    );
  if (options.endnotes !== undefined)
    add(
      "word/endnotes.xml",
      `<w:endnotes ${NS}>${options.endnotes}</w:endnotes>`,
    );
  if (options.header !== undefined)
    add("word/header1.xml", `<w:hdr ${NS}>${options.header}</w:hdr>`);
  if (options.footer !== undefined)
    add("word/footer1.xml", `<w:ftr ${NS}>${options.footer}</w:ftr>`);
  for (const [path, content] of Object.entries(options.parts ?? {}))
    setBytes(path, typeof content === "string" ? bytes(content) : content);
  const entries: ZipEntry[] = [...files].map(([path, content]) => ({
    path,
    bytes: content,
  }));
  return zipFiles(entries);
}

function laidOut(bytesToRead: Uint8Array): DocxLayout {
  const result = layoutDocx(bytesToRead);
  if (result.layout === null)
    throw new Error(`expected a layout, got problem: ${result.problem}`);
  return result.layout;
}

function layoutOf(options: DocxOptions): DocxLayout {
  return laidOut(makeDocxFile(options));
}

function paragraphs(layout: DocxLayout, page = 0): DocxParagraph[] {
  return (layout.pages[page]?.blocks ?? []).filter(
    (block): block is DocxParagraph => block.kind === "PARAGRAPH",
  );
}

function tables(layout: DocxLayout, page = 0): DocxTable[] {
  return (layout.pages[page]?.blocks ?? []).filter(
    (block): block is DocxTable => block.kind === "TABLE",
  );
}

function firstParagraph(layout: DocxLayout, page = 0): DocxParagraph {
  const paragraph = paragraphs(layout, page).at(0);
  if (!paragraph) throw new Error("no paragraph on that page");
  return paragraph;
}

function textInlines(
  block: DocxBlock | undefined,
): Extract<DocxInline, { kind: "TEXT" }>[] {
  if (!block || block.kind !== "PARAGRAPH") return [];
  return block.inlines.filter(
    (inline): inline is Extract<DocxInline, { kind: "TEXT" }> =>
      inline.kind === "TEXT",
  );
}

const wp = (text: string) =>
  `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

const run = (text: string, rPr = "") =>
  `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${text}</w:t></w:r>`;

const para = (runs: string, pPr = "") =>
  `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${runs}</w:p>`;

const drawingPicture = (
  rId: string,
  cx = "952500",
  cy = "476250",
  docPr = "",
) =>
  `<w:drawing><wp:inline><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="1" name="Picture" ${docPr}/><a:graphic><a:graphicData><a:blip r:embed="${rId}"/></a:graphicData></a:graphic></wp:inline></w:drawing>`;

describe("a Word file's layout", () => {
  it("lays out a minimal file with A4, base 11 pt and empty optional parts", () => {
    const real = layoutDocx(makeDocxFile({ body: wp("  Harbour plan  ") }));
    expect(real.problem).toBeNull();
    if (real.layout === null) throw new Error("expected layout");
    expect(real.layout.page).toEqual({
      widthPt: 595.3,
      heightPt: 841.9,
      marginTopPt: 70.9,
      marginRightPt: 70.9,
      marginBottomPt: 70.9,
      marginLeftPt: 70.9,
    });
    expect(real.layout.baseSizePt).toBe(11);
    expect(real.layout.font).toBeNull();
    expect(real.layout.header).toEqual([]);
    expect(real.layout.footer).toEqual([]);
    expect(real.layout.notes).toEqual([]);
    expect(real.layout.pictures).toEqual({});
    expect(real.layout.cut).toBe(false);
    expect(real.layout.pages).toHaveLength(1);
    const paragraph = firstParagraph(real.layout);
    expect(paragraph.align).toBe("left");
    expect(paragraph.heading).toBeNull();
    expect(paragraph.label).toBeNull();
    expect(paragraph.indentPt).toBe(0);
    expect(paragraph.firstLinePt).toBe(0);
    expect(paragraph.spaceBeforePt).toBe(0);
    expect(paragraph.spaceAfterPt).toBe(0);
    expect(paragraph.background).toBeNull();
    expect(paragraph.boxes).toEqual([]);
    expect(paragraph.inlines).toStrictEqual([
      {
        kind: "TEXT",
        text: "  Harbour plan  ",
        style: {
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          position: "baseline",
          sizePt: null,
          color: null,
          background: null,
          caps: "none",
          prompt: false,
        },
        href: null,
      },
    ]);
  });

  it("gives a problem for a damaged zip, a non-Word zip and a missing document", () => {
    const damaged = layoutDocx(bytes("not a zip at all"));
    expect(damaged.layout).toBeNull();
    expect(damaged.problem).toBe(
      "This file is damaged and couldn't be opened.",
    );

    const empty = layoutDocx(new Uint8Array(0));
    expect(empty.layout).toBeNull();
    expect(empty.problem).not.toBeNull();

    const notWord = layoutDocx(
      zipFiles([{ path: "notes.txt", bytes: bytes("hello") }]),
    );
    expect(notWord.layout).toBeNull();
    expect(notWord.problem).toBe("This isn't a Word file the app can read.");

    const noDocument = layoutDocx(
      zipFiles([
        {
          path: "word/styles.xml",
          bytes: bytes(`${XML}<w:styles ${NS}/>`),
        },
      ]),
    );
    expect(noDocument.layout).toBeNull();
    expect(noDocument.problem).toBe("This isn't a Word file the app can read.");

    const noBody = layoutDocx(
      zipFiles([
        {
          path: "word/document.xml",
          bytes: bytes(`${XML}<w:document ${NS}><w:notBody/></w:document>`),
        },
      ]),
    );
    expect(noBody.layout).toBeNull();
    expect(noBody.problem).toBe("This isn't a Word file the app can read.");

    expect(layoutDocx(null as unknown as Uint8Array).problem).not.toBeNull();
  });

  it("reads document defaults: base size, sanitised font, pPr defaults", () => {
    const layout = layoutOf({
      body: wp("Body text"),
      styles: `
        <w:docDefaults>
          <w:rPrDefault><w:rPr><w:rFonts w:ascii="Aptos-Display 2!&amp;"/><w:sz w:val="26"/></w:rPr></w:rPrDefault>
          <w:pPrDefault><w:pPr><w:spacing w:before="120" w:after="240"/><w:jc w:val="both"/></w:pPr></w:pPrDefault>
        </w:docDefaults>`,
    });
    expect(layout.baseSizePt).toBe(13);
    expect(layout.font).toBe("Aptos-Display 2");
    const paragraph = firstParagraph(layout);
    expect(paragraph.align).toBe("justify");
    expect(paragraph.spaceBeforePt).toBe(6);
    expect(paragraph.spaceAfterPt).toBe(12);
    expect(textInlines(paragraph)[0]?.style.sizePt).toBe(13);

    const emptyFont = layoutOf({
      body: wp("x"),
      styles: `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="***"/></w:rPr></w:rPrDefault></w:docDefaults>`,
    });
    expect(emptyFont.font).toBeNull();
    expect(emptyFont.baseSizePt).toBe(11);
  });
});

describe("paragraph and run styles", () => {
  it("resolves paragraph and character styles through basedOn chains and guards loops", () => {
    const layout = layoutOf({
      body: [
        para(
          `<w:r><w:rPr><w:rStyle w:val="Off"/></w:rPr><w:t>Not bold</w:t></w:r>` +
            `<w:r><w:rPr><w:rStyle w:val="CharChild"/></w:rPr><w:t>Styled</w:t></w:r>`,
          `<w:pStyle w:val="Child"/>`,
        ),
        para(`<w:r><w:t>Loop</w:t></w:r>`, `<w:pStyle w:val="LoopA"/>`),
      ],
      styles: `
        <w:style w:type="paragraph" w:styleId="Base">
          <w:name w:val="Base"/>
          <w:pPr><w:ind w:left="720"/><w:shd w:fill="ABCDEF"/></w:pPr>
          <w:rPr><w:b/><w:i/></w:rPr>
        </w:style>
        <w:style w:type="paragraph" w:styleId="Child">
          <w:name w:val="Child"/>
          <w:basedOn w:val="Base"/>
          <w:pPr><w:spacing w:before="200"/></w:pPr>
          <w:rPr><w:color w:val="FF0000"/></w:rPr>
        </w:style>
        <w:style w:type="paragraph" w:styleId="LoopA">
          <w:name w:val="Loop A"/>
          <w:basedOn w:val="LoopB"/>
          <w:rPr><w:b w:val="false"/></w:rPr>
        </w:style>
        <w:style w:type="paragraph" w:styleId="LoopB">
          <w:name w:val="Loop B"/>
          <w:basedOn w:val="LoopA"/>
          <w:rPr><w:i/></w:rPr>
        </w:style>
        <w:style w:type="character" w:styleId="Off">
          <w:name w:val="Off"/>
          <w:rPr><w:b w:val="0"/></w:rPr>
        </w:style>
        <w:style w:type="character" w:styleId="CharBase">
          <w:name w:val="CharBase"/>
          <w:rPr><w:u/><w:strike/></w:rPr>
        </w:style>
        <w:style w:type="character" w:styleId="CharChild">
          <w:name w:val="CharChild"/>
          <w:basedOn w:val="CharBase"/>
          <w:rPr><w:dstrike w:val="0"/><w:highlight w:val="yellow"/><w:caps/></w:rPr>
        </w:style>
        <w:style w:type="character" w:styleId="EmptyChar"><w:name w:val="Empty"/></w:style>`,
    });
    const first = paragraphs(layout).at(0);
    const second = paragraphs(layout).at(1);
    if (!first || !second) throw new Error("expected two paragraphs");
    expect(first.indentPt).toBe(36);
    expect(first.background).toBe("ABCDEF");
    expect(first.spaceBeforePt).toBe(10);
    const notBold = textInlines(first).at(0);
    const styled = textInlines(first).at(1);
    if (!notBold || !styled) throw new Error("expected two runs");
    expect(notBold.style.bold).toBe(false);
    expect(notBold.style.italic).toBe(true);
    expect(notBold.style.color).toBe("FF0000");
    expect(styled.style.bold).toBe(true);
    expect(styled.style.underline).toBe(true);
    expect(styled.style.strike).toBe(false);
    expect(styled.style.background).toBe("FFFF00");
    expect(styled.style.caps).toBe("all");
    expect(textInlines(second)[0]?.style.italic).toBe(true);
    expect(textInlines(second)[0]?.style.bold).toBe(false);

    const emptyChar = layoutOf({
      body: para(
        `<w:r><w:rPr><w:rStyle w:val="EmptyChar"/></w:rPr><w:t>Plain</w:t></w:r>`,
      ),
      styles: `<w:style w:type="character" w:styleId="EmptyChar"><w:name w:val="Empty"/></w:style>`,
    });
    expect(textInlines(firstParagraph(emptyChar))[0]?.text).toBe("Plain");
  });

  it("maps run formatting, toggles and hidden text", () => {
    const layout = layoutOf({
      body: [
        para(
          `<w:r><w:rPr><w:b/><w:i/><w:u w:val="single"/><w:strike/><w:vertAlign w:val="superscript"/><w:sz w:val="28"/><w:color w:val="00AAFF"/><w:shd w:fill="EEEEEE"/><w:smallCaps/><w:caps/></w:rPr><w:t>Rich</w:t></w:r>` +
            `<w:r><w:rPr><w:b w:val="false"/><w:i w:val="0"/><w:u w:val="none"/><w:strike w:val="0"/><w:dstrike/><w:vertAlign w:val="subscript"/><w:color w:val="auto"/><w:highlight w:val="darkBlue"/><w:caps w:val="0"/><w:smallCaps w:val="false"/></w:rPr><w:t>Second</w:t></w:r>` +
            `<w:r><w:rPr><w:color w:val="12"/><w:highlight w:val="none"/><w:vanish/></w:rPr><w:t>Hidden</w:t></w:r>` +
            `<w:r><w:rPr><w:vanish w:val="0"/><w:vertAlign w:val="baseline"/></w:rPr><w:t>Shown</w:t></w:r>`,
        ),
      ],
    });
    const rich = textInlines(firstParagraph(layout)).at(0);
    const second = textInlines(firstParagraph(layout)).at(1);
    const shown = textInlines(firstParagraph(layout)).at(2);
    if (!rich || !second || !shown)
      throw new Error("expected three visible runs");
    expect(rich.style).toMatchObject({
      bold: true,
      italic: true,
      underline: true,
      strike: true,
      position: "super",
      sizePt: 14,
      color: "00AAFF",
      background: "EEEEEE",
      caps: "small",
    });
    expect(second.style).toMatchObject({
      bold: false,
      italic: false,
      underline: false,
      strike: true,
      position: "sub",
      color: null,
      background: "000080",
      caps: "none",
    });
    expect(shown.text).toBe("Shown");
    expect(shown.style.position).toBe("baseline");
    expect(
      textInlines(firstParagraph(layout)).some(
        (each) => each.text === "Hidden",
      ),
    ).toBe(false);
  });

  it("reads alignment, indentation, spacing, shading and headings", () => {
    const layout = layoutOf({
      body: [
        para(
          `<w:r><w:t>Heading by outline</w:t></w:r>`,
          `<w:outlineLvl w:val="1"/>`,
        ),
        para(`<w:r><w:t>Body text</w:t></w:r>`, `<w:outlineLvl w:val="9"/>`),
        para(`<w:r><w:t>Heading by name</w:t></w:r>`, `<w:pStyle w:val="H2"/>`),
        para(`<w:r><w:t>Title text</w:t></w:r>`, `<w:pStyle w:val="Title"/>`),
        para(
          `<w:r><w:t>Indented</w:t></w:r>`,
          `<w:jc w:val="right"/><w:ind w:start="400" w:hanging="200"/><w:spacing w:before="100" w:after="160"/><w:shd w:fill="A0B0C0"/>`,
        ),
        para(
          `<w:r><w:t>Centered</w:t></w:r>`,
          `<w:jc w:val="center"/><w:ind w:firstLine="120"/>`,
        ),
        para(`<w:r><w:t>Start</w:t></w:r>`, `<w:jc w:val="start"/>`),
        para(`<w:r><w:t>End</w:t></w:r>`, `<w:jc w:val="end"/>`),
        para(`<w:r><w:t>Distribute</w:t></w:r>`, `<w:jc w:val="distribute"/>`),
      ],
      styles: `
        <w:style w:type="paragraph" w:styleId="H2"><w:name w:val="heading 2"/></w:style>
        <w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/></w:style>`,
    });
    const list = paragraphs(layout);
    expect(list.map((each) => each.heading)).toStrictEqual([
      2,
      null,
      2,
      1,
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(list[4]).toMatchObject({
      align: "right",
      indentPt: 20,
      firstLinePt: -10,
      spaceBeforePt: 5,
      spaceAfterPt: 8,
      background: "A0B0C0",
    });
    expect(list[5]).toMatchObject({ align: "center", firstLinePt: 6 });
    expect(list[6]?.align).toBe("left");
    expect(list[7]?.align).toBe("right");
    expect(list[8]?.align).toBe("justify");
  });

  it("keeps inserted text and skips deleted text, field codes and fallbacks", () => {
    const layout = layoutOf({
      body: `
        <w:p>
          <w:del><w:r><w:delText>Deleted</w:delText></w:r></w:del>
          <w:moveFrom><w:r><w:t>Moved away</w:t></w:r></w:moveFrom>
          <w:ins><w:r><w:t>Inserted </w:t></w:r></w:ins>
          <w:moveTo><w:r><w:t>moved in </w:t></w:r></w:moveTo>
          <w:r><w:instrText> PAGE </w:instrText><w:fldChar w:fldCharType="begin"/><w:t>Result</w:t></w:r>
          <w:r><w:delText>gone</w:delText><w:delInstrText>gone</w:delInstrText></w:r>
          <w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:t>Choice</w:t></mc:Choice><mc:Fallback><w:t>Fallback</w:t></mc:Fallback></mc:AlternateContent></w:r>
        </w:p>`,
    });
    expect(
      textInlines(firstParagraph(layout)).map((each) => each.text),
      // Text that looks the same is joined, whichever run it came from.
    ).toStrictEqual(["Inserted moved in ResultChoice"]);
  });

  it("handles tabs, breaks, hyphens and page breaks inside a paragraph", () => {
    const layout = layoutOf({
      body: `${para(
        `<w:r><w:t>One</w:t><w:tab/><w:t>Two</w:t><w:br/><w:t>Three</w:t><w:cr/><w:t>Four</w:t><w:noBreakHyphen/><w:t>Five</w:t><w:softHyphen/><w:t>Six</w:t></w:r>` +
          `<w:r><w:br w:type="page"/><w:t>On page two</w:t></w:r>`,
      )}${wp("Next page paragraph")}`,
    });
    expect(layout.pages).toHaveLength(2);
    const first = paragraphs(layout, 0);
    expect(first).toHaveLength(1);
    expect(first[0]?.inlines.map((each) => each.kind)).toStrictEqual([
      "TEXT",
      "TAB",
      "TEXT",
      "BREAK",
      "TEXT",
      "BREAK",
      "TEXT",
    ]);
    expect(textInlines(first[0]).map((each) => each.text)).toStrictEqual([
      "One",
      "Two",
      "Three",
      "Four-FiveSix",
    ]);
    expect(
      paragraphs(layout, 1).map((each) => textInlines(each)[0]?.text),
    ).toStrictEqual(["On page two", "Next page paragraph"]);
  });

  it("treats a trailing page break as a break before the next block", () => {
    const layout = layoutOf({
      body: `${para(`<w:r><w:t>Before</w:t><w:br w:type="page"/></w:r>`)}${wp("After")}`,
    });
    expect(layout.pages).toHaveLength(2);
    expect(paragraphs(layout, 0)).toHaveLength(1);
    expect(
      paragraphs(layout, 1).map((each) => textInlines(each)[0]?.text),
    ).toStrictEqual(["After"]);
  });

  it("maps Symbol, Wingdings and private-use characters", () => {
    const chr = (...points: number[]) => String.fromCodePoint(...points);
    const symbols = [
      ["F0B7", "•"],
      ["F0A7", "▪"],
      ["F0D8", "➢"],
      ["F076", "❖"],
      ["F0FC", "✓"],
      ["F06F", "□"],
      ["F0A8", "□"],
      ["F0FE", "☑"],
      ["F0FD", "☒"],
      ["F078", "☒"],
      ["F0A1", "○"],
      ["F06C", "●"],
      ["F06E", "■"],
      ["F0E0", "→"],
      ["F0E8", "➔"],
    ];
    const layout = layoutOf({
      body: para(
        symbols
          .map(([hex]) => `<w:r><w:sym w:font="Symbol" w:char="${hex}"/></w:r>`)
          .join("") +
          `<w:r><w:sym w:font="Wingdings" w:char="F123"/></w:r>` +
          `<w:r><w:sym w:char="0041"/></w:r>` +
          `<w:r><w:sym/></w:r>` +
          `<w:r><w:sym w:char="ZZ"/></w:r>` +
          `<w:r><w:rPr><w:rFonts w:ascii="Symbol"/></w:rPr><w:t>${chr(0xf0b7)}${chr(0xf1a0)}A${chr(0xf0000)}${chr(0x100000)}</w:t></w:r>` +
          `<w:r><w:rPr><w:rFonts w:hAnsi="Wingdings"/></w:rPr><w:t>${chr(0xf0fc)}</w:t></w:r>` +
          `<w:r><w:t>${chr(0xf0b7)}</w:t></w:r>`,
      ),
    });
    expect(
      textInlines(firstParagraph(layout))
        .map((each) => each.text)
        .join(""),
    ).toBe(
      `${symbols.map(([, mapped]) => mapped).join("")}•A••A••✓${chr(0xf0b7)}`,
    );
  });
});

describe("lists", () => {
  it("counts numbers per numId, restarts deeper levels and formats all markers", () => {
    const layout = layoutOf({
      body: [
        para(
          `<w:r><w:t>First</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Nested a</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Nested b</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>`,
        ),
        para(`<w:r><w:t>Second</w:t></w:r>`, `<w:pStyle w:val="ListStyle"/>`),
        para(
          `<w:r><w:t>Nested restarts</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Bullet</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>No marker</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Zero</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr>`,
        ),
      ],
      styles: `<w:style w:type="paragraph" w:styleId="ListStyle"><w:name w:val="List"/><w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr></w:style>`,
      numbering: `
        <w:abstractNum w:abstractNumId="0">
          <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl>
          <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%2)"/></w:lvl>
        </w:abstractNum>
        <w:abstractNum w:abstractNumId="1">
          <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="&#xF0B7;"/><w:rPr><w:rFonts w:ascii="Symbol"/></w:rPr></w:lvl>
        </w:abstractNum>
        <w:abstractNum w:abstractNumId="2">
          <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="none"/><w:lvlText w:val=""/></w:lvl>
        </w:abstractNum>
        <w:num w:numId="1"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>
        <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
        <w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num>`,
    });
    const labels = paragraphs(layout).map((each) => each.label);
    expect(labels).toStrictEqual([
      "1.",
      "a)",
      "b)",
      "2.",
      "a)",
      "•",
      null,
      null,
    ]);
  });

  it("formats decimalZero, letters, roman, start overrides and ignores missing lists", () => {
    const layout = layoutOf({
      body: [
        para(
          `<w:r><w:t>Zero</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Upper</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Lower roman</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="2"/><w:numId w:val="1"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Upper roman</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="3"/><w:numId w:val="1"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Missing</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="9"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Missing abstract</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="8"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Missing level</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="5"/><w:numId w:val="1"/></w:numPr>`,
        ),
      ],
      numbering: `
        <w:abstractNum w:abstractNumId="0">
          <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimalZero"/><w:lvlText w:val="%1"/></w:lvl>
          <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="upperLetter"/><w:lvlText w:val="%2."/></w:lvl>
          <w:lvl w:ilvl="2"><w:start w:val="4"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%3"/></w:lvl>
          <w:lvl w:ilvl="3"><w:start w:val="9"/><w:numFmt w:val="upperRoman"/><w:lvlText w:val="%4"/></w:lvl>
        </w:abstractNum>
        <w:num w:numId="1"><w:abstractNumId w:val="0"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="5"/></w:lvlOverride></w:num>
        <w:num w:numId="8"><w:abstractNumId w:val="7"/></w:num>`,
    });
    expect(paragraphs(layout).map((each) => each.label)).toStrictEqual([
      "05",
      "A.",
      "iv",
      "IX",
      null,
      null,
      null,
    ]);
  });
});

describe("tables", () => {
  it("lays out grid columns, spans, vertical merges, borders and cell styling", () => {
    const layout = layoutOf({
      body: `
        <w:tbl>
          <w:tblPr>
            <w:tblStyle w:val="Grid"/>
            <w:tblBorders><w:insideH w:val="single" w:sz="12"/><w:tl2br w:val="single"/></w:tblBorders>
          </w:tblPr>
          <w:tblGrid><w:gridCol w:w="3000"/><w:gridCol w:w="1000"/></w:tblGrid>
          <w:tr>
            <w:tc>
              <w:tcPr><w:gridSpan w:val="2"/><w:shd w:fill="CCDDEE"/><w:vAlign w:val="center"/></w:tcPr>
              ${wp("Wide header")}
            </w:tc>
          </w:tr>
          <w:tr>
            <w:tc>
              <w:tcPr><w:vMerge w:val="restart"/></w:tcPr>
              ${wp("Tall")}
            </w:tc>
            <w:tc>
              <w:tcPr><w:tcBorders><w:top w:val="none"/><w:left w:val="single" w:sz="4"/></w:tcBorders><w:vAlign w:val="bottom"/></w:tcPr>
              ${wp("Top right")}
            </w:tc>
          </w:tr>
          <w:tr>
            <w:tc><w:tcPr><w:vMerge/></w:tcPr>${wp("Continued")}</w:tc>
            <w:tc><w:tcPr><w:tcBorders><w:right w:val="single" w:sz="24"/></w:tcBorders></w:tcPr>${wp("Bottom right")}</w:tc>
          </w:tr>
        </w:tbl>`,
      styles: `
        <w:style w:type="table" w:styleId="BaseGrid">
          <w:name w:val="Base Grid"/>
          <w:tblPr><w:tblBorders>
            <w:top w:val="single" w:sz="4"/>
            <w:left w:val="nil"/>
            <w:bottom w:val="single" w:sz="4"/>
            <w:right w:val="single" w:sz="4"/>
            <w:insideV w:val="single" w:sz="4"/>
          </w:tblBorders></w:tblPr>
        </w:style>
        <w:style w:type="table" w:styleId="Grid">
          <w:name w:val="Grid"/>
          <w:basedOn w:val="BaseGrid"/>
          <w:tcPr><w:tcBorders><w:insideH w:val="single" w:sz="4"/></w:tcBorders></w:tcPr>
        </w:style>`,
    });
    const table = tables(layout).at(0);
    if (!table) throw new Error("expected table");
    expect(table.columns[0]).toBeCloseTo(75);
    expect(table.columns[1]).toBeCloseTo(25);
    expect(table.columns.reduce((sum, share) => sum + share, 0)).toBeCloseTo(
      100,
    );
    expect(table.rows).toHaveLength(3);
    const header = table.rows.at(0)?.at(0);
    expect(header?.colSpan).toBe(2);
    expect(header?.background).toBe("CCDDEE");
    expect(header?.verticalAlign).toBe("middle");
    expect(header?.borders).toStrictEqual({
      top: "thin",
      right: "thin",
      bottom: "thick",
      left: "none",
    });
    const tall = table.rows.at(1)?.at(0);
    expect(tall?.rowSpan).toBe(2);
    expect(textInlines(tall?.blocks[0])[0]?.text).toBe("Tall");
    expect(table.rows[1]).toHaveLength(2);
    expect(table.rows[2]).toHaveLength(1);
    expect(textInlines(table.rows.at(2)?.at(0)?.blocks[0])[0]?.text).toBe(
      "Bottom right",
    );
    expect(
      paragraphs(layout).some(
        (each) => textInlines(each)[0]?.text === "Continued",
      ),
    ).toBe(false);
    const topRight = table.rows.at(1)?.at(1);
    expect(topRight?.verticalAlign).toBe("bottom");
    expect(topRight?.borders.top).toBe("none");
    expect(topRight?.borders.left).toBe("thin");
    expect(topRight?.borders.right).toBe("thin");
    expect(topRight?.borders.bottom).toBe("thick");
    const bottomRight = table.rows.at(2)?.at(0);
    expect(bottomRight?.borders.right).toBe("thick");
    expect(bottomRight?.borders.top).toBe("thick");
    expect(bottomRight?.borders.bottom).toBe("thin");
    expect(bottomRight?.borders.left).toBe("thin");
  });

  it("gives equal columns, no borders, spans, nested tables and start/end sides", () => {
    const layout = layoutOf({
      styles: `<w:style w:type="table" w:styleId="EmptyTable"><w:name w:val="Empty"/><w:tblPr/><w:tcPr/></w:style>`,
      body: `
        <w:tbl>
          <w:tblPr><w:tblBorders><w:start w:val="single"/><w:end w:val="single" w:sz="12"/></w:tblBorders></w:tblPr>
          <w:tblGrid><w:gridCol/><w:gridCol/></w:tblGrid>
          <w:tr>
            <w:tc>${para(
              `<w:r><w:t>Outer</w:t></w:r>`,
            )}<w:tbl><w:tr><w:tc>${wp("Nested")}</w:tc></w:tr></w:tbl></w:tc>
            <w:tc><w:tcPr><w:vAlign w:val="top"/></w:tcPr>${wp("Right")}</w:tc>
          </w:tr>
        </w:tbl>
        <w:tbl><w:tblPr><w:tblStyle w:val="EmptyTable"/></w:tblPr><w:tr><w:tc>${wp("Bare")}</w:tc></w:tr></w:tbl>
        <w:tbl>
          <w:tblGrid><w:gridCol w:w="1440"/></w:tblGrid>
          <w:tr><w:tc>${wp("Single")}</w:tc></w:tr>
        </w:tbl>
        <w:tbl>
          <w:tr><w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr>${wp("Starts")}</w:tc></w:tr>
          <w:tr><w:tc>${wp("Ends")}</w:tc></w:tr>
          <w:tr><w:tc><w:tcPr><w:vMerge/></w:tcPr>${wp("Orphan")}</w:tc></w:tr>
        </w:tbl>`,
    });
    const outer = tables(layout).at(0);
    const bare = tables(layout).at(1);
    const single = tables(layout).at(2);
    const merges = tables(layout).at(3);
    if (!outer || !bare || !single || !merges)
      throw new Error("expected four tables");
    expect(outer.columns).toHaveLength(2);
    expect(outer.columns.reduce((sum, share) => sum + share, 0)).toBeCloseTo(
      100,
    );
    expect(outer.rows.at(0)?.at(0)?.borders.left).toBe("thin");
    expect(outer.rows.at(0)?.at(1)?.borders.right).toBe("thick");
    expect(bare.columns).toEqual([100]);
    expect(bare.rows.at(0)?.at(0)?.borders).toStrictEqual({
      top: "none",
      right: "none",
      bottom: "none",
      left: "none",
    });
    expect(single.columns).toEqual([100]);
    expect(merges.rows.at(2)?.at(0)?.rowSpan).toBe(1);
    expect(textInlines(merges.rows.at(2)?.at(0)?.blocks[0])[0]?.text).toBe(
      "Orphan",
    );
    const nested = outer.rows.at(0)?.at(0)?.blocks[1];
    expect(nested?.kind).toBe("TABLE");
    if (nested?.kind !== "TABLE") throw new Error("expected nested table");
    expect(textInlines(nested.rows.at(0)?.at(0)?.blocks[0])[0]?.text).toBe(
      "Nested",
    );
  });
});

describe("links, pictures and text boxes", () => {
  it("keeps safe external links and drops unsafe, internal and anchor-only links", () => {
    const layout = layoutOf({
      body: para(
        `<w:hyperlink r:id="rHttps"><w:r><w:t>Website</w:t></w:r></w:hyperlink>` +
          `<w:hyperlink r:id="rMail"><w:r><w:t>Email</w:t></w:r></w:hyperlink>` +
          `<w:hyperlink r:id="rScript"><w:r><w:t>Script</w:t></w:r></w:hyperlink>` +
          `<w:hyperlink r:id="rInternal"><w:r><w:t>Internal</w:t></w:r></w:hyperlink>` +
          `<w:hyperlink w:anchor="section1"><w:r><w:t>Anchor</w:t></w:r></w:hyperlink>` +
          `<w:hyperlink r:id="rBad"><w:r><w:t>Bad URL</w:t></w:r></w:hyperlink>`,
      ),
      rels: `
        <Relationship Id="rHttps" Type="hyperlink" Target="https://funder.example/call" TargetMode="External"/>
        <Relationship Id="rMail" Type="hyperlink" Target="mailto:info@funder.example" TargetMode="External"/>
        <Relationship Id="rScript" Type="hyperlink" Target="javascript:alert(1)" TargetMode="External"/>
        <Relationship Id="rInternal" Type="hyperlink" Target="word/document.xml"/>
        <Relationship Id="rBad" Type="hyperlink" Target="not a url" TargetMode="External"/>`,
    });
    expect(
      textInlines(firstParagraph(layout)).map((each) => [each.text, each.href]),
    ).toStrictEqual([
      ["Website", "https://funder.example/call"],
      ["Email", "mailto:info@funder.example"],
      // None of these links is kept, so they read as one piece of text.
      ["ScriptInternalAnchorBad URL", null],
    ]);
  });

  it("shows supported raster pictures, omits vector pictures and reads legacy pict", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const emf = new Uint8Array([1, 2, 3]);
    const layout = layoutOf({
      body: para(
        `<w:r>${drawingPicture("rPng", "914400", "457200", 'descr="Harbour map"')}</w:r>` +
          `<w:r>${drawingPicture("rEmf", "100000", "100000", 'title="Vector"')}</w:r>` +
          `<w:r><w:pict><v:shape><v:imagedata r:id="rPng"/></v:shape></w:pict></w:r>` +
          `<w:r>${drawingPicture("rMissing", "100", "100")}</w:r>` +
          `<w:r>${drawingPicture("rExternal", "100", "100")}</w:r>` +
          `<w:r><w:drawing><wp:inline><a:blip r:embed="rPng"/></wp:inline></w:drawing></w:r>` +
          `<w:r>${drawingPicture("rPng", "", "", 'descr="" title="Title fallback"')}</w:r>` +
          `<w:r><w:pict/></w:r>`,
      ),
      rels: `
        <Relationship Id="rPng" Type="image" Target="media/image1.png"/>
        <Relationship Id="rEmf" Type="image" Target="media/image2.emf"/>
        <Relationship Id="rMissing" Type="image" Target="media/missing.gif"/>
        <Relationship Id="rExternal" Type="image" Target="https://example.org/a.png" TargetMode="External"/>`,
      parts: {
        "word/media/image1.png": png,
        "word/media/image2.emf": emf,
      },
    });
    const inlines = firstParagraph(layout).inlines;
    expect(inlines).toHaveLength(4);
    expect(inlines[0]).toStrictEqual({
      kind: "PICTURE",
      picture: "word/media/image1.png",
      widthPx: 96,
      heightPx: 48,
      alt: "Harbour map",
    });
    expect(inlines[1]).toStrictEqual({
      kind: "PICTURE",
      picture: "word/media/image1.png",
      widthPx: null,
      heightPx: null,
      alt: "",
    });
    expect(inlines[2]).toStrictEqual({
      kind: "PICTURE",
      picture: "word/media/image1.png",
      widthPx: null,
      heightPx: null,
      alt: "",
    });
    expect(inlines[3]).toStrictEqual({
      kind: "PICTURE",
      picture: "word/media/image1.png",
      widthPx: null,
      heightPx: null,
      alt: "Title fallback",
    });
    expect(layout.pictures["word/media/image1.png"]).toStrictEqual({
      bytes: png,
      type: "image/png",
    });
    expect(Object.keys(layout.pictures)).toStrictEqual([
      "word/media/image1.png",
    ]);
  });

  it("uses title for alt and all picture extensions' MIME types", () => {
    const files: Record<string, Uint8Array> = {};
    const rels: string[] = [];
    const runs: string[] = [];
    const cases = [
      ["a.jpg", "image/jpeg"],
      ["b.jpeg", "image/jpeg"],
      ["c.gif", "image/gif"],
      ["d.webp", "image/webp"],
      ["e.bmp", "image/bmp"],
      ["f.svg", null],
    ] as const;
    for (const [index, [name]] of cases.entries()) {
      const path = `word/media/${name}`;
      files[path] = new Uint8Array([index]);
      rels.push(
        `<Relationship Id="r${index}" Type="image" Target="media/${name}"/>`,
      );
      runs.push(
        `<w:r>${drawingPicture(`r${index}`, "95", "95", 'title="Title text"')}</w:r>`,
      );
    }
    const layout = layoutOf({
      body: para(runs.join("")),
      rels: rels.join(""),
      parts: files,
    });
    const pictures = firstParagraph(layout).inlines.filter(
      (inline): inline is Extract<DocxInline, { kind: "PICTURE" }> =>
        inline.kind === "PICTURE",
    );
    expect(pictures).toHaveLength(5);
    expect(pictures[0]?.alt).toBe("Title text");
    expect(layout.pictures["word/media/a.jpg"]?.type).toBe("image/jpeg");
    expect(layout.pictures["word/media/b.jpeg"]?.type).toBe("image/jpeg");
    expect(layout.pictures["word/media/c.gif"]?.type).toBe("image/gif");
    expect(layout.pictures["word/media/d.webp"]?.type).toBe("image/webp");
    expect(layout.pictures["word/media/e.bmp"]?.type).toBe("image/bmp");
    expect(layout.pictures["word/media/f.svg"]).toBeUndefined();
  });

  it("puts text boxes from drawings and VML into boxes, taking Choice not Fallback", () => {
    const layout = layoutOf({
      body: para(
        `<w:r><mc:AlternateContent>` +
          `<mc:Choice Requires="wps"><w:drawing><wp:inline><wp:txbxContent>${wp("Choice box")}</wp:txbxContent></wp:inline></w:drawing></mc:Choice>` +
          `<mc:Fallback><w:pict><w:txbxContent>${wp("Fallback box")}</w:txbxContent></w:pict></mc:Fallback>` +
          `</mc:AlternateContent></w:r>` +
          `<w:r><w:pict><v:shape><w:txbxContent>${wp("VML box")}</w:txbxContent></v:shape></w:pict></w:r>` +
          `<w:txbxContent>${wp("Direct box")}</w:txbxContent>` +
          `<w:r><w:txbxContent>${wp("Run box")}</w:txbxContent></w:r>` +
          `<w:r><w:drawing>
            <wp:inline><mc:Fallback><w:txbxContent>${wp("Ignored fallback")}</w:txbxContent></mc:Fallback></wp:inline>
          </w:drawing></w:r>`,
      ),
    });
    const paragraph = firstParagraph(layout);
    expect(paragraph.inlines).toEqual([]);
    expect(paragraph.boxes).toHaveLength(4);
    expect(textInlines(paragraph.boxes[0]?.[0])[0]?.text).toBe("Choice box");
    expect(textInlines(paragraph.boxes[1]?.[0])[0]?.text).toBe("VML box");
    expect(textInlines(paragraph.boxes[2]?.[0])[0]?.text).toBe("Direct box");
    expect(textInlines(paragraph.boxes[3]?.[0])[0]?.text).toBe("Run box");
  });
});

describe("content controls, notes, headers and sections", () => {
  it("shows content controls, prompt styling and checkbox text", () => {
    const layout = layoutOf({
      body: `
        <w:sdt><w:sdtPr><w:showingPlcHdr/></w:sdtPr><w:sdtContent>${wp("Click here to enter text.")}</w:sdtContent></w:sdt>
        <w:sdt><w:sdtPr><w:alias w:val="Answer"/></w:sdtPr><w:sdtContent>${wp("Filled control")}</w:sdtContent></w:sdt>
        ${para(
          `<w:sdt><w:sdtPr><w:showingPlcHdr/></w:sdtPr><w:sdtContent><w:r><w:t>Inline prompt</w:t></w:r></w:sdtContent></w:sdt>` +
            `<w:sdt><w:sdtPr><w14:checkbox><w14:checked w14:val="1"/></w14:checkbox></w:sdtPr><w:sdtContent><w:r><w:t>☒</w:t></w:r></w:sdtContent></w:sdt>` +
            `<w:sdt><w:sdtPr/></w:sdt>`,
        )}
        <w:sdt><w:sdtPr/></w:sdt>`,
    });
    const [prompt, filled, inline] = paragraphs(layout);
    expect(textInlines(prompt)[0]?.style.prompt).toBe(true);
    expect(textInlines(filled)[0]?.text).toBe("Filled control");
    expect(textInlines(filled)[0]?.style.prompt).toBe(false);
    expect(textInlines(inline).map((each) => each.text)).toStrictEqual([
      "Inline prompt",
      "☒",
    ]);
    expect(textInlines(inline).map((each) => each.style.prompt)).toStrictEqual([
      true,
      false,
    ]);
  });

  it("numbers footnotes then endnotes and drops separator notes and marks", () => {
    const layout = layoutOf({
      body: para(
        `<w:r><w:t>Claim</w:t></w:r>` +
          `<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteReference w:id="2"/></w:r>` +
          `<w:r><w:t> and </w:t></w:r>` +
          `<w:r><w:endnoteReference w:id="1"/></w:r>` +
          `<w:r><w:footnoteReference w:id="99"/></w:r>` +
          `<w:r><w:footnoteReference/><w:endnoteReference/></w:r>`,
      ),
      footnotes: `
        <w:footnote w:id="-1" w:type="separator"><w:p><w:r><w:separator/></w:r></w:p></w:footnote>
        <w:footnote w:id="0" w:type="continuationSeparator"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>
        <w:footnote w:id="3" w:type="continuationNotice"><w:p>${run("Notice")}</w:p></w:footnote>
        <w:footnote/>
        <w:footnote w:id="2"><w:p><w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t>Note text</w:t></w:r></w:p></w:footnote>`,
      endnotes: `
        <w:endnote w:id="1"><w:p><w:r><w:endnoteRef/></w:r><w:r><w:t>End text</w:t></w:r></w:p></w:endnote>`,
    });
    const inlines = firstParagraph(layout).inlines;
    expect(inlines.map((each) => each.kind)).toStrictEqual([
      "TEXT",
      "NOTE",
      "TEXT",
      "NOTE",
    ]);
    const notes = inlines.filter(
      (inline): inline is Extract<DocxInline, { kind: "NOTE" }> =>
        inline.kind === "NOTE",
    );
    expect(notes.map((each) => each.label)).toStrictEqual(["1", "2"]);
    expect(layout.notes).toHaveLength(2);
    expect(layout.notes.map((each) => each.label)).toStrictEqual(["1", "2"]);
    expect(textInlines(layout.notes[0]?.blocks[0])[0]?.text).toBe("Note text");
    expect(textInlines(layout.notes[1]?.blocks[0])[0]?.text).toBe("End text");
  });

  it("uses the first section's page size, margins, header and footer", () => {
    const layout = layoutOf({
      body: `${wp("Body")}
        <w:sectPr>
          <w:pgSz w:w="12240" w:h="15840"/>
          <w:pgMar w:top="1440" w:right="1080" w:bottom="1800" w:left="720"/>
          <w:headerReference w:type="default" r:id="rHeader"/>
          <w:footerReference w:type="default" r:id="rFooter"/>
          <w:headerReference w:type="first" r:id="rIgnored"/>
        </w:sectPr>`,
      rels: `
        <Relationship Id="rHeader" Type="header" Target="header1.xml"/>
        <Relationship Id="rFooter" Type="footer" Target="word/footer1.xml"/>
        <Relationship Id="rIgnored" Type="header" Target="header9.xml"/>`,
      header: wp("Fund for Harbours"),
      footer: wp("Page footer"),
    });
    expect(layout.page).toEqual({
      widthPt: 612,
      heightPt: 792,
      marginTopPt: 72,
      marginRightPt: 54,
      marginBottomPt: 90,
      marginLeftPt: 36,
    });
    expect(textInlines(layout.header[0])[0]?.text).toBe("Fund for Harbours");
    expect(textInlines(layout.footer[0])[0]?.text).toBe("Page footer");
  });

  it("falls back to the body's header/footer reference and falls back from missing parts", () => {
    const layout = layoutOf({
      body: `${para(`<w:r><w:t>Section one</w:t></w:r>`, `<w:sectPr><w:type w:val="nextPage"/></w:sectPr>`)}
        ${wp("Section two")}
        <w:sectPr>
          <w:headerReference w:type="default" r:id="rHeader"/>
          <w:footerReference w:type="default" r:id="rMissingFile"/>
        </w:sectPr>`,
      rels: `
        <Relationship Id="rHeader" Type="header" Target="header1.xml"/>
        <Relationship Id="rMissingFile" Type="footer" Target="footer99.xml"/>`,
      header: wp("Shared header"),
    });
    expect(layout.pages).toHaveLength(2);
    expect(textInlines(firstParagraph(layout, 0))[0]?.text).toBe("Section one");
    expect(textInlines(firstParagraph(layout, 1))[0]?.text).toBe("Section two");
    expect(textInlines(layout.header[0])[0]?.text).toBe("Shared header");
    expect(layout.footer).toEqual([]);
  });

  it("does not break pages for a continuous following section", () => {
    const layout = layoutOf({
      body: `${para(`<w:r><w:t>Same page one</w:t></w:r>`, `<w:sectPr/>`)}
        ${wp("Same page two")}
        <w:sectPr><w:type w:val="continuous"/></w:sectPr>`,
    });
    expect(layout.pages).toHaveLength(1);
    expect(paragraphs(layout)).toHaveLength(2);
  });

  it("skips deleted section breaks and supports block wrappers", () => {
    const layout = layoutOf({
      body: `
        <w:del><w:p><w:pPr><w:sectPr/></w:pPr>${run("Deleted")}</w:p></w:del>
        <w:ins>${wp("Inserted paragraph")}</w:ins>
        <w:smartTag>${wp("Smart paragraph")}</w:smartTag>
        <w:sdt><w:sdtContent><w:tbl><w:tr><w:tc>${wp("In control table")}</w:tc></w:tr></w:tbl></w:sdtContent></w:sdt>`,
    });
    expect(
      paragraphs(layout).map((each) => textInlines(each)[0]?.text),
    ).toStrictEqual(["Inserted paragraph", "Smart paragraph"]);
    expect(tables(layout)).toHaveLength(1);
    expect(
      textInlines(tables(layout)[0]?.rows.at(0)?.at(0)?.blocks[0])[0]?.text,
    ).toBe("In control table");
  });
});

describe("limits and malformed details", () => {
  it("cuts a file with more than DOCX_MOST_BLOCKS blocks and counts tables", () => {
    const count = DOCX_MOST_BLOCKS + 1;
    const body = Array.from({ length: count }, () => wp("x")).join("");
    const layout = layoutOf({ body });
    expect(layout.cut).toBe(true);
    expect(paragraphs(layout)).toHaveLength(DOCX_MOST_BLOCKS);
    expect(layout.pages).toHaveLength(1);

    const exact = layoutOf({
      body: Array.from({ length: DOCX_MOST_BLOCKS }, () => wp("x")).join(""),
    });
    expect(exact.cut).toBe(false);
    expect(paragraphs(exact)).toHaveLength(DOCX_MOST_BLOCKS);
  });

  it("handles nested table blocks and text boxes inside tables toward the limit", () => {
    const layout = layoutOf({
      body: `<w:tbl><w:tr><w:tc>${wp("Cell")}<w:tbl><w:tr><w:tc>${wp("Inner")}</w:tc></w:tr></w:tbl></w:tc></w:tr></w:tbl>`,
    });
    expect(tables(layout)).toHaveLength(1);
    expect(tables(layout)[0]?.rows.at(0)?.at(0)?.blocks).toHaveLength(2);
  });

  it("skips malformed numeric attributes and unknown elements", () => {
    const layout = layoutOf({
      body: `<w:p><w:pPr><w:jc w:val="weird"/><w:ind w:left="bad" w:firstLine="bad"/><w:spacing w:before="bad" w:after="bad"/><w:outlineLvl w:val="bad"/></w:pPr><w:unknown/>${run("Text")}</w:p>`,
      styles: `<w:style><w:name w:val="No id"/></w:style>
        <w:style w:type="paragraph" w:styleId="NoName"/>
        <w:style w:type="paragraph" w:styleId="Default" w:default="1"><w:name w:val="Normal"/></w:style>`,
      numbering: `<w:abstractNum><w:lvl w:ilvl="bad"/></w:abstractNum><w:num><w:abstractNumId w:val="0"/></w:num>`,
      rels: `<Relationship Id="rEmpty"/><Relationship Id="rGood" Target="https://example.org"/>`,
    });
    expect(textInlines(firstParagraph(layout))[0]?.text).toBe("Text");
    expect(firstParagraph(layout).align).toBe("left");
    expect(layout.baseSizePt).toBe(11);
  });

  it("never shows hidden pictures or content frames when a paragraph is hidden", () => {
    const layout = layoutOf({
      body: para(
        `<w:r><w:rPr><w:vanish/></w:rPr><w:drawing><wp:inline><wp:txbxContent>${wp("Hidden box")}</wp:txbxContent></wp:inline></w:drawing></w:r>`,
      ),
    });
    expect(firstParagraph(layout).inlines).toEqual([]);
    expect(firstParagraph(layout).boxes).toEqual([]);
  });
});

describe("malformed and unusual parts", () => {
  it("tolerates missing default formatting children and empty font names", () => {
    const onlyParagraphDefaults = layoutOf({
      body: wp("Body"),
      styles: `<w:docDefaults><w:pPrDefault><w:pPr><w:jc w:val="left"/></w:pPr></w:pPrDefault></w:docDefaults>`,
    });
    expect(firstParagraph(onlyParagraphDefaults).align).toBe("left");

    const emptyDefaults = layoutOf({
      body: wp("Body"),
      styles: `<w:docDefaults><w:rPrDefault/><w:pPrDefault/></w:docDefaults>`,
    });
    expect(emptyDefaults.baseSizePt).toBe(11);
    expect(emptyDefaults.font).toBeNull();

    const sizeOnly = layoutOf({
      body: wp("Body"),
      styles: `<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="24"/></w:rPr></w:rPrDefault></w:docDefaults>`,
    });
    expect(sizeOnly.baseSizePt).toBe(12);
    expect(sizeOnly.font).toBeNull();

    const invalidDefaults = layoutOf({
      body: wp("Body"),
      styles: `<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="0"/><w:rFonts w:hAnsi="Arial"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>`,
    });
    expect(invalidDefaults.baseSizePt).toBe(11);
    expect(invalidDefaults.font).toBeNull();
  });

  it("handles malformed styles, paragraph properties, run properties and numbering", () => {
    const layout = layoutOf({
      body: `<w:p>
        <w:pPr>
          <w:pStyle w:val="Orphan"/>
          <w:jc w:val="left"/>
          <w:ind w:left=""/>
          <w:spacing w:before=""/>
          <w:numPr> <w:numId/> <w:ilvl w:val="bad"/> </w:numPr>
        </w:pPr>
        <w:r>
          <w:rPr>
            <w:sz w:val="0"/>
            <w:color/>
            <w:highlight/>
            <w:rFonts w:cs="X"/>
            <w:unknown/>
            <w:sz w:val="24"/>
          </w:rPr>
          <w:t>Text</w:t>
        </w:r>
      </w:p>`,
      styles: `
        <w:style w:styleId="Untyped"/>
        <w:style w:type="paragraph" w:styleId="Orphan"><w:basedOn w:val="Missing"/></w:style>`,
      numbering: `
        <w:abstractNum w:abstractNumId="0">
          <w:lvl w:ilvl="bad"/>
          <w:lvl w:ilvl="1"><w:rPr><w:rFonts w:hAnsi="Symbol"/></w:rPr></w:lvl>
          <w:lvl w:ilvl="2"><w:rPr><w:rFonts w:cs="X"/></w:rPr></w:lvl>
        </w:abstractNum>
        <w:num w:numId="1">
          <w:abstractNumId w:val="0"/>
          <w:lvlOverride w:ilvl="bad"><w:startOverride w:val="2"/></w:lvlOverride>
          <w:lvlOverride w:ilvl="0"><w:startOverride w:val="bad"/></w:lvlOverride>
        </w:num>
        <w:num w:numId="2"/>`,
    });
    const paragraph = firstParagraph(layout);
    expect(paragraph.align).toBe("left");
    expect(paragraph.label).toBeNull();
    expect(textInlines(paragraph)[0]?.style.sizePt).toBe(12);
  });

  it("parses direct XML parts and lowercase relationship ids", () => {
    const layout = layoutOf({
      body:
        para(
          `<w:hyperlink r:id="rLower"><w:r><w:t>Link</w:t></w:r></w:hyperlink>` +
            `<w:r><w:footnoteReference w:id="1"/><w:endnoteReference w:id="1"/></w:r>`,
          `<w:pStyle w:val="Direct"/><w:numPr><w:numId w:val="1"/></w:numPr>`,
        ) +
        `<w:sectPr><w:headerReference w:type="default" r:id="rH"/></w:sectPr>`,
      parts: {
        "word/styles.xml": `${XML}<w:style w:type="paragraph" w:styleId="Direct"><w:name w:val="Direct"/><w:rPr><w:i/></w:rPr></w:style>`,
        "word/numbering.xml": `${XML}<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`,
        "word/_rels/document.xml.rels": `${XML}<Relationship id="rLower" Target="https://example.org" TargetMode="External"/><Relationship Id="rH" Type="header" Target="/word/header1.xml"/>`,
        "word/footnotes.xml": `${XML}<w:footnote w:id="1">${wp("Raw note")}</w:footnote>`,
        "word/endnotes.xml": `${XML}<w:endnote w:id="1">${wp("Raw end")}</w:endnote>`,
        "word/header1.xml": `${XML}${wp("Raw header")}`,
      },
    });
    const paragraph = firstParagraph(layout);
    expect(paragraph.label).toBe("1.");
    expect(textInlines(paragraph)[0]).toMatchObject({
      text: "Link",
      href: "https://example.org",
      style: { italic: true },
    });
    expect(layout.notes.map((note) => note.label)).toStrictEqual(["1", "2"]);
    expect(textInlines(layout.notes[0]?.blocks[0])[0]?.text).toBe("Raw note");
    expect(textInlines(layout.header[0])[0]?.text).toBe("Raw header");
  });

  it("handles partial page margins and bad header references", () => {
    const layout = layoutOf({
      body: `${wp("Body")}
        <w:sectPr>
          <w:pgSz w:w="0" w:h="bad"/>
          <w:pgMar w:top="bad" w:right="" w:left="720"/>
          <w:headerReference w:type="default"/>
          <w:headerReference r:id="rMissing"/>
          <w:headerReference w:type="default" r:id="rMissing"/>
          <w:headerReference w:type="default" r:id="rExternal"/>
        </w:sectPr>`,
      rels: `<Relationship Id="rExternal" Target="header1.xml" TargetMode="External"/>`,
    });
    expect(layout.page).toEqual({
      widthPt: 595.3,
      heightPt: 841.9,
      marginTopPt: 70.9,
      marginRightPt: 70.9,
      marginBottomPt: 70.9,
      marginLeftPt: 36,
    });
    expect(layout.header).toEqual([]);
  });

  it("treats a section break with no following section as a page break", () => {
    const layout = layoutOf({
      body: `${para(`<w:r><w:t>Before</w:t></w:r>`, `<w:sectPr/>`)}${wp("After")}`,
    });
    expect(layout.pages).toHaveLength(2);
    expect(textInlines(firstParagraph(layout, 1))[0]?.text).toBe("After");
  });

  it("handles empty configurable labels, zero starts and unknown numbering formats", () => {
    const layout = layoutOf({
      body: [
        para(
          `<w:r><w:t>Nested first</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>With none</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="1"/><w:numId w:val="2"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Ordinal</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="2"/><w:numId w:val="2"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Letter zero</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="3"/><w:numId w:val="2"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Roman zero</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="4"/><w:numId w:val="2"/></w:numPr>`,
        ),
        para(
          `<w:r><w:t>Empty bullet</w:t></w:r>`,
          `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr>`,
        ),
      ],
      numbering: `
        <w:abstractNum w:abstractNumId="0">
          <w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1"/></w:lvl>
          <w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%1.%2."/></w:lvl>
        </w:abstractNum>
        <w:abstractNum w:abstractNumId="1">
          <w:lvl w:ilvl="0"><w:numFmt w:val="none"/><w:lvlText w:val="%1"/></w:lvl>
          <w:lvl w:ilvl="1"><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2.%9."/></w:lvl>
          <w:lvl w:ilvl="2"><w:numFmt w:val="ordinal"/><w:lvlText w:val="%3"/></w:lvl>
          <w:lvl w:ilvl="3"><w:start w:val="0"/><w:numFmt w:val="lowerLetter"/><w:lvlText w:val="%4"/></w:lvl>
          <w:lvl w:ilvl="4"><w:start w:val="0"/><w:numFmt w:val="lowerRoman"/><w:lvlText w:val="%5"/></w:lvl>
        </w:abstractNum>
        <w:abstractNum w:abstractNumId="2">
          <w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl>
        </w:abstractNum>
        <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
        <w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
        <w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num>`,
    });
    expect(paragraphs(layout).map((each) => each.label)).toStrictEqual([
      "1.a.",
      ".1.%9.",
      "1",
      "0",
      "0",
      "•",
    ]);
  });

  it("normalises image paths and ignores escaping or extensionless targets", () => {
    const png = new Uint8Array([7]);
    const layout = layoutOf({
      body: para(
        `<w:r>${drawingPicture("rAbs", "", "")}</w:r>` +
          `<w:r>${drawingPicture("rWeird", "", "")}</w:r>` +
          `<w:r>${drawingPicture("rNoExt", "", "")}</w:r>` +
          `<w:r>${drawingPicture("rOutside", "", "")}</w:r>` +
          `<w:r>${drawingPicture("rEmpty", "", "")}</w:r>`,
      ),
      rels: `
        <Relationship Id="rAbs" Type="image" Target="/word/media/image1.png"/>
        <Relationship Id="rWeird" Type="image" Target="media//./sub/../image1.png"/>
        <Relationship Id="rNoExt" Type="image" Target="media/noext"/>
        <Relationship Id="rOutside" Type="image" Target="../../outside.png"/>
        <Relationship Id="rEmpty" Type="image" Target=" "/>`,
      parts: { "word/media/image1.png": png },
    });
    const pictures = firstParagraph(layout).inlines.filter(
      (inline): inline is Extract<DocxInline, { kind: "PICTURE" }> =>
        inline.kind === "PICTURE",
    );
    expect(pictures).toHaveLength(2);
    expect(
      pictures.every((each) => each.picture === "word/media/image1.png"),
    ).toBe(true);
  });

  it("shows content controls and inserted blocks inside table cells", () => {
    const layout = layoutOf({
      body: `<w:tbl><w:tr><w:tc><w:sdt><w:sdtContent>${wp("Cell control")}</w:sdtContent></w:sdt><w:sdt/><w:ins>${wp("Cell inserted")}</w:ins></w:tc></w:tr></w:tbl>`,
    });
    const cell = tables(layout)[0]?.rows.at(0)?.at(0);
    expect(
      cell?.blocks.map((block) => textInlines(block)[0]?.text),
    ).toStrictEqual(["Cell control", "Cell inserted"]);
  });

  it("counts a table's own block and its cells toward the limit", () => {
    const body = `<w:tbl><w:tr><w:tc>${Array.from(
      { length: DOCX_MOST_BLOCKS },
      () => wp("x"),
    ).join("")}</w:tc></w:tr></w:tbl>${wp("After")}`;
    const layout = layoutOf({ body });
    expect(layout.cut).toBe(true);
    expect(tables(layout)).toHaveLength(1);
    expect(tables(layout)[0]?.rows.at(0)?.at(0)?.blocks).toHaveLength(
      DOCX_MOST_BLOCKS - 1,
    );
    expect(paragraphs(layout)).toHaveLength(0);
  });

  it("reads a header's pictures and a note's links through their own relationships", () => {
    const drawing = (id: string) =>
      `<w:r><w:drawing><wp:inline><wp:extent cx="952500" cy="476250"/><wp:docPr id="1" name="Logo" descr="Fund logo"/><a:graphic><a:graphicData><a:blip r:embed="${id}"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    const rels = (inner: string) =>
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${inner}</Relationships>`;
    const layout = layoutOf({
      // The body and the header both call their picture rId1, as Word does.
      body:
        para(drawing("rId1")) +
        para(
          `<w:r><w:t>Claim</w:t></w:r><w:r><w:footnoteReference w:id="2"/></w:r>`,
        ) +
        `<w:sectPr><w:headerReference w:type="default" r:id="rHead"/></w:sectPr>`,
      rels: `<Relationship Id="rId1" Target="media/body.png"/><Relationship Id="rHead" Target="header1.xml"/><Relationship Id="rLink" Target="https://body.example" TargetMode="External"/>`,
      header: para(drawing("rId1")),
      footnotes: `<w:footnote w:id="2">${para(`<w:hyperlink r:id="rLink"><w:r><w:t>Guide</w:t></w:r></w:hyperlink>`)}</w:footnote>`,
      parts: {
        "word/media/body.png": new Uint8Array([1]),
        "word/media/logo.png": new Uint8Array([2]),
        "word/_rels/header1.xml.rels": rels(
          `<Relationship Id="rId1" Target="media/logo.png"/>`,
        ),
        "word/_rels/footnotes.xml.rels": rels(
          `<Relationship Id="rLink" Target="https://notes.example/guide" TargetMode="External"/>`,
        ),
      },
    });
    const pictureOf = (paragraph: DocxParagraph | undefined) =>
      paragraph?.inlines.find((inline) => inline.kind === "PICTURE");
    expect(pictureOf(firstParagraph(layout))).toMatchObject({
      picture: "word/media/body.png",
    });
    expect(
      pictureOf(layout.header[0] as DocxParagraph | undefined),
    ).toMatchObject({ picture: "word/media/logo.png", alt: "Fund logo" });
    expect(Object.keys(layout.pictures).toSorted()).toStrictEqual([
      "word/media/body.png",
      "word/media/logo.png",
    ]);
    expect(
      textInlines(layout.notes[0]?.blocks[0] as DocxParagraph | undefined)[0],
    ).toMatchObject({ text: "Guide", href: "https://notes.example/guide" });
  });

  it("keeps every size a file gives within what a page can show", () => {
    const layout = layoutOf({
      body:
        para(
          `<w:r><w:rPr><w:sz w:val="100000"/></w:rPr><w:t>Huge</w:t></w:r>`,
          `<w:ind w:left="900000" w:hanging="900000"/><w:spacing w:before="900000" w:after="900000"/>`,
        ) +
        `<w:sectPr><w:pgSz w:w="99999999" w:h="99999999"/><w:pgMar w:top="99999999" w:right="99999999" w:bottom="0" w:left="99999999"/></w:sectPr>`,
      styles: `<w:docDefaults><w:rPrDefault><w:rPr><w:sz w:val="9000"/></w:rPr></w:rPrDefault></w:docDefaults>`,
    });
    const paragraph = firstParagraph(layout);
    expect(textInlines(paragraph)[0]?.style.sizePt).toBe(144);
    expect(paragraph).toMatchObject({
      indentPt: 432,
      firstLinePt: -216,
      spaceBeforePt: 144,
      spaceAfterPt: 144,
    });
    expect(layout.baseSizePt).toBe(72);
    expect(layout.page.widthPt).toBe(2000);
    expect(layout.page.heightPt).toBe(3000);
    expect(layout.page.marginLeftPt).toBeCloseTo(2000 / 3);
    expect(layout.page.marginTopPt).toBe(1000);
    expect(layout.page.marginBottomPt).toBe(0);
  });

  describe("legacy form fields", () => {
    const run = (inner: string) => `<w:r>${inner}</w:r>`;
    const begin = (data = "") =>
      run(`<w:fldChar w:fldCharType="begin">${data}</w:fldChar>`);
    const code = (text: string) =>
      run(`<w:instrText xml:space="preserve"> ${text} </w:instrText>`);
    const separate = run(`<w:fldChar w:fldCharType="separate"/>`);
    const end = run(`<w:fldChar w:fldCharType="end"/>`);
    const blank = "\u2002\u2002\u2002";
    const textField = (result: string) =>
      begin(`<w:ffData><w:name w:val="Text1"/><w:textInput/></w:ffData>`) +
      code("FORMTEXT") +
      separate +
      run(`<w:t xml:space="preserve">${result}</w:t>`) +
      end;
    const checkBox = (data: string) =>
      begin(
        `<w:ffData><w:checkBox><w:sizeAuto/>${data}</w:checkBox></w:ffData>`,
      ) +
      code("FORMCHECKBOX") +
      end;
    const form = [
      para(
        run(`<w:t xml:space="preserve">Company name: </w:t>`) +
          textField(blank) +
          run(`<w:t xml:space="preserve"> Page </w:t>`) +
          begin() +
          code("PAGE") +
          separate +
          run(`<w:t>3</w:t>`) +
          end,
      ),
      para(
        checkBox(`<w:default w:val="0"/><w:checked/>`) +
          checkBox(`<w:default w:val="1"/>`) +
          checkBox(`<w:default w:val="1"/><w:checked w:val="0"/>`) +
          checkBox(""),
      ),
      para(
        begin(
          `<w:ffData><w:ddList><w:result w:val="1"/><w:listEntry w:val="Small"/><w:listEntry w:val="Medium"/></w:ddList></w:ffData>`,
        ) +
          code("FORMDROPDOWN") +
          end +
          begin(
            `<w:ffData><w:ddList><w:result w:val="9"/><w:listEntry w:val="First"/></w:ddList></w:ffData>`,
          ) +
          end +
          begin(`<w:ffData><w:ddList/></w:ffData>`) +
          end,
      ),
      // A field a file never ends must not shade the next paragraph.
      para(textField("Open").replace(end, "")),
      para(run(`<w:t>After</w:t>`) + end),
    ];

    it("shades fill-in text and draws checkboxes and chosen entries", () => {
      const layout = layoutOf({ body: form });
      const [filled, boxes, lists, open, after] = paragraphs(layout).map(
        (paragraph) => textInlines(paragraph),
      );
      expect(
        filled.map((inline) => [inline.text, inline.style.background]),
      ).toStrictEqual([
        ["Company name: ", null],
        [blank, "D9D9D9"],
        [" Page 3", null],
      ]);
      expect(boxes.map((inline) => inline.text)).toStrictEqual([
        "\u2612\u2612\u2610\u2610",
      ]);
      expect(boxes[0]?.style.background).toBe("D9D9D9");
      expect(lists.map((inline) => inline.text)).toStrictEqual(["MediumFirst"]);
      expect(open[0]?.style.background).toBe("D9D9D9");
      expect(after[0]?.style.background).toBeNull();
    });

    it("keeps a run's own shading and follows the file's shading setting", () => {
      const own = para(
        begin(`<w:ffData><w:textInput/></w:ffData>`) +
          separate +
          run(
            `<w:rPr><w:shd w:val="clear" w:fill="FFFF00"/></w:rPr><w:t>Kept</w:t>`,
          ) +
          end,
      );
      const shaded = layoutOf({ body: own });
      expect(textInlines(firstParagraph(shaded))[0]?.style.background).toBe(
        "FFFF00",
      );
      const settings = (inner: string) => ({
        "word/settings.xml": `${XML}<w:settings ${NS}>${inner}</w:settings>`,
      });
      const plain = layoutOf({
        body: form,
        parts: settings(`<w:doNotShadeFormData/>`),
      });
      const [filled, boxes] = paragraphs(plain).map((paragraph) =>
        textInlines(paragraph),
      );
      // Unshaded, the field reads as part of the line around it.
      expect(filled.map((inline) => inline.text)).toStrictEqual([
        `Company name: ${blank} Page 3`,
      ]);
      expect(filled[0]?.style.background).toBeNull();
      expect(boxes[0]).toMatchObject({ text: "\u2612\u2612\u2610\u2610" });
      expect(boxes[0]?.style.background).toBeNull();
      const on = layoutOf({
        body: form,
        parts: settings(`<w:doNotShadeFormData w:val="0"/>`),
      });
      expect(textInlines(paragraphs(on)[0])[1]?.style.background).toBe(
        "D9D9D9",
      );
      const stray = layoutOf({
        body: para(end + separate + run("<w:t>x</w:t>")),
      });
      expect(
        textInlines(firstParagraph(stray))[0]?.style.background,
      ).toBeNull();
    });
  });
});
