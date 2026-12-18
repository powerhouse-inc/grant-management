import { describe, expect, it } from "vitest";
import { EU_SEARCH_URL, readEuPortal } from "../sources/eu-portal.js";
import { problemOf } from "../sources/found.js";
import { callsOnPage, fingerprintOf, sameLink } from "../sources/web-page.js";
import { world } from "./world.js";

/** One result, in the shape the portal's search gives. The call is invented. */
const result = (
  over: {
    reference?: string;
    summary?: string | null;
    url?: string;
    metadata?: object | null;
  } = {},
) => ({
  reference: "ref-1",
  summary: "Tools for open research data",
  url: "https://example.org/data/topic-1.json",
  metadata: {
    identifier: ["EXAMPLE-2027-TOOLS-01"],
    title: ["Open tools for research data"],
    callTitle: ["Example Programme 2027"],
    status: ["31094502"],
    type: ["1"],
    deadlineDate: [
      "2027-06-10T00:00:00.000+0200",
      "2027-11-04T00:00:00.000+0100",
    ],
    startDate: ["2027-02-01T00:00:00.000+0100"],
  },
  ...over,
});

const page =
  (results: unknown[], totalResults = results.length) =>
  () => ({
    status: 200,
    text: JSON.stringify({ totalResults, results }),
  });

