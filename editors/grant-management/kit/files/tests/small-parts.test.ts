import { describe, expect, it } from "vitest";
import { charsetInHtml } from "../decode-text.js";
import { decodeHtml } from "../index.js";
import {
  charsetOf,
  decodeText,
  extensionOf,
  kindOfFile,
  mediaTypeOf,
  normalizeText,
  PROBLEMS,
  problemCode,
} from "../index.js";
import { childrenNamed, firstNamed, parseXml, textOf } from "../xml.js";
import { utf8 } from "./fixtures.js";

const code = (...points: number[]) => String.fromCodePoint(...points);

describe("kindOfFile", () => {
  it("goes by the end of the name", () => {
    expect(kindOfFile("JR_P2_2026.pdf")).toBe("PDF");
    expect(kindOfFile("Form.DOCX")).toBe("DOCX");
    expect(kindOfFile("template.dotx")).toBe("DOCX");
    expect(kindOfFile("Financial-plan_2026-1.xlsx")).toBe("XLSX");
    expect(kindOfFile("macro.xlsm")).toBe("XLSX");
    expect(kindOfFile("index.html")).toBe("HTML");
    expect(kindOfFile("page.htm")).toBe("HTML");
    expect(kindOfFile("notes.txt")).toBe("TEXT");
    expect(kindOfFile("notes.md")).toBe("TEXT");
    expect(kindOfFile("notes.MARKDOWN")).toBe("TEXT");
    expect(kindOfFile("winners.csv")).toBe("TEXT");
    expect(kindOfFile("Presentation_text.doc")).toBe("DOC");
    expect(kindOfFile("logo.png")).toBe("UNKNOWN");
    expect(kindOfFile("")).toBe("UNKNOWN");
  });

  it("reads the name out of a web address", () => {
    expect(
      kindOfFile("https://funder.example/files/guide.pdf?v=2#page=27"),
    ).toBe("PDF");
    expect(kindOfFile("https://funder.example/v1.2/calls")).toBe("UNKNOWN");
    expect(extensionOf(" a/b.c/Call.PDF ")).toBe("pdf");
    expect(extensionOf("a.b/readme")).toBe("");
  });

  it("goes by the media type when the name says nothing", () => {
    expect(kindOfFile("download", "application/pdf")).toBe("PDF");
    expect(
      kindOfFile(
        "download.php?id=3",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ),
    ).toBe("DOCX");
    expect(
      kindOfFile(
        "x",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ),
    ).toBe("XLSX");
    expect(kindOfFile("calls", "Text/HTML; charset=UTF-8")).toBe("HTML");
    expect(kindOfFile("calls", "application/xhtml+xml")).toBe("HTML");
    expect(kindOfFile("export", "text/csv")).toBe("TEXT");
    expect(kindOfFile("notes", "text/markdown")).toBe("TEXT");
    expect(kindOfFile("data", "application/json")).toBe("TEXT");
    expect(kindOfFile("old", "application/msword")).toBe("DOC");
    expect(kindOfFile("blob", "application/octet-stream")).toBe("UNKNOWN");
    expect(kindOfFile("blob", null)).toBe("UNKNOWN");
  });

  it("trusts the name over the media type, since servers mislabel downloads", () => {
    expect(kindOfFile("call.pdf", "application/octet-stream")).toBe("PDF");
    expect(kindOfFile("call.pdf", "text/html")).toBe("PDF");
  });

  it("takes a media type apart", () => {
    expect(mediaTypeOf(" Text/HTML ; charset=utf-8")).toBe("text/html");
    expect(mediaTypeOf(null)).toBe("");
    expect(mediaTypeOf()).toBe("");
    expect(charsetOf('text/html; charset="Windows-1250"')).toBe("Windows-1250");
    expect(charsetOf("text/html;charset=utf-8; boundary=x")).toBe("utf-8");
    expect(charsetOf("text/html")).toBeNull();
    expect(charsetOf(null)).toBeNull();
    expect(charsetOf()).toBeNull();
  });
});

describe("decodeText", () => {
  it("reads UTF-8, with or without a byte order mark", () => {
    expect(decodeText(utf8("pravočasno"))).toBe("pravočasno");
    expect(
      decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8("Višina")])),
    ).toBe("Višina");
  });

  it("reads UTF-16 by its byte order mark, whatever charset was named", () => {
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x0d, 0x01]), "utf-8")).toBe(
      "č",
    );
    expect(decodeText(new Uint8Array([0xfe, 0xff, 0x01, 0x0d]))).toBe("č");
  });

  it("falls back to Windows-1250 when the bytes aren't UTF-8", () => {
    const bytes = new Uint8Array([0x5a, 0x61, 0xe8, 0x65, 0x74, 0x65, 0x6b]);
    expect(decodeText(bytes)).toBe("Začetek");
    expect(decodeText(bytes, "no-such-charset")).toBe("Začetek");
    expect(decodeText(bytes, "iso-8859-2")).toBe("Začetek");
  });

  it("reads a web page by the charset the server names, then by its own", () => {
    const bytes = new Uint8Array([
      ...utf8('<meta charset="iso-8859-2"><p>Za'),
      0xe8,
      ...utf8("etek</p>"),
    ]);
    expect(decodeHtml(bytes)).toContain("Začetek");
    expect(decodeHtml(bytes, "text/html; charset=windows-1250")).toContain(
      "Začetek",
    );
    expect(decodeHtml(bytes, "text/html; charset=iso-8859-1")).toContain(
      "Zaèetek",
    );
  });

  it("finds the charset a web page names", () => {
    expect(charsetInHtml(utf8('<meta charset="windows-1250">'))).toBe(
      "windows-1250",
    );
    expect(
      charsetInHtml(
        utf8(
          '<META http-equiv="Content-Type" content="text/html; charset=ISO-8859-2">',
        ),
      ),
    ).toBe("ISO-8859-2");
    expect(
      charsetInHtml(utf8("<html><body>charset=x</body></html>")),
    ).toBeNull();
  });
});

