import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type {
  DocxBlock,
  DocxCell,
  DocxInline,
  DocxLayout,
  DocxParagraph,
  DocxRunStyle,
  DocxTable,
} from "../../lib/docx-view.js";
import { strings } from "../../ui/strings.js";
import { DocxView } from "../DocxView.js";

const baseRun = (overrides: Partial<DocxRunStyle> = {}): DocxRunStyle => ({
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
  ...overrides,
});

const textRun = (
  text: string,
  style: Partial<DocxRunStyle> = {},
  href: string | null = null,
): DocxInline => ({ kind: "TEXT", text, style: baseRun(style), href });

const paragraph = (overrides: Partial<DocxParagraph> = {}): DocxParagraph => ({
  kind: "PARAGRAPH",
  inlines: [textRun("Sample paragraph text.")],
  align: "left",
  heading: null,
  label: null,
  indentPt: 0,
  firstLinePt: 0,
  spaceBeforePt: 0,
  spaceAfterPt: 0,
  background: null,
  boxes: [],
  ...overrides,
});

const cell = (overrides: Partial<DocxCell> = {}): DocxCell => ({
  blocks: [],
  colSpan: 1,
  rowSpan: 1,
  background: null,
  borders: { top: "thin", right: "thin", bottom: "thin", left: "thin" },
  verticalAlign: "top",
  ...overrides,
});

const layout = (overrides: Partial<DocxLayout> = {}): DocxLayout => ({
  pages: [{ blocks: [paragraph()] }],
  header: [],
  footer: [],
  notes: [],
  page: {
    widthPt: 612,
    heightPt: 792,
    marginTopPt: 72,
    marginRightPt: 72,
    marginBottomPt: 72,
    marginLeftPt: 72,
  },
  baseSizePt: 11,
  font: "Example Sans",
  pictures: {},
  cut: false,
  ...overrides,
});

const render = (
  value: DocxLayout,
  pictureUrls: Record<string, string> = {},
): string =>
  renderToStaticMarkup(<DocxView layout={value} pictureUrls={pictureUrls} />);

