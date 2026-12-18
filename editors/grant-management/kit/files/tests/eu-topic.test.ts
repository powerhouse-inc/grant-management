import { describe, expect, it } from "vitest";
import { quoteIsOnPage } from "../../rules/quote-is-on-page.js";
import { PROBLEMS, readFileText, topicDataLink, topicText } from "../index.js";
import { PAGE_MOST } from "../split-pages.js";

const SCREEN =
  "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/";
const DATA =
  "https://ec.europa.eu/info/funding-tenders/opportunities/data/topicDetails/";

/** A day as the portal's JSON gives it: milliseconds at midnight UTC. */
const ms = (day: string) => String(Date.parse(`${day}T00:00:00.000Z`));

/** A topic's JSON, in the shape the portal gives one. Everything in it is invented. */
const topic = (over: Record<string, unknown> = {}) => ({
  TopicDetails: {
    type: 1,
    ccm2Id: 900002,
    identifier: "EXAMPLE-2027-TOOLS-01",
    title: "Open tools for research data",
    callIdentifier: "EXAMPLE-2027",
    callTitle: "Example research tools",
    frameworkProgramme: {
      id: 1,
      abbreviation: "EXAMPLE",
      description: "Example Programme (EXAMPLE)",
    },
    actions: [
      {
        status: { id: 31094502, abbreviation: "Open" },
        types: [{ typeOfAction: "EXAMPLE-RIA Research Actions" }],
        plannedOpeningDate: ms("2027-02-01"),
        deadlineDates: [ms("2027-09-15"), ms("2027-04-20")],
      },
    ],
    budgetOverviewJSONItem: {
      budgetTopicActionMap: {
        "1": [
          {
            action: "EXAMPLE-2027-TOOLS-01 - EXAMPLE-RIA Research Actions",
            deadlineModel: "two-stage",
            budgetYearMap: { "2027": "12000000" },
            expectedGrants: 3,
            minContribution: 3000000,
            maxContribution: 4000000,
          },
        ],
        "2": [
          {
            action: "EXAMPLE-2027-TOOLS-02 - EXAMPLE-RIA Research Actions",
            budgetYearMap: { "2027": "99000000" },
          },
        ],
      },
    },
    description:
      '<p class="topicdescriptionkind">Expected Outcome:</p><p>Projects build <strong>open tools</strong> for research data &amp; code.</p><ul><li>Tools are free to use.</li></ul>',
    conditions:
      '<div class="eui-u-mt-l>"><h4>General conditions</h4><p>Applicants must be legal entities in a member state.</p></div>',
    sepTemplate: "<p>Submission opens on the opening date.</p>",
    supportInfo: "<p>Read the online manual.</p>",
    links: [],
    ...over,
  },
});

const bytesOf = (value: unknown) =>
  new TextEncoder().encode(
    typeof value === "string" ? value : JSON.stringify(value),
  );

describe("topicDataLink", () => {
  it("gives the JSON of a topic for a link to its page, in lower case", () => {
    expect(topicDataLink(`${SCREEN}EXAMPLE-2027-TOOLS-01`)).toBe(
      `${DATA}example-2027-tools-01.json`,
    );
    expect(
      topicDataLink(
        ` ${SCREEN.replace("https:", "http:")}example-2027-tools-01;callCode=null;freeTextSearchKeyword=?order=DESC#top `,
      ),
    ).toBe(`${DATA}example-2027-tools-01.json`);
    expect(topicDataLink(`${SCREEN}example-2027-tools-01/`)).toBe(
      `${DATA}example-2027-tools-01.json`,
    );
  });

  it("leaves every other link alone", () => {
    for (const link of [
      "https://northwind.example/calls/open-tools",
      `https://ec.europa.eu.example/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/x-1`,
      "https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/competitive-calls-cs/4321",
      `${SCREEN}`,
      `${SCREEN}a%20b`,
      `${SCREEN}%E0%A4%A`,
      "ftp://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/topic-details/x-1",
      "not a link",
    ]) {
      expect(topicDataLink(link)).toBeNull();
    }
  });
});