describe("normalizeText", () => {
  it("gives č, š and ž one encoding", () => {
    const apart = `pravoc${code(0x30c)}asno, Vis${code(0x30c)}ina, Z${code(0x30c)}ivljenjepis`;
    expect(apart).not.toBe("pravočasno, Višina, Življenjepis");
    expect(normalizeText(apart)).toBe("pravočasno, Višina, Življenjepis");
  });

  it("spells out joined letters and drops what can't be seen", () => {
    expect(
      normalizeText(
        `${code(0xfb01)}nance, o${code(0xfb03)}ce, e${code(0xfb00)}ort, ${code(0xfb02)}ow, ba${code(0xfb04)}e, ${code(0xfb05)}, ${code(0xfb06)}`,
      ),
    ).toBe("finance, office, effort, flow, baffle, st, st");
    expect(
      normalizeText(
        `${code(0xfeff)}regis${code(0xad)}tri${code(0x200b)}rano${code(0x2060)} ${code(0)}${code(7)}da`,
      ),
    ).toBe("registrirano da");
  });

  it("keeps line breaks, tabs and hyphens, and tidies the spaces around them", () => {
    expect(
      normalizeText(
        `  First${code(0xa0)}line ${code(0x202f)} here  \r\n\tindented\ta ${code(0x2009)}\t b  \rregistri-\n  rano\f\n\n\n\nnew${code(0x2028)}page${code(0x2029)}end\v.  `,
      ),
    ).toBe(
      "First line here\n\tindented\ta\tb\nregistri-\nrano\n\nnew\npage\nend\n.",
    );
    expect(normalizeText("")).toBe("");
    expect(normalizeText(" \n\t ")).toBe("");
  });

  it("keeps typographic quotes and dashes as the file has them", () => {
    const text = `The ${code(0x201c)}lead partner${code(0x201d)} signs ${code(0x2013)} today`;
    expect(normalizeText(text)).toBe(text);
  });
});

describe("parseXml", () => {
  it("reads elements, attributes and text, without prefixes", () => {
    const root = parseXml(
      `<?xml version="1.0"?><!DOCTYPE x><!-- note --><w:doc xmlns:w="urn:w" w:id='7' plain = "a &amp; b"><w:p>one <w:b>two</w:b> three</w:p><w:empty w:val="1"/><![CDATA[<raw> & text]]></w:doc>`,
    );
    const [doc] = childrenNamed(root, "doc");
    expect(doc.attributes).toStrictEqual({
      w: "urn:w",
      id: "7",
      plain: "a & b",
    });
    expect(textOf(doc)).toBe("one two three<raw> & text");
    expect(textOf(doc, new Set(["b"]))).toBe("one  three<raw> & text");
    expect(firstNamed(root, "b")?.children).toStrictEqual(["two"]);
    expect(firstNamed(root, "empty")).toStrictEqual({
      name: "empty",
      attributes: { val: "1" },
      children: [],
    });
    expect(firstNamed(root, "missing")).toBeNull();
    expect(childrenNamed(root, "p")).toStrictEqual([]);
  });

  it("decodes entities, and leaves an unknown one as written", () => {
    const root = parseXml(
      "<t>&lt;a&gt; &quot;b&quot; &apos;c&apos; &#269; &#x10D; &#X161; &nbsp; &#0; &#x110000; &#99999999;</t>",
    );
    expect(textOf(root)).toBe(
      "<a> \"b\" 'c' č č š &nbsp; &#0; &#x110000; &#99999999;",
    );
  });

  it("gets through XML that isn't well formed", () => {
    const root = parseXml("lead<a><b>one</c></a></zzz><d>two");
    expect(textOf(root)).toBe("leadonetwo");
    expect(childrenNamed(root, "d")).toHaveLength(1);
    expect(parseXml("")).toStrictEqual({
      name: "#root",
      attributes: {},
      children: [],
    });
  });
});

describe("the code of a stored problem", () => {
  it("finds the code of a sentence it stored, and none for another", () => {
    expect(problemCode(` ${PROBLEMS.pdfScan} `)).toBe("pdfScan");
    expect(problemCode("Something else went wrong.")).toBeNull();
    expect(problemCode(PROBLEMS.zipNoReadableFiles)).toBe("zipNoReadableFiles");
    expect(problemCode(PROBLEMS.zipTooManyFiles)).toBe("zipTooManyFiles");
  });
});
