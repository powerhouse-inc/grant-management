/** A page that only a browser fills is told from one that is only short. */
import { describe, expect, it } from "vitest";
import { needsBrowser, PROBLEMS, readFileText } from "../index.js";
import { utf8 } from "./fixtures.js";

const read = (html: string) =>
  readFileText(utf8(html), { name: "winter", mimeType: "text/html" });

const scripts = Array.from(
  { length: 12 },
  (_, n) => `<script src="/_next/static/chunks/${n}.js" async></script>`,
).join("");
const DESCRIPTION =
  "Every project in this round is eligible! This winter, give back to projects that create value around the world.";
const HEAD = `<head><title>Winter Round | Harbour</title><meta property="og:title" content="Winter Round | Harbour"/><meta name="description" content="${DESCRIPTION}"/>${scripts}</head>`;
/** As such pages come: a menu without a <nav>, and "Loading...". */
const MENU =
  "<div>Donate</div><div>Community</div><div>Create a project</div><div>Sign In</div>";
const FOOT =
  "<div>Documentation</div><div>© Harbour. All rights reserved.</div>";
const shell = (more = "") =>
  `<!DOCTYPE html><html>${HEAD}<body>${MENU}<main><div>Loading...</div></main>${FOOT}${more}</body></html>`;

describe("a page that only a browser fills", () => {
  it("says so, and keeps what it says of itself", async () => {
    // React's data holds class names, drawings and the words for a page that isn't there.
    const icon =
      "M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z";
    const icons = Array.from({ length: 9 }, (_, n) => `"${icon} ${n}",`);
    const data = JSON.stringify(
      icons.join("") +
        '7:["$","p",null,{"className":"mx-auto mt-8 flex max-w-xl items-center gap-2 rounded-2xl border px-4","children":"The page you are looking for does not exist, has moved, or the link you followed is old."}]',
    );
    const page = shell(`<script>self.__next_f.push([1,${data}])</script>`);
    expect(await read(page)).toStrictEqual({
      kind: "HTML",
      pages: [`Winter Round | Harbour\n${DESCRIPTION}`],
      problem: PROBLEMS.needsBrowser,
    });
  });

  it("is read when its data holds the call's own words", async () => {
    const rules = Array.from(
      { length: 8 },
      (_, n) =>
        `Rule ${n + 1}: an applicant must have worked on the project for at least ${n + 2} months before the round opens.`,
    );
    const next = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
      {
        props: {
          pageProps: { round: { body: `<p>${rules.join("</p><p>")}</p>` } },
        },
      },
    )}</script>`;
    const { pages, problem } = await read(shell(next));
    expect(problem).toBeNull();
    for (const rule of rules) expect(pages[0]).toContain(rule);

    // The words of its buttons in every language are no call.
    const messages = shell(
      next.replace('"round"', '"messages"').replace('"body"', '"en"'),
    );
    expect((await read(messages)).problem).toBe(PROBLEMS.needsBrowser);
  });

  it("keeps the dates of its structured data", async () => {
    const event = `<script type="application/ld+json">${JSON.stringify({
      "@type": "Event",
      startDate: "2026-12-16",
      endDate: "2027-01-10",
      url: "https://harbour.example",
    })}</script>`;
    const { pages } = await read(shell(event));
    expect(pages[0]).toContain("startDate: 2026-12-16\nendDate: 2027-01-10");
    expect(pages[0]).not.toContain("harbour.example");
  });
});

describe("a page that is only short", () => {
  const words =
    "Harbour small grants\nApply by 1 March 2027. Up to 5,000 euro for a school.";
  const body = words
    .split("\n")
    .map((line) => `<p>${line}</p>`)
    .join("");

  it("is read as it is, however many scripts it has", async () => {
    expect(
      await read(`<html>${HEAD}<body><main>${body}</main></body></html>`),
    ).toStrictEqual({ kind: "HTML", pages: [words], problem: null });
  });

  it("is read as it is when only a part of it loads", async () => {
    const more = Array.from(
      { length: 3 },
      (_, n) =>
        `<p>The jury reads each application twice, and meets in week ${n + 1} after the closing date to decide.</p>`,
    ).join("");
    const { pages, problem } = await read(
      `<html>${HEAD}<body>${body}${more}<div>Loading...</div></body></html>`,
    );
    expect(problem).toBeNull();
    expect(pages[0]).toContain("1 March 2027");
    expect(needsBrowser(problem, pages)).toBe(false);
  });

  it("is read as it is without a script, also when it says that it loads", async () => {
    const { problem } = await read(
      "<html><body><p>Loading</p><p>Dock 4, from 8 to 10 only</p></body></html>",
    );
    expect(problem).toBeNull();
  });

  const NOTICE =
    "<noscript>Please enable JavaScript to use all of this site.</noscript>";
  const WAITING = "<div>Loading...</div>";
  it.each([
    [
      "a table",
      "<table><tr><td>Who</td><td>Schools and sports clubs</td></tr><tr><td>Where</td><td>Lower Austria</td></tr></table>",
    ],
    [
      "a list",
      "<main><ul><li>Registered charity</li><li>Based in Austria</li><li>At least two people</li></ul></main>",
    ],
    [
      "a line in Slovene",
      "<p>Rok za oddajo: 15. 3. 2027. Višina sredstev: 20.000 EUR.</p>",
    ],
    [
      "a line in Japanese",
      "<p>応募締切は2027年3月15日です。助成額は最大500万円です。</p>",
    ],
  ])("is read when it holds little more than %s", async (_, content) => {
    for (const more of [NOTICE, WAITING, '<div id="app"></div>']) {
      const { pages, problem } = await read(
        `<html>${HEAD}<body>${content}${more}</body></html>`,
      );
      expect(problem).toBeNull();
      expect(pages[0]).not.toContain(DESCRIPTION);
    }
  });
});

describe("a page made to keep the server busy", () => {
  const many = (words: string) =>
    words.repeat(Math.ceil(200_000 / words.length));
  const data = (value: unknown) =>
    `<script type="application/json">${JSON.stringify(value)}</script>`;
  it.each([
    ["the words of a page not found", data(`A ${many("page not ")}.`)],
    ["a word without end", data(`A b c d e f g h, a${many(".")}<`)],
    ["tags that never close", data(many("<a"))],
    ["line breaks that never close", data(`<b>${many("<br")}`)],
    ["a notice without end", `<noscript>${many("enable ")}</noscript>`],
    [
      "React's pieces that never close",
      `<script>${many('self.__next_f.push([1,"')}</script>`,
    ],
    [
      "quotes that never close",
      `<script>self.__next_f.push([1,${JSON.stringify(`"${many('\\"')}`)}])</script>`,
    ],
    [
      "data inside data without end",
      `<script type="application/json">${"[".repeat(50_000)}${"]".repeat(50_000)}</script>`,
    ],
  ])("is over soon: %s", async (_, more) => {
    const start = performance.now();
    const { problem } = await read(shell(more));
    expect(problem).not.toBe(PROBLEMS.failed);
    expect(performance.now() - start).toBeLessThan(700);
  });
});
