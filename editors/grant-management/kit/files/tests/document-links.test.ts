import { describe, expect, it } from "vitest";
import { documentKey } from "../document-links.js";
import {
  callDocumentLinks,
  isDocumentLink,
  MAX_LINKED_FILES,
} from "../index.js";

const PAGE = "https://fund.northwind.example/calls/open-tools-3/";

/** An invented funder's page for one call, shaped like a real one. */
const callPage = (main: string) => `<!DOCTYPE html>
<html lang="en"><head><title>Open Tools 3</title>
<link rel="stylesheet" href="/site.css"></head>
<body>
  <header>
    <a href="/">Home</a>
    <a href="/annual-report-2026.pdf">Annual report</a>
  </header>
  <nav role="navigation"><a href="/calls/">All calls</a><a href="/about/brochure.pdf">Brochure</a></nav>
  <main>${main}</main>
  <aside><h2>Documents</h2>
    <a href="https://files.northwind-gov.example/open-tools-3/rules.pdf">Rules</a>
  </aside>
  <footer><a href="/privacy.pdf">Privacy</a><a href="/contact/">Contact</a></footer>
</body></html>`;

const MAIN = `
  <h1>Open Tools, round 3</h1>
  <p>Read the <a href="files/explanations.docx">explanations</a> first.</p>
  <ul>
    <li><a href="files/form-1.docx">Form 1</a></li>
    <li><a href="files/form-2.DOCX?v=2#top">Form 2</a></li>
    <li><a href="files/financial-plan.xlsx">Financial plan</a></li>
    <li><a href="files/all-forms.zip">All forms</a></li>
    <li><a href="https://files.northwind-gov.example/open-tools-3/decision.pdf">Decision</a></li>
    <li><a href="files/form-1.docx">Form 1 again</a></li>
    <li><a href="files/old-form.doc">Old form</a></li>
    <li><a href="files/old-budget.XLS?dl=1">Old budget sheet</a></li>
    <li><a href="files/poster.png"><img src="files/poster.png" alt="Poster"></a></li>
    <li><a href="mailto:calls@northwind.example">Write to us</a></li>
    <li><a href="/news/">News</a></li>
    <li><a href="#apply">How to apply</a></li>
    <li hidden><a href="files/draft.pdf">Draft</a></li>
  </ul>`;

describe("callDocumentLinks", () => {
  it("takes the call's own documents from its page, once each, in the page's order", () => {
    expect(
      callDocumentLinks(callPage(MAIN), PAGE).map((link) => link.href),
    ).toEqual([
      `${PAGE}files/explanations.docx`,
      `${PAGE}files/form-1.docx`,
      `${PAGE}files/form-2.DOCX?v=2`,
      `${PAGE}files/financial-plan.xlsx`,
      `${PAGE}files/all-forms.zip`,
      "https://files.northwind-gov.example/open-tools-3/decision.pdf",
      `${PAGE}files/old-form.doc`,
      `${PAGE}files/old-budget.XLS?dl=1`,
      "https://files.northwind-gov.example/open-tools-3/rules.pdf",
    ]);
  });

  it("keeps a form in an old Word or Excel format, so a person learns it exists", () => {
    const links = callDocumentLinks(callPage(MAIN), PAGE);
    expect(links).toContainEqual({
      href: `${PAGE}files/old-form.doc`,
      text: "Old form",
    });
    expect(links).toContainEqual({
      href: `${PAGE}files/old-budget.XLS?dl=1`,
      text: "Old budget sheet",
    });
  });

  it("keeps the words of each link", () => {
    expect(callDocumentLinks(callPage(MAIN), PAGE)[3]).toEqual({
      href: `${PAGE}files/financial-plan.xlsx`,
      text: "Financial plan",
    });
  });

  it("leaves out the site's header, navigation and footer", () => {
    const hrefs = callDocumentLinks(callPage(MAIN), PAGE).map((l) => l.href);
    for (const left of ["annual-report-2026", "brochure", "privacy"]) {
      expect(hrefs.some((href) => href.includes(left))).toBe(false);
    }
  });

  it("takes at most the limit, the first ones on the page", () => {
    const many = Array.from(
      { length: MAX_LINKED_FILES + 5 },
      (_, index) => `<a href="files/annex-${index + 1}.pdf">Annex</a>`,
    ).join("");
    const links = callDocumentLinks(callPage(many), PAGE);
    expect(links).toHaveLength(MAX_LINKED_FILES);
    expect(links[0].href).toBe(`${PAGE}files/annex-1.pdf`);
    expect(callDocumentLinks(callPage(many), PAGE, 2)).toHaveLength(2);
  });

  it("takes a document once when its links differ only in the query or the fragment", () => {
    const signedLinks = `
      <a href="files/form-1.docx?v=1">Form 1</a>
      <a href="files/form-1.docx?v=2&sig=abc#top">Form 1, signed</a>
      <a href="files/form-2.docx?v=1">Form 2</a>`;
    expect(
      callDocumentLinks(callPage(signedLinks), PAGE).map((link) => link.href),
    ).toEqual([
      `${PAGE}files/form-1.docx?v=1`,
      `${PAGE}files/form-2.docx?v=1`,
      "https://files.northwind-gov.example/open-tools-3/rules.pdf",
    ]);
  });

  it("finds nothing on a page without documents", () => {
    expect(callDocumentLinks("<main><p>Soon.</p></main>", PAGE)).toEqual([]);
    expect(callDocumentLinks("", PAGE)).toEqual([]);
  });
});

describe("documentKey", () => {
  it("names a document by its address without the query or the fragment", () => {
    expect(documentKey("https://X.example/a/Form.pdf?v=2&sig=abc#top")).toBe(
      "https://x.example/a/Form.pdf",
    );
    expect(documentKey("https://x.example/a/Form.pdf")).toBe(
      documentKey("https://x.example/a/Form.pdf?v=3"),
    );
  });

  it("names nothing that isn't a web link", () => {
    expect(documentKey("not a link.pdf")).toBeNull();
    expect(documentKey("ftp://x.example/a/guide.pdf")).toBeNull();
  });
});

describe("isDocumentLink", () => {
  it("knows a document the readers take by its link", () => {
    expect(isDocumentLink("https://x.example/a/guide.pdf")).toBe(true);
    expect(isDocumentLink("https://x.example/a/plan.XLSX?download=1")).toBe(
      true,
    );
    expect(isDocumentLink("https://x.example/a/forms.zip")).toBe(true);
  });

  it("knows an old Word or Excel file, which isn't read but is the call's", () => {
    expect(isDocumentLink("https://x.example/a/form.doc")).toBe(true);
    expect(isDocumentLink("https://x.example/a/budget.XLS?v=2")).toBe(true);
  });

  it("doesn't take a page, a picture or a link that isn't one", () => {
    expect(isDocumentLink("https://x.example/calls/open-tools-3/")).toBe(false);
    expect(isDocumentLink("https://x.example/a/page.html")).toBe(false);
    expect(isDocumentLink("https://x.example/a/poster.png")).toBe(false);
    expect(isDocumentLink("ftp://x.example/a/guide.pdf")).toBe(false);
    expect(isDocumentLink("not a link.pdf")).toBe(false);
  });
});
