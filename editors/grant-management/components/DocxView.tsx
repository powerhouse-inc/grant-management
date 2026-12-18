/**
 * A Word file laid out as white sheets of React elements. Every value comes
 * from the checked `DocxLayout`, so a file can't add markup, styles or
 * scripts beyond the colours, sizes and addresses the layout allows.
 */
import type { CSSProperties } from "react";
import { fill } from "../lib/application/text.js";
import type {
  DocxBlock,
  DocxBorder,
  DocxCell,
  DocxInline,
  DocxLayout,
  DocxParagraph,
  DocxRunStyle,
  DocxTable,
} from "../lib/docx-view.js";
import { strings } from "../ui/strings.js";

const t = strings.filePreview;

/** Ink inside the sheet is fixed dark grey, because the sheet stays white in either theme. */
const DOCX_INK = "#3f3f3f";
const HEADING_OFFSET = 2;
const HEADING_SCALES = [1.6, 1.45, 1.3, 1.2, 1.12, 1.06];
const SMALLER_RUN = 0.75;

type PictureUrls = Record<string, string | undefined>;

type RenderProps = {
  baseSizePt: number;
  pictureUrls: PictureUrls;
};

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

function documentStyle(layout: DocxLayout): CSSProperties {
  return {
    fontFamily: layout.font ? `"${layout.font}", sans-serif` : "sans-serif",
    fontSize: `${layout.baseSizePt}pt`,
  };
}

function pageWidthPx(layout: DocxLayout): number {
  return round((layout.page.widthPt * 4) / 3);
}

function pagePadding(layout: DocxLayout): CSSProperties {
  const width = layout.page.widthPt > 0 ? layout.page.widthPt : 1;
  const percent = (points: number) => `${round((points / width) * 100)}%`;
  return {
    paddingTop: percent(layout.page.marginTopPt),
    paddingRight: percent(layout.page.marginRightPt),
    paddingBottom: percent(layout.page.marginBottomPt),
    paddingLeft: percent(layout.page.marginLeftPt),
  };
}

function headingScale(level: number): number {
  return HEADING_SCALES[Math.min(Math.max(level, 1), 6) - 1] ?? 1.06;
}

function headingAriaLevel(level: number): number {
  return Math.min(level + HEADING_OFFSET, 6);
}

function runStyle(style: DocxRunStyle, baseSizePt: number): CSSProperties {
  const css: CSSProperties = {};
  if (style.bold) css.fontWeight = "bold";
  if (style.italic) css.fontStyle = "italic";
  const decoration = [
    style.underline ? "underline" : "",
    style.strike ? "line-through" : "",
  ].filter(Boolean);
  if (decoration.length > 0) css.textDecoration = decoration.join(" ");
  if (style.position !== "baseline") {
    css.verticalAlign = style.position;
    css.fontSize = `${round((style.sizePt ?? baseSizePt) * SMALLER_RUN)}pt`;
  } else if (style.sizePt !== null) {
    css.fontSize = `${style.sizePt}pt`;
  }
  if (style.color !== null) css.color = `#${style.color}`;
  if (style.background !== null) css.backgroundColor = `#${style.background}`;
  if (style.caps === "all") css.textTransform = "uppercase";
  else if (style.caps === "small") css.fontVariant = "small-caps";
  if (style.prompt) css.opacity = 0.55;
  return css;
}

function borderValue(border: DocxBorder): string {
  if (border === "none") return "none";
  return `${border === "thin" ? 1 : 2}px solid ${DOCX_INK}`;
}

function cellStyle(cell: DocxCell): CSSProperties {
  return {
    borderTop: borderValue(cell.borders.top),
    borderRight: borderValue(cell.borders.right),
    borderBottom: borderValue(cell.borders.bottom),
    borderLeft: borderValue(cell.borders.left),
    backgroundColor: cell.background ? `#${cell.background}` : undefined,
    verticalAlign: cell.verticalAlign,
  };
}

