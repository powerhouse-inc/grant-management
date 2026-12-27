/** What Grant Management offers an AI of another app: its history tools through the caller's own `ask`, and what it withholds. */
import { describe, expect, it } from "vitest";
import { GrantCall } from "../../document-models/grant-call/index.js";
import {
  assistant,
  offerAssistant,
  type AssistantContext,
} from "./assistant.js";

const MIRA = "0x1111111111111111111111111111111111111111";
const KEPT = "we plan to sell the harbour workshop before the summer";
const aiRule = (rule: string) => ({ rule });

const item = (
  id: string,
  documentType: string,
  global: object,
  revision = 3,
) => ({
  id,
  documentType: `grant-management/${documentType}`,
  name: id,
  createdAtUtcIso: "2026-12-01T08:00:00.000Z",
  lastModifiedAtUtcIso: "2026-12-20T08:00:00.000Z",
  revisionsList: [{ scope: "global", revision }],
  state: { global },
});
const ITEMS = [
  item("call-open", "call", {
    title: "Harbour fund",
    aiRule: aiRule("ALLOWED"),
  }),
  item("call-banned", "call", {
    title: "Quiet fund",
    aiRule: aiRule("BANNED"),
  }),
  item("call-gone", "call", { title: "Removed", aiRule: null }),
  item("source-1", "source", { title: "Harbour portal" }),
  item("company-1", "company", { facts: [] }),
  item("cv-1", "evidence", { kind: "CV", title: "Zephyrine's CV" }),
  item("settings", "settings", {
    people: [{ address: MIRA, name: "Mira Holt", email: "mira@example.com" }],
    keptFromModels: [{ id: "k", text: KEPT }],
  }),
];
const operation = (index: number, type: string, input: object) => ({
  index,
  timestampUtcMs: "2026-12-20T08:00:00.000Z",
  action: { type, input, context: { signer: { user: { address: MIRA } } } },
});

function question(more: object[] = []) {
  const read: string[] = [];
  const operations = [
    operation(0, "CORRECT_DATE", { at: "2027-01-29T11:00:00.000Z" }),
    operation(1, "SET_FIT", {
      companyId: "company-1",
      score: 87,
      reason: "marigold",
    }),
    operation(2, "SET_CALL_DETAILS", {
      source: { kind: "EVIDENCE", documentId: "cv-1", quote: "zephyrine" },
    }),
    ...more,
  ];
  const ctx: AssistantContext = {
    driveId: "grants-1",
    now: Date.parse("2026-12-26T10:00:00.000Z"),
    types: ["grant-management/call"],
    names: () => Promise.resolve(new Map()),
    ask: (subgraph, query, variables = {}) => {
      expect(subgraph).toBeNull();
      if (query.includes("query Records")) {
        const items = ITEMS.filter((i) => i.documentType === variables.type);
        return Promise.resolve({ findDocuments: { items } });
      }
      if (query.includes("query Drive")) {
        const nodes = ITEMS.filter(({ id }) => id !== "call-gone").map(
          ({ id, documentType }) => ({ id, documentType, kind: "file" }),
        );
        return Promise.resolve({
          document: { document: { state: { global: { nodes } } } },
        });
      }
      read.push(String(variables.id));
      return Promise.resolve({
        document: { document: { operations: { items: operations } } },
      });
    },
  };
  const run = (name: string, args: Record<string, unknown> = {}) => {
    const tool = assistant.tools.find((t) => t.name === name);
    if (!tool) throw new Error(`no tool ${name}`);
    return tool.run(args, ctx);
  };
  const clean = (type: string, state: object) =>
    assistant.clean(
      [{ id: "one", type: `grant-management/${type}`, name: "One", state }],
      ctx,
    );
  return { read, run, clean };
}