describe("the EU portal reader", () => {
  it("asks for open and forthcoming calls, as form parts", async () => {
    const w = world();
    w.webAnswers.push(page([result()]));
    await readEuPortal(w.ports);
    expect(w.webRequests).toEqual([
      {
        url: `${EU_SEARCH_URL}?apiKey=SEDIA&text=***&pageSize=100&pageNumber=1`,
        method: "POST",
        form: [
          {
            name: "query",
            value:
              '{"bool":{"must":[{"terms":{"type":["1","8"]}},{"terms":{"status":["31094501","31094502"]}}]}}',
            contentType: "application/json",
          },
          {
            name: "languages",
            value: '["en"]',
            contentType: "application/json",
          },
        ],
      },
    ]);
    expect(w.sent).toEqual([]);
  });

  it("reads a call with its days, which have no time", async () => {
    const w = world();
    w.webAnswers.push(page([result()]));
    expect(await readEuPortal(w.ports)).toEqual({
      ok: true,
      calls: [
        {
          externalId: "EXAMPLE-2027-TOOLS-01",
          title: "Open tools for research data",
          url: "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/example-2027-tools-01",
          funder: "European Commission",
          programme: "Example Programme 2027",
          summary: "Tools for open research data",
          status: "OPEN",
          dates: [
            { kind: "OPENS", day: "2027-02-01", timeZone: "Europe/Brussels" },
            { kind: "CUT_OFF", day: "2027-06-10", timeZone: "Europe/Brussels" },
            { kind: "CUT_OFF", day: "2027-11-04", timeZone: "Europe/Brussels" },
          ],
        },
      ],
    });
  });

  it("reads forthcoming calls, the other kind of call, and falls back to the reference", async () => {
    const w = world();
    w.webAnswers.push(
      page([
        result({
          metadata: {
            identifier: ["A"],
            title: ["Forthcoming"],
            status: ["31094501"],
            type: ["1"],
          },
        }),
        result({
          reference: "B",
          summary: "Cascade call",
          metadata: { type: ["8"], deadlineDate: ["not a date"] },
        }),
        result({
          reference: "C",
          summary: " ",
          url: undefined,
          metadata: { title: ["No link"], type: ["8"] },
        }),
      ]),
    );
    const reading = await readEuPortal(w.ports);
    expect(reading).toMatchObject({
      ok: true,
      calls: [
        { externalId: "A", status: "UPCOMING", programme: null, dates: [] },
        {
          externalId: "B",
          title: "Cascade call",
          url: "https://example.org/data/topic-1.json",
          dates: [],
        },
        { externalId: "C", title: "No link", url: null, summary: null },
      ],
    });
  });

  it("closes a call the portal lists although every deadline has passed", async () => {
    const w = world();
    w.webAnswers.push(
      page([
        result({
          metadata: {
            identifier: ["OLD"],
            title: ["Old"],
            deadlineDate: ["2027-02-28T00:00:00.000+0100"],
          },
        }),
        result({
          metadata: {
            identifier: ["TODAY"],
            title: ["Today"],
            deadlineDate: ["2027-03-01T00:00:00.000+0100"],
          },
        }),
      ]),
    );
    expect(await readEuPortal(w.ports)).toMatchObject({
      calls: [
        { externalId: "OLD", status: "CLOSED" },
        { externalId: "TODAY", status: "OPEN" },
      ],
    });
  });

  it("reads every page, and each call once", async () => {
    const w = world();
    const numbered = (n: number) =>
      result({ metadata: { identifier: [`CALL-${n}`], title: [`Call ${n}`] } });
    w.webAnswers.push(
      page([numbered(1), numbered(2)], 4),
      page([numbered(2), numbered(3)], 4),
    );
    const reading = await readEuPortal(w.ports);
    expect(reading).toMatchObject({ ok: true });
    expect(w.webRequests.map((request) => request.url.slice(-12))).toEqual([
      "pageNumber=1",
      "pageNumber=2",
    ]);
    expect(
      "calls" in reading && reading.calls.map((call) => call.externalId),
    ).toEqual(["CALL-1", "CALL-2", "CALL-3"]);
  });

  it("stops at an empty page, and says the list stopped short of the total", async () => {
    const w = world();
    w.webAnswers.push(page([result()], 500), page([], 500));
    expect(await readEuPortal(w.ports)).toMatchObject({
      ok: true,
      calls: [{}],
      incomplete: "The portal listed 1 of the 500 calls it counts.",
    });
    expect(w.webRequests).toHaveLength(2);
  });

  it("gives up after forty pages of a total that never ends, and says so", async () => {
    const w = world();
    for (let n = 0; n < 45; n++) w.webAnswers.push(page([result()], 1e9));
    const read = await readEuPortal(w.ports);
    expect(read).toMatchObject({ ok: true });
    expect("incomplete" in read ? read.incomplete : null).toContain(
      "The portal listed 40 of",
    );
    expect(w.webRequests).toHaveLength(40);
  });

  it("reads on while the portal gives no total, until a page comes back short", async () => {
    const w = world();
    const numbered = (from: number, count: number) =>
      Array.from({ length: count }, (_, n) =>
        result({
          metadata: {
            identifier: [`CALL-${from + n}`],
            title: [`Call ${from + n}`],
          },
        }),
      );
    const untotalled = (results: unknown[]) => () => ({
      status: 200,
      text: JSON.stringify({ results }),
    });
    w.webAnswers.push(
      untotalled(numbered(1, 100)),
      untotalled(numbered(101, 3)),
    );
    const reading = await readEuPortal(w.ports);
    expect(w.webRequests).toHaveLength(2);
    expect(reading).not.toHaveProperty("incomplete");
    expect("calls" in reading && reading.calls).toHaveLength(103);
  });

  it("leaves out a link that isn't a web address, and a day the calendar doesn't have", async () => {
    const w = world();
    w.webAnswers.push(
      page([
        result({
          reference: "B",
          url: "/topic-details/b.json",
          metadata: {
            title: ["Relative link"],
            type: ["8"],
            deadlineDate: ["2027-02-30T00:00:00.000+0100", "2027-06-10"],
          },
        }),
        result({
          reference: "C",
          url: "javascript:alert(1)",
          metadata: { title: ["Script link"], type: ["8"] },
        }),
        result({
          reference: "D",
          url: "https://example.org/data/topic d.json",
          metadata: { title: ["Spaced link"], type: ["8"] },
        }),
      ]),
    );
    expect(await readEuPortal(w.ports)).toMatchObject({
      ok: true,
      calls: [
        {
          externalId: "B",
          url: null,
          dates: [{ kind: "CUT_OFF", day: "2027-06-10" }],
        },
        { externalId: "C", url: null },
        { externalId: "D", url: "https://example.org/data/topic%20d.json" },
      ],
    });
  });

  it("gives an empty list when the portal lists nothing", async () => {
    const w = world();
    w.webAnswers.push(() => ({ status: 200, text: "{}" }));
    expect(await readEuPortal(w.ports)).toEqual({ ok: true, calls: [] });
  });

  it.each([
    [403, "REFUSED"],
    [429, "REFUSED"],
    [500, "UNREACHABLE"],
  ])("reports status %i as %s", async (status, problem) => {
    const w = world();
    w.webAnswers.push(() => ({ status, text: "" }));
    expect(await readEuPortal(w.ports)).toEqual({
      ok: false,
      problem,
      why: `The portal answered ${status}.`,
    });
  });

  it.each([
    ["text that isn't JSON", "<html>Maintenance</html>"],
    ["JSON of another shape", '{"results": "none"}'],
    [
      "results none of which can be read",
      '{"totalResults": 2, "results": [{"metadata": 5}, {"reference": null}]}',
    ],
  ])("reports %s as unreadable", async (_name, text) => {
    const w = world();
    w.webAnswers.push(() => ({ status: 200, text }));
    expect(await readEuPortal(w.ports)).toMatchObject({
      ok: false,
      problem: "UNREADABLE",
    });
  });
});