function paragraphStyle(
  paragraph: DocxParagraph,
  baseSizePt: number,
): CSSProperties {
  const style: CSSProperties = {
    textAlign: paragraph.align,
    marginTop: `${paragraph.spaceBeforePt}pt`,
    marginBottom: `${paragraph.spaceAfterPt}pt`,
    marginLeft: `${paragraph.indentPt}pt`,
    textIndent: `${paragraph.firstLinePt}pt`,
  };
  if (paragraph.background !== null)
    style.backgroundColor = `#${paragraph.background}`;
  if (paragraph.heading !== null) {
    style.fontWeight = "bold";
    style.fontSize = `${round(baseSizePt * headingScale(paragraph.heading))}pt`;
  }
  return style;
}

export function DocxView({
  layout,
  pictureUrls,
}: {
  layout: DocxLayout;
  pictureUrls: PictureUrls;
}) {
  const widthPx = pageWidthPx(layout);
  const renderProps: RenderProps = {
    baseSizePt: layout.baseSizePt,
    pictureUrls,
  };
  return (
    <div className="gm-docx">
      <p className="gm-note">{t.docxNote}</p>
      {layout.cut ? <p className="gm-note">{t.docxCut}</p> : null}
      <div className="gm-docx__scroll">
        {layout.pages.map((page, index) => (
          <Sheet
            key={index}
            blocks={page.blocks}
            number={index + 1}
            layout={layout}
            widthPx={widthPx}
            renderProps={renderProps}
          />
        ))}
        {layout.notes.length > 0 ? (
          <div
            className="gm-docx__page gm-docx__page--notes"
            style={{ width: "100%", maxWidth: `${widthPx}px` }}
          >
            <section
              className="gm-docx__notes"
              aria-label={t.docxNotes}
              style={documentStyle(layout)}
            >
              <h3 className="gm-docx__notes-title">{t.docxNotes}</h3>
              {layout.notes.map((note, index) => (
                <div className="gm-docx__note" key={index}>
                  <span className="gm-docx__note-label">{note.label}</span>
                  <div className="gm-docx__note-body">
                    {note.blocks.map((block, blockIndex) => (
                      <Block
                        key={blockIndex}
                        block={block}
                        renderProps={renderProps}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </section>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Sheet({
  blocks,
  number,
  layout,
  widthPx,
  renderProps,
}: {
  blocks: DocxBlock[];
  number: number;
  layout: DocxLayout;
  widthPx: number;
  renderProps: RenderProps;
}) {
  const style: CSSProperties = {
    ...documentStyle(layout),
    ...pagePadding(layout),
    aspectRatio: `${layout.page.widthPt} / ${layout.page.heightPt}`,
  };
  return (
    <div
      className="gm-docx__page"
      style={{ width: "100%", maxWidth: `${widthPx}px` }}
    >
      <section
        className="gm-docx__sheet"
        aria-label={fill(t.docxPage, { number })}
        style={style}
      >
        {layout.header.length > 0 ? (
          <div className="gm-docx__header">
            {layout.header.map((block, index) => (
              <Block key={index} block={block} renderProps={renderProps} />
            ))}
          </div>
        ) : null}
        <div className="gm-docx__body">
          {blocks.map((block, index) => (
            <Block key={index} block={block} renderProps={renderProps} />
          ))}
        </div>
        {layout.footer.length > 0 ? (
          <div className="gm-docx__footer">
            {layout.footer.map((block, index) => (
              <Block key={index} block={block} renderProps={renderProps} />
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}

function Block({
  block,
  renderProps,
}: {
  block: DocxBlock;
  renderProps: RenderProps;
}) {
  if (block.kind === "TABLE")
    return <Table table={block} renderProps={renderProps} />;
  return <Paragraph paragraph={block} renderProps={renderProps} />;
}

function Paragraph({
  paragraph,
  renderProps,
}: {
  paragraph: DocxParagraph;
  renderProps: RenderProps;
}) {
  const heading = paragraph.heading;
  const style = paragraphStyle(paragraph, renderProps.baseSizePt);
  const hang = paragraph.firstLinePt < 0 ? -paragraph.firstLinePt : 0;
  const labelStyle: CSSProperties | undefined =
    paragraph.label === null
      ? undefined
      : hang > 0
        ? { display: "inline-block", width: `${hang}pt` }
        : { display: "inline-block", marginRight: "0.4em" };
  return (
    <>
      <p
        className={heading === null ? "gm-docx__paragraph" : "gm-docx__heading"}
        role={heading === null ? undefined : "heading"}
        aria-level={heading === null ? undefined : headingAriaLevel(heading)}
        style={style}
      >
        {paragraph.label !== null ? (
          <span className="gm-docx__label" style={labelStyle}>
            {paragraph.label}
          </span>
        ) : null}
        {paragraph.inlines.map((inline, index) => (
          <Inline key={index} inline={inline} renderProps={renderProps} />
        ))}
      </p>
      {paragraph.boxes.map((box, boxIndex) => (
        <div className="gm-docx__box" key={boxIndex}>
          {box.map((block, blockIndex) => (
            <Block key={blockIndex} block={block} renderProps={renderProps} />
          ))}
        </div>
      ))}
    </>
  );
}

function Table({
  table,
  renderProps,
}: {
  table: DocxTable;
  renderProps: RenderProps;
}) {
  const tableStyle: CSSProperties = {
    borderCollapse: "collapse",
    // Word fits columns to their words by default, so its widths are hints.
    tableLayout: "auto",
    width: "100%",
  };
  return (
    <div className="gm-docx__table-wrap">
      <table className="gm-docx__table" style={tableStyle}>
        <colgroup>
          {table.columns.map((column, index) => (
            <col key={index} style={{ width: `${column}%` }} />
          ))}
        </colgroup>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, cellIndex) => (
                <td
                  key={cellIndex}
                  className="gm-docx__cell"
                  colSpan={cell.colSpan > 1 ? cell.colSpan : undefined}
                  rowSpan={cell.rowSpan > 1 ? cell.rowSpan : undefined}
                  style={cellStyle(cell)}
                >
                  {cell.blocks.map((block, blockIndex) => (
                    <Block
                      key={blockIndex}
                      block={block}
                      renderProps={renderProps}
                    />
                  ))}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Inline({
  inline,
  renderProps,
}: {
  inline: DocxInline;
  renderProps: RenderProps;
}) {
  switch (inline.kind) {
    case "TEXT": {
      const style = runStyle(inline.style, renderProps.baseSizePt);
      if (inline.href === null)
        return (
          <span className="gm-docx__text" style={style}>
            {inline.text}
          </span>
        );
      return (
        <a
          className="gm-docx__link"
          href={inline.href}
          target="_blank"
          rel="noopener noreferrer"
          style={style}
        >
          {inline.text}
        </a>
      );
    }
    case "BREAK":
      return <br />;
    case "TAB":
      return <span className="gm-docx__tab" aria-hidden="true" />;
    case "PICTURE": {
      const url = renderProps.pictureUrls[inline.picture];
      const alt = inline.alt || t.docxPicture;
      if (url === undefined)
        return <span className="gm-docx__picture-missing">{alt}</span>;
      const style: CSSProperties = { maxWidth: "100%", height: "auto" };
      if (inline.widthPx !== null) style.width = `${inline.widthPx}px`;
      return (
        <img
          className="gm-docx__picture"
          src={url}
          alt={alt}
          width={inline.widthPx ?? undefined}
          height={inline.heightPx ?? undefined}
          loading="lazy"
          style={style}
        />
      );
    }
    case "NOTE":
      return <sup className="gm-docx__note-mark">{inline.label}</sup>;
  }
}
