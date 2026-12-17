import { describe, expect, it } from "vitest";
import { quoteIsOnPage } from "../../rules/quote-is-on-page.js";
import { readHtml } from "../index.js";

const page = (body: string, head = "") =>
  `<!DOCTYPE html><html lang="sl"><head><title>Razpisi</title>${head}</head><body>${body}</body></html>`;

describe("readHtml text", () => {
  it("gives the text a person sees, block by block", () => {
    const { text } = readHtml(
      page(`
        <!-- a comment -->
        <header><nav><ul><li>Domov</li><li>Razpisi</li></ul></nav></header>
        <main>
          <h1>Javni   razpis
              P2 2026</h1>
          <p>Višina sredstev: <strong>20.000</strong>&nbsp;EUR &amp; več.<br>Rok: 1. 3. 2026</p>
          <div>Prijavitelj mora biti registri&shy;ran <span>pravočasno</span>.</div>
          <pre>prva vrstica
druga   vrstica</pre>
          <textarea>Opomba</textarea>
        </main>`),
    );
    expect(text).toBe(
      [
        "Domov",
        "Razpisi",
        "Javni razpis P2 2026",
        "Višina sredstev: 20.000 EUR & več.",
        "Rok: 1. 3. 2026",
        "Prijavitelj mora biti registriran pravočasno.",
        "prva vrstica",
        "druga vrstica",
        "Opomba",
      ].join("\n"),
    );
    expect(quoteIsOnPage("registriran pravočasno", null, [text])).toBe(true);
    expect(quoteIsOnPage("višina sredstev: 20.000 eur", null, [text])).toBe(
      true,
    );
  });

  it("leaves out what the page hides", () => {
    const { text, links } = readHtml(
      page(
        `<p>Shown</p>
         <p hidden>hidden attribute <a href="/hidden-link">hidden link</a></p>
         <p style="color: red; display:none">display none</p>
         <p style="VISIBILITY: hidden">visibility hidden</p>
         <p style="display: block">Shown too</p>
         <script>var text = "<p>script</p>";</script>
         <style>p { color: red }</style>
         <noscript><p>noscript</p></noscript>
         <template><p>template</p></template>
         <svg><text>svg text</text></svg>
         <iframe src="/frame">frame</iframe>
         <dialog>closed dialog</dialog>
         <dialog open>Open dialog</dialog>
         <input type="hidden" value="hidden input">
         <p aria-hidden="true">Still on screen</p>`,
        "<style>.x{}</style><script>head()</script>",
      ),
      "https://funder.example/calls",
    );
    expect(text).toBe("Shown\nShown too\nOpen dialog\nStill on screen");
    expect(links).toStrictEqual([]);
  });

  it("puts a tab between the cells of a table row", () => {
    const { text } = readHtml(
      page(
        "<table><caption>Budget</caption><thead><tr><th>Cost</th><th>Amount</th></tr></thead><tbody><tr><td>Staff</td><td>3</td><td>12.500,00</td></tr><tr><td></td><td></td></tr><tr><td>Total</td><td></td><td>12.500,00</td></tr></tbody></table><p>After</p>",
      ),
    );
    expect(text).toBe(
      "Budget\nCost\tAmount\nStaff\t3\t12.500,00\n\nTotal\t\t12.500,00\nAfter",
    );
  });

  it("gives nothing for nothing", () => {
    expect(readHtml("")).toStrictEqual({ text: "", links: [] });
    expect(readHtml("just words, no tags").text).toBe("just words, no tags");
  });
});

describe("readHtml links", () => {
  const body = `
    <a href="calls/p2-2026.html#conditions">P2 2026</a>
    <a href="/calls/p2-2026.html">P2 again</a>
    <a href="../files/guide.pdf?v=2#page=27"> The
       guide </a>
    <a href="https://other.example/Call?id=7">Other funder</a>
    <a href="//cdn.example/form.docx"><img src="d.png" alt="Download the form"></a>
    <a href="/empty"></a>
    <a href="/empty">Named later</a>
    <a href="/labelled" aria-label="Open the list"></a>
    <a href="/titled" title="Title text"><img src="x.png"></a>
    <a href="#top">Back to top</a>
    <a href="">Empty</a>
    <a href="https://funder.example/news/#latest">This page</a>
    <a href="mailto:office@funder.example">Write to us</a>
    <a href="tel:+38610000000">Call us</a>
    <a href="javascript:void(0)">Menu</a>
    <a name="anchor">No link</a>
    <map><area href="/map-area" alt="Area"></map>`;

  it("makes links absolute, drops fragments and gives each one once", () => {
    const { links } = readHtml(
      page(body),
      "https://funder.example/news/#latest",
    );
    expect(links).toStrictEqual([
      {
        href: "https://funder.example/news/calls/p2-2026.html",
        text: "P2 2026",
      },
      { href: "https://funder.example/calls/p2-2026.html", text: "P2 again" },
      { href: "https://funder.example/files/guide.pdf?v=2", text: "The guide" },
      { href: "https://other.example/Call?id=7", text: "Other funder" },
      { href: "https://cdn.example/form.docx", text: "Download the form" },
      { href: "https://funder.example/empty", text: "Named later" },
      { href: "https://funder.example/labelled", text: "Open the list" },
      { href: "https://funder.example/titled", text: "Title text" },
      { href: "https://funder.example/map-area", text: "" },
    ]);
  });

  it("gives the same link once when two links differ only by fragment", () => {
    const { links } = readHtml(
      '<a href="/a#one">First</a><a href="/a#two">Second</a><a href="/a">Third</a>',
      "https://funder.example/",
    );
    expect(links).toStrictEqual([
      { href: "https://funder.example/a", text: "First" },
    ]);
  });

  it("goes by the page's own base address when it has one", () => {
    const { links } = readHtml(
      page('<a href="p2.html">P2</a>', '<base href="/razpisi/2026/">'),
      "https://funder.example/news/index.html",
    );
    expect(links).toStrictEqual([
      { href: "https://funder.example/razpisi/2026/p2.html", text: "P2" },
    ]);
    expect(
      readHtml(
        page('<a href="p2.html">P2</a>', '<base href="mailto:nobody">'),
        "https://funder.example/news/",
      ).links,
    ).toStrictEqual([
      { href: "https://funder.example/news/p2.html", text: "P2" },
    ]);
  });

  it("keeps a relative link as written when there is no base address", () => {
    const { links } = readHtml(
      '<a href="calls/p2.html#x">P2</a><a href="https://other.example/a#b">Other</a><a href="#top">Top</a><a href="mailto:a@b.example">Mail</a>',
    );
    expect(links).toStrictEqual([
      { href: "calls/p2.html", text: "P2" },
      { href: "https://other.example/a", text: "Other" },
    ]);
    expect(
      readHtml('<a href="a.html">A</a>', "not an address").links,
    ).toStrictEqual([{ href: "a.html", text: "A" }]);
    expect(
      readHtml('<a href="a.html">A</a>', "mailto:office@funder.example").links,
    ).toStrictEqual([{ href: "a.html", text: "A" }]);
  });
});