describe("DocxView", () => {
  it("gives two pages two labelled sections", () => {
    const html = render(
      layout({
        pages: [
          { blocks: [paragraph({ inlines: [textRun("First page text.")] })] },
          { blocks: [paragraph({ inlines: [textRun("Second page text.")] })] },
        ],
      }),
    );
    expect(html.match(/<section/g)).toHaveLength(2);
    expect(html).toMatch(/<section[^>]*aria-label="Page 1"/);
    expect(html).toMatch(/<section[^>]*aria-label="Page 2"/);
    expect(html).toContain("First page text.");
    expect(html).toContain("Second page text.");
  });

  it("shows the header and footer on each sheet", () => {
    const html = render(
      layout({
        pages: [
          { blocks: [paragraph({ inlines: [textRun("Page one body.")] })] },
          { blocks: [paragraph({ inlines: [textRun("Page two body.")] })] },
        ],
        header: [paragraph({ inlines: [textRun("Header of the form")] })],
        footer: [paragraph({ inlines: [textRun("Footer of the form")] })],
      }),
    );
    expect(html.match(/Header of the form/g)).toHaveLength(2);
    expect(html.match(/Footer of the form/g)).toHaveLength(2);
  });

  it("turns run styles into inline CSS", () => {
    const html = render(
      layout({
        pages: [
          {
            blocks: [
              paragraph({
                inlines: [
                  textRun("Styled text", {
                    bold: true,
                    italic: true,
                    underline: true,
                    strike: true,
                    sizePt: 14,
                    color: "123456",
                    background: "abcdef",
                    caps: "all",
                    prompt: true,
                  }),
                  textRun("Small caps", { caps: "small" }),
                  textRun("Upper mark", { position: "super" }),
                  textRun("Lower mark", { position: "sub", sizePt: 20 }),
                ],
              }),
            ],
          },
        ],
      }),
    );
    expect(html).toContain("font-weight:bold");
    expect(html).toContain("font-style:italic");
    expect(html).toContain("text-decoration:underline line-through");
    expect(html).toContain("font-size:14pt");
    expect(html).toContain("color:#123456");
    expect(html).toContain("background-color:#abcdef");
    expect(html).toContain("text-transform:uppercase");
    expect(html).toContain("opacity:0.55");
    expect(html).toContain("font-variant:small-caps");
    expect(html).toContain("vertical-align:super");
    expect(html).toContain("font-size:8.25pt");
    expect(html).toContain("vertical-align:sub");
    expect(html).toContain("font-size:15pt");
  });

  it("opens links in a new tab without a referrer", () => {
    const html = render(
      layout({
        pages: [
          {
            blocks: [
              paragraph({
                inlines: [
                  textRun("Open the form", {}, "https://example.org/apply"),
                ],
              }),
            ],
          },
        ],
      }),
    );
    expect(html).toMatch(
      /<a[^>]*href="https:\/\/example\.org\/apply"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
    );
  });

  it("uses the URL passed in for a picture and names a picture with no description", () => {
    const html = render(
      layout({
        pages: [
          {
            blocks: [
              paragraph({
                inlines: [
                  {
                    kind: "PICTURE",
                    picture: "logo",
                    widthPx: 120,
                    heightPx: 60,
                    alt: "",
                  },
                  {
                    kind: "PICTURE",
                    picture: "sign",
                    widthPx: null,
                    heightPx: null,
                    alt: "Alder mark",
                  },
                ],
              }),
            ],
          },
        ],
      }),
      {
        logo: "blob:example-logo",
        sign: "blob:example-sign",
      },
    );
    expect(html).toContain('src="blob:example-logo"');
    expect(html).toContain('alt="Picture"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain("max-width:100%");
    expect(html).toContain("height:auto");
    expect(html).toContain("width:120px");
    expect(html).toContain('src="blob:example-sign"');
    expect(html).toContain('alt="Alder mark"');
  });

  it("draws a table with a colgroup, spans and borders", () => {
    const table: DocxTable = {
      kind: "TABLE",
      columns: [60, 40],
      rows: [
        [
          cell({
            colSpan: 2,
            background: "eeeeee",
            verticalAlign: "middle",
            blocks: [paragraph({ inlines: [textRun("Table heading row.")] })],
          }),
        ],
        [
          cell({
            rowSpan: 2,
            borders: {
              top: "thick",
              right: "none",
              bottom: "thin",
              left: "thick",
            },
            blocks: [paragraph({ inlines: [textRun("Side cell.")] })],
          }),
          cell({
            blocks: [paragraph({ inlines: [textRun("Right cell.")] })],
          }),
        ],
        [
          cell({
            blocks: [paragraph({ inlines: [textRun("Lower right cell.")] })],
          }),
        ],
      ],
    };
    const blocks: DocxBlock[] = [table];
    const html = render(layout({ pages: [{ blocks }] }));
    expect(html).toContain('class="gm-docx__table-wrap"');
    expect(html).toContain("<colgroup>");
    expect(html).toContain('style="width:60%"');
    expect(html).toContain('style="width:40%"');
    expect(html).toMatch(/colspan="2"|colSpan="2"/);
    expect(html).toMatch(/rowspan="2"|rowSpan="2"/);
    expect(html).toContain("table-layout:auto");
    expect(html).toContain("width:100%");
    expect(html).toContain("border-top:2px solid #3f3f3f");
    expect(html).toContain("border-right:none");
    expect(html).toContain("border-bottom:1px solid #3f3f3f");
    expect(html).toContain("border-left:2px solid #3f3f3f");
    expect(html).toContain("background-color:#eeeeee");
    expect(html).toContain("vertical-align:middle");
    expect(html).toContain("Table heading row.");
    expect(html).toContain("Lower right cell.");
  });

  it("renders a label in the hanging indent and a heading under the dialog title", () => {
    const html = render(
      layout({
        pages: [
          {
            blocks: [
              paragraph({
                heading: 1,
                label: "1.",
                indentPt: 24,
                firstLinePt: -12,
                inlines: [textRun("Eligibility rules")],
              }),
            ],
          },
        ],
      }),
    );
    expect(html).toContain('role="heading"');
    expect(html).toContain('aria-level="3"');
    expect(html).toContain("font-size:17.6pt");
    expect(html).toContain("font-weight:bold");
    expect(html).toContain("margin-left:24pt");
    expect(html).toContain("text-indent:-12pt");
    expect(html).toContain("width:12pt");
    const labelAt = html.indexOf(">1.<");
    const textAt = html.indexOf("Eligibility rules");
    expect(labelAt).toBeGreaterThan(-1);
    expect(textAt).toBeGreaterThan(labelAt);
  });

  it("renders notes after the sheets", () => {
    const html = render(
      layout({
        pages: [
          { blocks: [paragraph({ inlines: [textRun("First page.")] })] },
          { blocks: [paragraph({ inlines: [textRun("Last page.")] })] },
        ],
        notes: [
          {
            label: "1",
            blocks: [
              paragraph({ inlines: [textRun("Read the guidance first.")] }),
            ],
          },
        ],
      }),
    );
    expect(html).toContain('aria-label="Notes"');
    expect(html).toContain("Read the guidance first.");
    expect(html.indexOf('aria-label="Notes"')).toBeGreaterThan(
      html.indexOf('aria-label="Page 2"'),
    );
    expect(html.indexOf("Read the guidance first.")).toBeGreaterThan(
      html.indexOf("Last page."),
    );
  });

  it("shows the cut line when the file was cut", () => {
    const cutHtml = render(layout({ cut: true }));
    expect(cutHtml).toContain(strings.filePreview.docxCut);
    const wholeHtml = render(layout({ cut: false }));
    expect(wholeHtml).not.toContain(strings.filePreview.docxCut);
  });
});
