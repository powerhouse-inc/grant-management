import { describe, expect, it } from "vitest";
import {
  EU_SEARCH_URL,
  SUMMARY_MOST,
  readEuPortal,
} from "../sources/eu-portal.js";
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

const TOPIC_PAGE =
  "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/";
const CASCADE_PAGE =
  "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/competitive-calls-cs/";

/**
 * A cascade funding call, in the shape the portal's search gives one: the
 * identifier, title and ccm2Id are those of the EU topic the project was
 * funded under, which its other calls share. Everything is invented.
 */
const cascade = (number: string, over: Record<string, unknown> = {}) => ({
  reference: `${number}COMPETITIVE_CALLen`,
  summary: `Vouchers for small firms, round ${number}`,
  url: `${CASCADE_PAGE}900001`,
  metadata: {
    identifier: ["EXAMPLE-2026-HUBS-03-COORD"],
    title: ["Coordinating the national hubs"],
    ccm2Id: ["900001"],
    callccm2Id: [number],
    caName: [`Vouchers for small firms, round ${number} (NH-XY-${number})`],
    callTitle: [`Vouchers for small firms, round ${number}`],
    projectAcronym: ["NH-XY"],
    projectName: ["National Hub of Exampleland"],
    description: [
      "<p><strong>Who can apply?</strong></p><ol><li>Small firms &amp; start-ups</li></ol><p>Up to EUR 20 000 per firm.</p>",
    ],
    furtherInformation: ["<p>Read the guide first.</p>"],
    status: ["31094502"],
    type: ["8"],
    deadlineDate: ["2027-05-28T21:59:00.000+0000"],
    startDate: ["2027-03-01T00:00:00.000+0000"],
    ...over,
  },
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

  it("reads forthcoming calls, and falls back to the reference for a call without an id", async () => {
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
          summary: "Topic without an id",
          metadata: { type: ["1"], deadlineDate: ["not a date"] },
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
          title: "Topic without an id",
          url: `${TOPIC_PAGE}b`,
          summary: null,
          dates: [],
        },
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
    // A result of a kind that is neither a topic nor a cascade call gives its own link.
    w.webAnswers.push(
      page([
        result({
          reference: "B",
          url: "/topic-details/b.json",
          metadata: {
            title: ["Relative link"],
            deadlineDate: ["2027-02-30T00:00:00.000+0100", "2027-06-10"],
          },
        }),
        result({
          reference: "C",
          url: "javascript:alert(1)",
          metadata: { title: ["Script link"], type: ["2"] },
        }),
        result({
          reference: "D",
          url: "https://example.org/data/topic d.json",
          metadata: { title: ["Spaced link"], type: ["2"] },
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

  it("reads a cascade call by its own number and name, with the project that pays it", async () => {
    const w = world();
    w.webAnswers.push(page([cascade("4321")]));
    expect(await readEuPortal(w.ports)).toEqual({
      ok: true,
      calls: [
        {
          externalId: "CASCADE-4321",
          title: "Vouchers for small firms, round 4321 (NH-XY-4321)",
          url: `${CASCADE_PAGE}4321`,
          funder: "NH-XY (National Hub of Exampleland)",
          programme: "Coordinating the national hubs",
          summary:
            "Who can apply? Small firms & start-ups Up to EUR 20 000 per firm.",
          status: "OPEN",
          dates: [
            { kind: "OPENS", day: "2027-03-01", timeZone: "Europe/Brussels" },
            { kind: "CUT_OFF", day: "2027-05-28", timeZone: "Europe/Brussels" },
          ],
          formerly: {
            externalId: "EXAMPLE-2026-HUBS-03-COORD",
            url: `${CASCADE_PAGE}900001`,
            summary: "Vouchers for small firms, round 4321",
          },
        },
      ],
    });
  });

  it("keeps apart cascade calls that share their EU topic, and merges the results of one call", async () => {
    const w = world();
    w.webAnswers.push(
      page([
        cascade("11"),
        cascade("12", { projectAcronym: ["OTHER"] }),
        cascade("11", {
          deadlineDate: ["2027-09-30T21:59:00.000+0000"],
          startDate: ["2027-02-01T00:00:00.000+0000"],
          status: ["31094501"],
        }),
      ]),
    );
    const reading = await readEuPortal(w.ports);
    expect(reading).toMatchObject({
      ok: true,
      calls: [
        {
          externalId: "CASCADE-11",
          status: "OPEN",
          dates: [
            { kind: "OPENS", day: "2027-02-01" },
            { kind: "CUT_OFF", day: "2027-05-28" },
            { kind: "CUT_OFF", day: "2027-09-30" },
          ],
        },
        {
          externalId: "CASCADE-12",
          funder: "OTHER (National Hub of Exampleland)",
        },
      ],
    });
    expect("calls" in reading && reading.calls).toHaveLength(2);
  });

  it("merges two results of one topic, and calls it forthcoming only when both say so", async () => {
    const w = world();
    const listed = (deadline: string, status: string) =>
      result({
        metadata: {
          identifier: ["EXAMPLE-2027-TOOLS-01"],
          title: ["Open tools for research data"],
          status: [status],
          type: ["1"],
          deadlineDate: [deadline],
        },
      });
    w.webAnswers.push(
      page([
        listed("2027-11-04T00:00:00.000+0000", "31094501"),
        listed("2027-06-10T00:00:00.000+0000", "31094501"),
        listed("2027-06-10T00:00:00.000+0000", "31094502"),
      ]),
    );
    expect(await readEuPortal(w.ports)).toMatchObject({
      calls: [
        {
          status: "OPEN",
          dates: [
            { kind: "CUT_OFF", day: "2027-06-10" },
            { kind: "CUT_OFF", day: "2027-11-04" },
          ],
        },
      ],
    });
  });

  it("falls back to a cascade call's reference, short title and further information", async () => {
    const w = world();
    w.webAnswers.push(
      page([
        cascade("77", {
          callccm2Id: undefined,
          caName: undefined,
          description: undefined,
          projectAcronym: undefined,
        }),
        cascade("78", {
          callccm2Id: undefined,
          caName: undefined,
          callTitle: undefined,
          description: undefined,
          furtherInformation: undefined,
          projectAcronym: undefined,
          projectName: undefined,
        }),
      ]),
    );
    expect(await readEuPortal(w.ports)).toMatchObject({
      ok: true,
      calls: [
        {
          externalId: "CASCADE-77",
          title: "Vouchers for small firms, round 77",
          funder: "National Hub of Exampleland",
          summary: "Read the guide first.",
        },
        {
          externalId: "CASCADE-78",
          title: "Vouchers for small firms, round 78",
          funder: null,
          summary: null,
        },
      ],
    });
  });

  it("leaves out a cascade call without a number of its own or a name, never another's", async () => {
    const w = world();
    w.webAnswers.push(
      page([
        { ...cascade("1", { callccm2Id: undefined }), reference: "ref-1" },
        { ...cascade("4", { callccm2Id: undefined }), reference: null },
        {
          ...cascade("2", { caName: undefined, callTitle: undefined }),
          summary: " ",
        },
        cascade("3"),
      ]),
    );
    const reading = await readEuPortal(w.ports);
    expect(
      "calls" in reading && reading.calls.map((call) => call.externalId),
    ).toEqual(["CASCADE-3"]);
  });

  it("fills what the first result of a call lacks from a later one", async () => {
    const w = world();
    const bare = {
      description: undefined,
      furtherInformation: undefined,
      projectAcronym: undefined,
      projectName: undefined,
      title: undefined,
    };
    w.webAnswers.push(
      page([
        { ...cascade("5", bare), summary: null },
        cascade("5"),
        result({
          reference: "X",
          url: "/relative",
          metadata: { title: ["Another kind"], type: ["2"] },
        }),
        result({
          reference: "X",
          url: "https://example.org/x",
          metadata: { title: ["Another kind"], type: ["2"] },
        }),
      ]),
    );
    expect(await readEuPortal(w.ports)).toMatchObject({
      calls: [
        {
          externalId: "CASCADE-5",
          funder: "NH-XY (National Hub of Exampleland)",
          programme: "Coordinating the national hubs",
          summary:
            "Who can apply? Small firms & start-ups Up to EUR 20 000 per firm.",
        },
        { externalId: "X", url: "https://example.org/x" },
      ],
    });
  });

  it("remembers how the reader listed a cascade call before, as far as it can", async () => {
    const w = world();
    w.webAnswers.push(
      page([
        { ...cascade("6", { identifier: undefined }), summary: null },
        {
          ...cascade("7", { identifier: undefined }),
          reference: null,
          url: null,
        },
      ]),
    );
    const reading = await readEuPortal(w.ports);
    const [listed, unknown] = "calls" in reading ? reading.calls : [];
    expect(listed.formerly).toEqual({
      externalId: "6COMPETITIVE_CALLen",
      url: `${CASCADE_PAGE}900001`,
      summary: null,
    });
    expect(unknown).not.toHaveProperty("formerly");
    expect(unknown.externalId).toBe("CASCADE-7");
  });

  it("names a project by its acronym alone when its name is long or the same", async () => {
    const w = world();
    w.webAnswers.push(
      page([
        cascade("1", { projectName: ["A".repeat(81)] }),
        cascade("2", { projectName: ["nh-xy"] }),
      ]),
    );
    expect(await readEuPortal(w.ports)).toMatchObject({
      calls: [{ funder: "NH-XY" }, { funder: "NH-XY" }],
    });
  });

  it("gives a topic a summary of its own text, without HTML, cut at a word", async () => {
    const w = world();
    const sentence =
      "<p>Projects build open tools for research data &amp; code.</p>";
    w.webAnswers.push(
      page([
        result({
          metadata: {
            identifier: ["LONG"],
            title: ["Open tools"],
            type: ["1"],
            descriptionByte: [sentence.repeat(60)],
          },
        }),
        result({
          metadata: {
            identifier: ["SHORT"],
            title: ["Open tools"],
            type: ["1"],
            descriptionByte: [sentence],
          },
        }),
        result({
          metadata: {
            identifier: ["ONE-WORD"],
            title: ["Open tools"],
            type: ["1"],
            descriptionByte: [`<p>${"a".repeat(2000)}</p>`],
          },
        }),
      ]),
    );
    const reading = await readEuPortal(w.ports);
    const [long, short, word] = "calls" in reading ? reading.calls : [];
    // A text without a space to cut at is cut at the cap.
    expect(word.summary).toBe(`${"a".repeat(SUMMARY_MOST - 1)}…`);
    expect(short.summary).toBe(
      "Projects build open tools for research data & code.",
    );
    // Cut before the cap, at the end of a word, and marked as cut.
    const whole = Array(60).fill(short.summary).join(" ");
    const kept = long.summary?.slice(0, -1) ?? "";
    expect(long.summary?.length).toBeLessThanOrEqual(SUMMARY_MOST);
    expect(long.summary?.endsWith("…")).toBe(true);
    expect(whole.startsWith(kept)).toBe(true);
    expect(whole[kept.length]).toBe(" ");
  });

  it("gives no summary that only repeats the title or cuts it short", async () => {
    const w = world();
    w.webAnswers.push(
      page([
        result({
          summary: "Safety &amp; data",
          metadata: {
            identifier: ["A"],
            title: ["Safety & data"],
            type: ["1"],
          },
        }),
        result({
          summary: "Safety & data for small",
          metadata: {
            identifier: ["B"],
            title: ["Safety & data for small firms"],
            type: ["1"],
          },
        }),
        cascade("3", { description: undefined, furtherInformation: undefined }),
      ]),
    );
    expect(await readEuPortal(w.ports)).toMatchObject({
      calls: [{ summary: null }, { summary: null }, { summary: null }],
    });
  });

  it("keeps a call whose text has an odd shape, without the text", async () => {
    const w = world();
    w.webAnswers.push(
      page([
        result({
          metadata: {
            identifier: ["A"],
            title: ["Open tools"],
            type: ["1"],
            descriptionByte: { html: "<p>Text</p>" },
          },
        }),
        cascade("2", { caName: 5, description: [7], projectName: "Hub" }),
      ]),
    );
    expect(await readEuPortal(w.ports)).toMatchObject({
      ok: true,
      calls: [
        { externalId: "A", summary: "Tools for open research data" },
        {
          externalId: "CASCADE-2",
          title: "Vouchers for small firms, round 2",
          funder: "NH-XY",
          summary: "Read the guide first.",
        },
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