describe("what Grant Management offers", () => {
  it("is left in the shared registry and only reads", () => {
    const shared = globalThis as {
      [key: symbol]: Map<string, unknown> | undefined;
    };
    offerAssistant();
    offerAssistant();
    expect([
      ...(shared[Symbol.for("powerhouse.assistants")]?.keys() ?? []),
    ]).toEqual(["@powerhousedao/grant-management"]);
    shared[Symbol.for("powerhouse.assistants")] = undefined;
    expect(assistant.tools.map(({ name, reads }) => [name, reads])).toEqual([
      ["getRecentChanges", true],
      ["getRecordHistory", true],
    ]);
  });

  it("says what changed among the calls, without those whose funder bans AI", async () => {
    const { text, documents } = await question().run("getRecentChanges");
    expect(text).toContain("Harbour fund");
    expect(text).toContain("the funder bans AI for this call");
    expect(text).not.toMatch(/Quiet fund|Removed|Harbour portal|company-1/);
    expect(documents).toEqual([
      { id: "call-open", title: "Harbour fund" },
      { id: "call-banned", title: "A call that AI may not read" },
    ]);
  });

  it("says who changed a call by name, without fits and private files", async () => {
    const { text, documents } = await question().run("getRecordHistory", {
      documentId: "call-open",
    });
    expect(text).toContain('"by":"Mira Holt"');
    expect(text).toContain("2027-01-29");
    expect(text).not.toMatch(/marigold|87|company-1|zephyrine|mira@/);
    expect(documents).toEqual([{ id: "call-open", title: "Harbour fund" }]);
  });

  it("refuses a history that quotes what a person kept from AI", async () => {
    const quoting = operation(3, "SET_CALL_DETAILS", { summary: KEPT });
    const { text, documents } = await question([quoting]).run(
      "getRecordHistory",
      { documentId: "call-open" },
    );
    expect(text).toContain("Refused");
    expect(text).not.toContain("harbour workshop");
    expect(documents).toEqual([]);
  });

  it("tells nothing of a call whose funder bans AI", async () => {
    const { text } = await question().run("getRecordHistory", {
      documentId: "call-banned",
    });
    expect(text).toContain("the funder bans AI");
    expect(text).not.toMatch(/Quiet fund|2027-01-29/);
  });

  it.each([
    "company-1",
    "cv-1",
    "settings",
    "source-1",
    "call-gone",
    "grants-1",
  ])("reads no history of %s", async (documentId) => {
    const { read, run } = question();
    const { text } = await run("getRecordHistory", { documentId });
    expect(text).toBe("That isn't the id of a record you can read here.");
    expect(read).toEqual([]);
  });

  it("says in words how a reading stands and why it failed, not in codes", async () => {
    const { text } = await question([
      operation(3, "FAIL_READING", { tryAgain: false, why: "NO_ITEMS" }),
    ]).run("getRecordHistory", { documentId: "call-open" });
    expect(text).toContain("add the file that lists them");
    const { state } = GrantCall.utils.createDocument();
    const [{ state: read }] = await question().clean("call", {
      ...state.global,
      title: "One",
      files: [{ id: "f", name: "winter", url: null, problem: null }],
      reading: "FAILED",
      readingProblem: "NEEDS_BROWSER",
    });
    expect((read as { reading: string }).reading).toMatch(
      /^Couldn't be read\. .*only in a browser.*paste its text/,
    );
    expect(`${text}${JSON.stringify(read)}`).not.toMatch(
      /NO_ITEMS|NEEDS_BROWSER|"FAILED"/,
    );
  });

  it("tells what each change needs with the change, so only bots that may do it pay for it", () => {
    const { instructions, tools, changes } = assistant;
    for (const { name, description } of changes) {
      expect(instructions).not.toContain(name);
      expect(description.length).toBeGreaterThan(80);
    }
    // Power Chat gives an app's tools from the start up to 6,000 letters.
    const offered = JSON.stringify(
      tools.map(({ name, description, parameters }) => [
        name,
        description,
        parameters,
      ]),
    );
    expect(instructions.length + offered.length).toBeLessThan(4500);
  });

  it("applies its own rules to a record that is read otherwise", async () => {
    const { clean } = question();
    const state = { title: "One", aiRule: null, fits: [{ score: 87 }] };
    expect(await clean("call", state)).toEqual([
      {
        id: "one",
        name: "One",
        state: { title: "One", aiRule: null, fits: [{}] },
      },
    ]);
    const banned = await clean("call", { ...state, aiRule: aiRule("BANNED") });
    expect(banned[0].name).toBe("A call that AI may not read");
    expect(JSON.stringify(banned)).not.toContain('"One"');
    const quoting = await clean("source", { title: `Note: ${KEPT}` });
    expect(JSON.stringify(quoting)).not.toContain("workshop");
  });
});
