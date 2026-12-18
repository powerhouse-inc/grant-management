import { describe, expect, it } from "vitest";
import { redactToolResult } from "./redact.js";

const SECRET =
  "The Grantworks board privately prefers the rival bid from Northlight";

/** A reactor read as the tool returns it: the MCP envelope, JSON in its text. */
function envelope(result: unknown) {
  return {
    content: [{ type: "text", text: JSON.stringify(result) }],
    structuredContent: result,
  };
}

function leadView(documentType = "grant-management/company") {
  return {
    document: {
      id: "lead-1",
      documentType,
      name: "Grantworks Labs: pilot",
      state: {
        global: {
          name: "Grantworks Labs: pilot",
          status: "MET",
          nextSteps: [{ id: "n-1", text: "Send the pilot plan", doneAt: null }],
          confidentialItems: [
            {
              id: "c-1",
              text: SECRET,
              subjectContactId: null,
              addedBy: "0x1111aaaa2222bbbb3333cccc4444dddd5555eeee",
              addedAt: "2026-11-16T09:05:00.000Z",
            },
          ],
        },
      },
    },
  };
}

describe("redactToolResult: a Grant Management record read whole", () => {
  it.each(["grant-management/company", "grant-management/call"])(
    "withholds a %s's confidential items and keeps the rest",
    (type) => {
      const out = redactToolResult(
        { documentId: "lead-1" },
        envelope(leadView(type)),
      );
      expect(JSON.stringify(out)).not.toContain("Grantworks board");
      expect(out).toMatchObject({
        structuredContent: {
          document: {
            state: {
              global: {
                status: "MET",
                nextSteps: [{ text: "Send the pilot plan" }],
                confidentialItems: { withheld: 1 },
              },
            },
          },
        },
      });
    },
  );
});

/** A filtered read: the tool puts the filter's match where the state was. */
function filtered(match: unknown, documentType = "grant-management/company") {
  return envelope({
    document: {
      id: "lead-1",
      documentType,
      name: "Grantworks Labs: pilot",
      state: match,
    },
  });
}

describe("redactToolResult: a Grant Management record read through a filter", () => {
  it.each([
    "$.global.confidentialItems",
    "$.global.confidentialItems[*].text",
    "$..text",
    "$.global.*",
    "$.global[*]",
    "$.*",
    "$[?(@.confidentialItems)]",
    "$.global[?(@.length > 0)]",
    "$['global']['confidentialItems']",
    '$.global["confidential\\u0049tems"]',
    "$.global['nextSteps','confidentialItems']",
    "$.global",
    "$",
  ])("refuses %s, which can reach the confidential items", (filter) => {
    const out = redactToolResult(
      { documentId: "lead-1", filter },
      filtered([SECRET]),
    );
    expect(JSON.stringify(out)).not.toContain("Grantworks board");
    expect(out).toMatchObject({ isError: true });
  });

  it.each([
    "$.global.facts",
    "$.global.facts[?(@.doneAt == null)]",
    "$.global['messages'][0].text",
    " $.local.notes ",
  ])("lets %s through, which starts at a field of its own", (filter) => {
    const match = [{ id: "n-1", text: "Send the pilot plan" }];
    const out = redactToolResult(
      { documentId: "lead-1", filter },
      filtered(match),
    );
    expect(out).toMatchObject({
      structuredContent: { document: { state: match } },
    });
  });

  it("refuses the same filter when getDrive is pointed at a Grant Management record", () => {
    const out = redactToolResult(
      { documentId: "lead-1", filter: "$.global.confidentialItems" },
      envelope({
        drive: {
          id: "lead-1",
          documentType: "grant-management/company",
          state: [SECRET],
        },
      }),
    );
    expect(out).toMatchObject({ isError: true });
  });

  it("tells the agent how to read the record instead", () => {
    const out = redactToolResult(
      { documentId: "lead-1", filter: "$..text" },
      filtered([SECRET]),
    );
    expect(JSON.stringify(out)).toContain("$.global.facts");
  });

  it("leaves a filtered read of a document outside BD alone", () => {
    const match = [{ text: "Orvane allows three attempts" }];
    const out = redactToolResult(
      { documentId: "note-1", filter: "$..text" },
      filtered(match, "bai/knowledge-note"),
    );
    expect(out).toMatchObject({
      structuredContent: { document: { state: match } },
    });
  });
});

