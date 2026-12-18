import { describe, expect, it } from "vitest";
import {
  historyRows,
  isoTime,
  kindOf,
  MAX_DETAIL_CHARS,
  MAX_DETAIL_ITEMS,
  parseSince,
  recentChanges,
  trimDetails,
  type OperationLike,
  type RecordFacts,
} from "./history.js";

const MIRA = "0x1111111111111111111111111111111111111111";
const STRANGER = "0x2222222222222222222222222222222222222222";
const nameFor = (address: string) =>
  address === MIRA ? "Mira Lindqvist" : undefined;

function record(over: Partial<RecordFacts>): RecordFacts {
  return {
    documentId: "app-1",
    documentType: "grant-management/application",
    title: "Green Workshop pilot",
    createdAt: "2026-11-02T09:00:00.000Z",
    lastChangedAt: "2026-11-02T09:00:00.000Z",
    revision: 4,
    ...over,
  };
}

function op(
  index: number,
  type: string,
  input: unknown,
  over: Partial<OperationLike> = {},
): OperationLike {
  return {
    index,
    timestampUtcMs: `2026-11-1${index}T10:00:00.000Z`,
    action: {
      type,
      input,
      context: {
        signer: { user: { address: MIRA }, app: { name: "Grant Management" } },
      },
    },
    ...over,
  };
}

describe("kindOf: records in the team's words", () => {
  it.each([
    ["grant-management/settings", "settings"],
    ["grant-management/company", "company"],
    ["grant-management/evidence", "evidence"],
    ["grant-management/source", "source"],
    ["grant-management/call", "call"],
    ["grant-management/application", "application"],
    ["powerhouse/document-drive", "the Grant Management drive"],
  ])("calls %s a %s", (type, kind) => {
    expect(kindOf(type)).toBe(kind);
  });

  it("keeps a type it has no word for", () => {
    expect(kindOf("bai/knowledge-note")).toBe("bai/knowledge-note");
  });
});

describe("isoTime and parseSince", () => {
  it("reads ISO times and milliseconds as text, and keeps what it cannot read", () => {
    expect(isoTime("2026-11-18T09:55:00Z")).toBe("2026-11-18T09:55:00.000Z");
    expect(isoTime("1763459700000")).toBe("2025-11-18T09:55:00.000Z");
    expect(isoTime("not a time")).toBe("not a time");
  });

  it("takes no since, a date or a date-time, and says what is wrong with anything else", () => {
    expect(parseSince(undefined)).toEqual({ ms: undefined });
    expect(parseSince("")).toEqual({ ms: undefined });
    expect(parseSince(null)).toEqual({ ms: undefined });
    expect(parseSince("2026-11-16")).toEqual({ ms: Date.parse("2026-11-16") });
    expect(parseSince("last week")).toEqual({
      problem:
        'since must be an ISO date such as 2026-11-18, or a date-time; got "last week"',
    });
    expect(parseSince(17)).toEqual({
      problem:
        "since must be an ISO date such as 2026-11-18, or a date-time; got 17",
    });
  });
});

describe("recentChanges: what was added or changed", () => {
  const records = [
    record({
      documentId: "app-old",
      title: "Old application",
      lastChangedAt: "2026-11-03T08:00:00.000Z",
    }),
    record({
      documentId: "call-1",
      documentType: "grant-management/call",
      title: "Coastal microgrid call",
      createdAt: "2026-11-17T08:00:00.000Z",
      lastChangedAt: "2026-11-18T08:00:00.000Z",
    }),
    record({
      documentId: "app-2",
      title: "Northlight pilot",
      lastChangedAt: "2026-11-16T12:00:00.000Z",
    }),
    record({
      documentId: "app-3",
      title: "Alder pilot",
      lastChangedAt: "2026-11-16T12:00:00.000Z",
    }),
  ];

  it("lists the most recently changed first, a tie by title, in the team's words", () => {
    const out = recentChanges(records, { limit: 10 });
    expect(out.matching).toBe(4);
    expect(out.records.map((r) => r.documentId)).toEqual([
      "call-1",
      "app-3",
      "app-2",
      "app-old",
    ]);
    expect(out.records[0]).toEqual({
      documentId: "call-1",
      kind: "call",
      title: "Coastal microgrid call",
      createdAt: "2026-11-17T08:00:00.000Z",
      lastChangedAt: "2026-11-18T08:00:00.000Z",
      changes: 4,
    });
    expect(out).not.toHaveProperty("since");
  });

  it("keeps what was added or changed since a time, and marks what was added", () => {
    const out = recentChanges(records, {
      sinceMs: Date.parse("2026-11-16"),
      limit: 10,
    });
    expect(out.since).toBe("2026-11-16T00:00:00.000Z");
    expect(out.records.map((r) => [r.documentId, r.addedSince])).toEqual([
      ["call-1", true],
      ["app-3", false],
      ["app-2", false],
    ]);
  });

  it("narrows to one type and stops at the limit, saying how many matched", () => {
    const out = recentChanges(records, {
      documentType: "grant-management/application",
      limit: 1,
    });
    expect(out.matching).toBe(3);
    expect(out.records.map((r) => r.documentId)).toEqual(["app-3"]);
  });
});