describe("readFileText on an EU topic's JSON", () => {
  it("reads it as the page shows it: a head with ids, days and budget, then the topic's text", async () => {
    const file = await readFileText(bytesOf(topic()), {
      name: "example-2027-tools-01.json",
      mimeType: "application/json",
    });
    expect(file).toStrictEqual({
      kind: "TEXT",
      pages: [
        [
          "Open tools for research data",
          "Topic: EXAMPLE-2027-TOOLS-01",
          "Call: Example research tools (EXAMPLE-2027)",
          "Programme: Example Programme (EXAMPLE)",
          "Type of action: EXAMPLE-RIA Research Actions",
          "Opening: 2027-02-01",
          "Deadline: 2027-04-20, 2027-09-15",
          "Budget: EUR 12,000,000 (2027)",
          "Expected number of grants: 3",
          "Estimated EU contribution per project: EUR 3,000,000 to EUR 4,000,000",
          "Deadline model: two-stage",
          "",
          "Description",
          "",
          "Expected Outcome:",
          "Projects build open tools for research data & code.",
          "Tools are free to use.",
          "",
          "Conditions",
          "",
          "General conditions",
          "Applicants must be legal entities in a member state.",
          "",
          "Submission",
          "",
          "Submission opens on the opening date.",
        ].join("\n"),
      ],
      problem: null,
    });
    expect(
      quoteIsOnPage(
        "Projects build open tools for research data & code.",
        1,
        file.pages,
      ),
    ).toBe(true);
    expect(quoteIsOnPage("EUR 3,000,000 to EUR 4,000,000", 1, file.pages)).toBe(
      true,
    );
  });

  it("reads the JSON by its bytes when the stored copy has no name to go by", async () => {
    const file = await readFileText(bytesOf(topic()), {
      name: "EXAMPLE-2027-TOOLS-01",
      mimeType: "application/json; charset=utf-8",
    });
    expect(file.pages[0]).toMatch(/^Open tools for research data\nTopic: /);
  });

  it("splits a long topic into pages like any long text", async () => {
    const long = `<p>${"Tools are free to use. ".repeat(600)}</p>`;
    const file = await readFileText(bytesOf(topic({ conditions: long })), {
      name: "t.json",
    });
    expect(file.pages.length).toBeGreaterThan(1);
    expect(file.pages.every((page) => page.length <= PAGE_MOST)).toBe(true);
  });

  it("gives what it has of a topic with parts missing or of another shape", () => {
    expect(
      topicText(
        JSON.stringify({
          TopicDetails: {
            title: " Only a title ",
            frameworkProgramme: "EXAMPLE",
            actions: [
              "open",
              {
                types: ["x", { typeOfAction: 5 }],
                plannedOpeningDate: true,
                deadlineDates: ["soon", -1, ms("2027-09-15")],
              },
            ],
            budgetOverviewJSONItem: { budgetTopicActionMap: [] },
            description: 7,
          },
        }),
      ),
    ).toBe("Only a title\nDeadline: 2027-09-15");
    expect(
      topicText(
        JSON.stringify({
          TopicDetails: {
            identifier: "EXAMPLE-2027-TOOLS-01",
            callIdentifier: "EXAMPLE-2027",
            budgetOverviewJSONItem: {
              budgetTopicActionMap: {
                "1": [
                  "x",
                  {
                    action: "EXAMPLE-2027-TOOLS-01",
                    budgetYearMap: { "2027": "0", "2028": "abc" },
                    expectedGrants: 0,
                    minContribution: 50000,
                    maxContribution: 0,
                  },
                ],
                "2": [
                  {
                    action: "example-2027-tools-01 - Grants",
                    maxContribution: "60000",
                    minContribution: true,
                  },
                  { budgetYearMap: { "2027": "70000" } },
                  { action: "EXAMPLE-2027-TOOLS-01", deadlineModel: " " },
                ],
              },
            },
          },
        }),
      ),
    ).toBe(
      [
        "Topic: EXAMPLE-2027-TOOLS-01",
        "Call: EXAMPLE-2027",
        "Estimated EU contribution per project: at least EUR 50,000",
        "Estimated EU contribution per project: EUR 60,000",
      ].join("\n"),
    );
  });

  it("leaves out a budget it can't read", () => {
    expect(
      topicText(
        JSON.stringify({
          TopicDetails: {
            identifier: "EXAMPLE-2027-TOOLS-01",
            budgetOverviewJSONItem: { budgetTopicActionMap: ["none"] },
          },
        }),
      ),
    ).toBe("Topic: EXAMPLE-2027-TOOLS-01");
  });

  it("says a topic with no text has none", async () => {
    expect(
      await readFileText(bytesOf({ TopicDetails: { description: " " } }), {
        name: "t.json",
      }),
    ).toStrictEqual({ kind: "TEXT", pages: [], problem: PROBLEMS.textNoText });
  });

  it("reads any other JSON, or a broken one, as plain text", async () => {
    expect(topicText("12")).toBeNull();
    for (const text of [
      '{"title": "Not a topic"}',
      '{"TopicDetails": "none"}',
      '{"TopicDetails": {',
      '["TopicDetails"]',
      "12",
    ]) {
      expect(
        await readFileText(bytesOf(text), { name: "other.json" }),
      ).toStrictEqual({ kind: "TEXT", pages: [text], problem: null });
    }
  });
});