describe("redactToolResult: any other tool's result", () => {
  it("withholds the items of a vault read_document pointed at a Grant Management record", () => {
    const data = {
      documentId: "lead-1",
      title: "Grantworks Labs: pilot",
      documentType: "grant-management/company",
      text: "",
      meta: {
        status: "MET",
        confidentialItems: { count: 1, first: [{ id: "c-1", text: SECRET }] },
      },
    };
    const out = redactToolResult(
      { documentId: "lead-1" },
      {
        content: [
          {
            type: "text",
            text: 'read grant-management/company "Grantworks Labs: pilot"',
          },
        ],
        structuredContent: data,
      },
    );
    expect(JSON.stringify(out)).not.toContain("Grantworks board");
    expect(out).toMatchObject({
      structuredContent: {
        meta: { status: "MET", confidentialItems: { withheld: 1 } },
      },
      content: [
        { text: 'read grant-management/company "Grantworks Labs: pilot"' },
      ],
    });
  });

  it("cleans a result that carries only JSON text", () => {
    const out = redactToolResult(
      { documentId: "lead-1" },
      { content: [{ type: "text", text: JSON.stringify(leadView()) }] },
    );
    expect(JSON.stringify(out)).not.toContain("Grantworks board");
  });

  it("cleans a plain value that is not an envelope", () => {
    const out = redactToolResult({}, [
      { confidentialItems: [{ text: SECRET }] },
    ]);
    expect(out).toMatchObject([{ confidentialItems: { withheld: 1 } }]);
    expect(JSON.stringify(out)).not.toContain("Grantworks board");
  });

  it("withholds items the reactor already cut to a summary, without a count", () => {
    expect(
      redactToolResult({}, { confidentialItems: "[array of 3]" }),
    ).toMatchObject({
      confidentialItems: { withheld: null },
    });
  });

  it("keeps an empty list of confidential items, which hides nothing", () => {
    expect(redactToolResult({}, { confidentialItems: [] })).toEqual({
      confidentialItems: [],
    });
  });

  it("passes errors, prose and images through unchanged", () => {
    const error = {
      isError: true,
      content: [{ type: "text", text: "Error: no document lead-9" }],
    };
    expect(redactToolResult({ documentId: "lead-9" }, error)).toEqual(error);
    const image = {
      content: [
        { type: "image", data: "AAAA", mimeType: "image/png" },
        { type: "text", text: "42" },
      ],
    };
    expect(redactToolResult({}, image)).toEqual(image);
  });
});

describe("redactToolResult: a call's fit score never reaches the chat", () => {
  const callView = {
    document: {
      id: "call-1",
      documentType: "grant-management/call",
      state: {
        global: {
          title: "Green Pilots 2027",
          fits: [
            {
              companyId: "co-1",
              fits: true,
              score: 87,
              because: "Small company in the region",
              callVersion: 2,
            },
          ],
        },
      },
    },
  };

  it("drops the score from a call read whole, in the text and the structured result", () => {
    const out = redactToolResult({ documentId: "call-1" }, envelope(callView));
    expect(JSON.stringify(out)).not.toContain("87");
    expect(JSON.stringify(out)).not.toContain("score");
    expect(out).toMatchObject({
      structuredContent: {
        document: {
          state: {
            global: {
              fits: [{ fits: true, because: "Small company in the region" }],
            },
          },
        },
      },
    });
  });

  it("drops the score from SET_FIT operations and history rows", () => {
    const operations = {
      operations: [
        {
          action: {
            type: "SET_FIT",
            input: {
              companyId: "co-1",
              fits: true,
              score: 91,
              because: "Fits",
            },
          },
        },
      ],
    };
    const rows = [
      { change: "SET_FIT", details: { fitScore: 91, chance: 0.4 } },
    ];
    expect(
      JSON.stringify(redactToolResult({}, envelope(operations))),
    ).not.toContain("91");
    const plain = JSON.stringify(redactToolResult({}, rows));
    expect(plain).not.toContain("91");
    expect(plain).not.toContain("0.4");
  });

  it.each([
    "$.global.fits[0].score",
    "$.global.fits[*].score",
    "$.global.fits..score",
    "$.global.fits[?(@.fits==true)]",
    "$..score",
    "$.global['fits']['sc\\u006fre']",
  ])("refuses the filter %s", (filter) => {
    const out = redactToolResult(
      { documentId: "call-1", filter },
      envelope({ value: 87 }),
    );
    expect(out).toMatchObject({ isError: true });
    expect(JSON.stringify(out)).not.toContain("87");
  });

  it.each([
    "$.global.fits",
    "$.global.fits[0]",
    "$.global.fits[*]",
    "$.global.title",
  ])("lets the filter %s through without the score", (filter) => {
    const out = redactToolResult(
      { documentId: "call-1", filter },
      envelope({
        value: [{ companyId: "co-1", fits: true, score: 87, because: "Fits" }],
      }),
    );
    expect(out).not.toMatchObject({ isError: true });
    expect(JSON.stringify(out)).not.toContain("87");
  });
});