describe("trimDetails: a change's details, short enough to read", () => {
  it("cuts long text and says how much was left out", () => {
    const long = "x".repeat(MAX_DETAIL_CHARS + 5);
    expect(trimDetails(long)).toBe(
      `${"x".repeat(MAX_DETAIL_CHARS)}… (5 more characters)`,
    );
    expect(trimDetails("short")).toBe("short");
  });

  it("cuts long lists, and stops following deep values", () => {
    const list = Array.from({ length: MAX_DETAIL_ITEMS + 3 }, (_, i) => i);
    const trimmed = trimDetails(list) as unknown[];
    expect(trimmed).toHaveLength(MAX_DETAIL_ITEMS + 1);
    expect(trimmed.at(-1)).toBe("… 3 more");
    expect(trimDetails(["a", "b"])).toEqual(["a", "b"]);
    expect(trimDetails({ a: { b: { c: { d: { e: 1 } } } } })).toEqual({
      a: { b: { c: { d: "…" } } },
    });
  });

  it("keeps numbers, booleans and null as they are", () => {
    expect(trimDetails({ n: 1, b: true, z: null })).toEqual({
      n: 1,
      b: true,
      z: null,
    });
  });
});

describe("historyRows: who changed a record, and how", () => {
  it("gives the newest change first, with the team member's name and the app", () => {
    const rows = historyRows(
      [
        op(1, "SET_NAME", { name: "Green Workshop" }),
        op(2, "SET_BRIEF", { name: "Workshop upgrade" }),
      ],
      nameFor,
    );
    expect(rows).toEqual([
      {
        at: "2026-11-12T10:00:00.000Z",
        change: "SET_BRIEF",
        by: "Mira Lindqvist",
        signer: MIRA,
        via: "Grant Management",
        details: { name: "Workshop upgrade" },
      },
      {
        at: "2026-11-11T10:00:00.000Z",
        change: "SET_NAME",
        by: "Mira Lindqvist",
        signer: MIRA,
        via: "Grant Management",
        details: { name: "Green Workshop" },
      },
    ]);
  });

  it("gives no name for a signer off the people list, and nothing for an unsigned change", () => {
    const rows = historyRows(
      [
        op(
          1,
          "SET_NAME",
          {},
          {
            action: {
              type: "SET_NAME",
              input: {},
              context: { signer: { user: { address: STRANGER } } },
            },
          },
        ),
        op(2, "SET_NAME", {}, { action: { type: "SET_NAME", input: {} } }),
      ],
      nameFor,
    );
    expect(rows.map((r) => [r.by, r.signer, r.via])).toEqual([
      [null, null, null],
      [null, STRANGER, null],
    ]);
  });

  it("says when a change was refused, by the reducer or by permissions", () => {
    const rows = historyRows(
      [
        op(1, "DECIDE", {}, { error: "Only from CONSIDERING" }),
        op(2, "DECIDE", {}, { deniedReason: "insufficient permissions" }),
        op(3, "SET_NAME", {}),
      ],
      nameFor,
    );
    expect(rows.map((r) => r.refused)).toEqual([
      undefined,
      "insufficient permissions",
      "Only from CONSIDERING",
    ]);
  });
});