describe("the web page reader's checks", () => {
  it("names what a status means", () => {
    expect([200, 204, 301, 401, 404].map(problemOf)).toEqual([
      null,
      null,
      "UNREACHABLE",
      "REFUSED",
      "UNREACHABLE",
    ]);
  });

  it("gives the same fingerprint whatever the spacing, and another for other text", () => {
    expect(fingerprintOf("Open  calls\n\nRound 3")).toBe(
      fingerprintOf(" Open calls Round 3 "),
    );
    expect(fingerprintOf("Open calls Round 3")).not.toBe(
      fingerprintOf("Open calls Round 4"),
    );
    expect(fingerprintOf("x")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("compares links without the fragment and the last slash", () => {
    const base = "https://northwind.example/calls/";
    expect(sameLink("round-3/#apply", base)).toBe(
      "https://northwind.example/calls/round-3",
    );
    expect(sameLink("HTTPS://Northwind.Example/calls/round-3", base)).toBe(
      "https://northwind.example/calls/round-3",
    );
    expect(sameLink("mailto:grants@northwind.example", base)).toBeNull();
    expect(sameLink("http://[bad", "also bad")).toBeNull();
  });

  it("drops a call whose link isn't on the page, and keeps each link once", () => {
    const pageUrl = "https://northwind.example/calls";
    const links = [
      { href: "https://northwind.example/calls/round-3", text: "Round 3" },
      { href: "https://northwind.example/calls/seed/", text: "Seed" },
    ];
    const found = callsOnPage(
      [
        {
          title: " Round 3 ",
          url: "https://northwind.example/calls/round-3#how",
          summary: " Tools. ",
        },
        { title: "Round 3 again", url: "/calls/round-3" },
        { title: "Seed", url: "/calls/seed", summary: null },
        { title: "Invented", url: "https://northwind.example/calls/round-9" },
        { title: "Elsewhere", url: "https://evil.example/calls/round-3" },
        { title: "Not a link", url: "javascript:alert(1)" },
        { title: "The page itself", url: "https://northwind.example/calls/" },
      ],
      links,
      pageUrl,
    );
    expect(
      found.map((call) => [call.title, call.externalId, call.summary]),
    ).toEqual([
      ["Round 3", "https://northwind.example/calls/round-3", "Tools."],
      ["Seed", "https://northwind.example/calls/seed", null],
      ["The page itself", "https://northwind.example/calls", null],
    ]);
    expect(found[0]).toMatchObject({
      status: "OPEN",
      dates: null,
      funder: null,
    });
  });
});
