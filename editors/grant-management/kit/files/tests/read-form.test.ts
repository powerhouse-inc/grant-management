import { describe, expect, it } from "vitest";
import { checkForm } from "../../rules/check-form.js";
import {
  PROBLEMS,
  checkUploadedForm,
  formOf,
  readFileText,
  readForm,
} from "../index.js";
import {
  makeDocx,
  makePdf,
  makeXlsx,
  pdfLines,
  pdfTable,
  wp,
  wtbl,
} from "./fixtures.js";

const confirmed = {
  answers: [
    {
      rowId: "row-1",
      text: "We build harbour sensors that report water quality every hour.",
    },
  ],
  totals: [{ label: "Total project cost", amount: 12500 }],
};

const checks = (findings: { check: string }[]) =>
  findings.map((finding) => finding.check);

describe("readForm", () => {
  it("gives checkForm the text of a filled-in Word form", async () => {
    const docx = makeDocx(
      wp("1. Project summary") +
        wp("We build harbour sensors that report water quality every hour.") +
        wtbl([
          ["Staff", "3", "9.500,00"],
          ["Travel", "2", "3.000,00"],
          ["Total project cost", "", "12.500,00"],
        ]),
    );
    const form = await readForm(docx, { name: "form.docx" });
    expect(form).toStrictEqual({
      readable: true,
      text: "1. Project summary\nWe build harbour sensors that report water quality every hour.\nStaff\t3\t9.500,00\nTravel\t2\t3.000,00\nTotal project cost\t\t12.500,00",
    });
    expect(checkForm(confirmed, form)).toStrictEqual([]);
  });

  it("finds a changed answer and a wrong total in a Word form", async () => {
    const docx = makeDocx(
      wp("We build harbour sensors that report water quality every day.") +
        wtbl([["Total project cost", "12.050,00"]]),
    );
    expect(
      checks(checkForm(confirmed, await readForm(docx, { name: "form.docx" }))),
    ).toStrictEqual(["form.answer-differs", "form.total-differs"]);
  });

  it("checks a PDF form across its pages, with a number column beside the total", async () => {
    const pdf = makePdf([
      pdfLines([
        "1. Project summary",
        "We build harbour sensors that report",
        "water quality every hour.",
      ]),
      pdfTable([
        ["Staff", "3", "9.500,00"],
        ["Total project cost", "2", "12.500,00"],
      ]),
    ]);
    expect(
      await checkUploadedForm(confirmed, pdf, { name: "form.pdf" }),
    ).toStrictEqual([]);
  });

  it("checks what was typed into the fields of a PDF form", async () => {
    const pdf = makePdf([pdfLines(["Project summary", "Total project cost"])], {
      fields: [
        {
          name: "summary",
          value:
            "We build harbour sensors that report water quality every hour.",
          page: 1,
        },
        { name: "total", value: "12 500", page: 1 },
      ],
    });
    expect(
      await checkUploadedForm(confirmed, pdf, { name: "form.pdf" }),
    ).toStrictEqual([]);
  });

  it("checks an Excel form by the numbers its cells show", async () => {
    const styles =
      '<cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="4"/></cellXfs>';
    const sheet = (total: string) =>
      makeXlsx(
        [
          {
            name: "Budget",
            rows: `<row><c t="inlineStr"><is><t>We build harbour sensors that report water quality every hour.</t></is></c></row><row><c t="inlineStr"><is><t>Total project cost</t></is></c><c s="1"><f>SUM(B1:B1)</f><v>${total}</v></c></row>`,
          },
        ],
        { styles },
      );
    expect(
      await checkUploadedForm(confirmed, sheet("12499.999999999998"), {
        name: "plan.xlsx",
      }),
    ).toStrictEqual([]);
    expect(
      checks(
        await checkUploadedForm(confirmed, sheet("12050"), {
          name: "plan.xlsx",
        }),
      ),
    ).toStrictEqual(["form.total-differs"]);
  });

  it("says so when the form can't be read, instead of passing it", async () => {
    const oldDoc = new Uint8Array([
      0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1,
    ]);
    const form = await readForm(oldDoc, { name: "Presentation_text.doc" });
    expect(form).toStrictEqual({ readable: false, problem: PROBLEMS.oldDoc });
    expect(
      await checkUploadedForm(confirmed, oldDoc, {
        name: "Presentation_text.doc",
      }),
    ).toStrictEqual([
      {
        check: "form.unreadable",
        blocks: false,
        rowId: null,
        text: "This form couldn't be read, so it wasn't checked. An old .doc file. Upload a DOCX or PDF copy as well.",
      },
    ]);
    const scan = makePdf(["0 0 612 792 re f"]);
    expect(
      await checkUploadedForm(confirmed, scan, { name: "signed.pdf" }),
    ).toMatchObject([
      {
        check: "form.unreadable",
        blocks: false,
        text: `This form couldn't be read, so it wasn't checked. ${PROBLEMS.pdfScan}`,
      },
    ]);
    expect(
      checks(
        await checkUploadedForm(confirmed, new Uint8Array(0), {
          name: "form.docx",
        }),
      ),
    ).toStrictEqual(["form.unreadable"]);
  });

  it("says which pages are scans when only some of a form could be read", async () => {
    const answer = pdfLines([
      "We build harbour sensors that report water quality every hour.",
      "Total project cost: 12.500,00",
    ]);
    const blank = "0 0 612 792 re f";
    expect(
      await checkUploadedForm(confirmed, makePdf([answer, blank]), {
        name: "form.pdf",
      }),
    ).toStrictEqual([
      {
        check: "form.pages-unread",
        blocks: false,
        rowId: null,
        text: "Page 2 is a scan without text, so it wasn't checked.",
      },
    ]);
    const findings = await checkUploadedForm(
      confirmed,
      makePdf([
        blank,
        pdfLines(["Total project cost: 12.500,00"]),
        blank,
        blank,
      ]),
      { name: "form.pdf" },
    );
    expect(findings).toMatchObject([
      { check: "form.answer-differs", blocks: true, rowId: "row-1" },
      {
        check: "form.pages-unread",
        blocks: false,
        text: "Pages 1, 3 and 4 are scans without text, so they weren't checked.",
      },
    ]);
  });
});

describe("formOf", () => {
  it("turns a file that was already read into what checkForm takes", async () => {
    const file = await readFileText(
      makePdf([pdfLines(["Page one"]), pdfLines(["Page two"])]),
      { name: "form.pdf" },
    );
    expect(formOf(file)).toStrictEqual({
      readable: true,
      text: "Page one\nPage two",
    });
    expect(
      formOf({ kind: "PDF", pages: [], problem: PROBLEMS.pdfLocked }),
    ).toStrictEqual({ readable: false, problem: PROBLEMS.pdfLocked });
  });
});
