import { describe, expect, it } from "vitest";
import {
  VAULT_TOPICS_QUERY,
  vaultNodes,
  vaultTopicNames,
  vaultTrouble,
} from "../query.js";
import { filterTopics, notesOf, topicReport } from "../topics.js";
import type { VaultNode } from "../topics.js";

function note(
  id: string,
  topics: string[],
  values: Partial<VaultNode> = {},
): VaultNode {
  return {
    documentId: id,
    title: `Note ${id}`,
    status: "CANONICAL",
    documentType: "bai/knowledge-note",
    noteType: "concept",
    topics,
    ...values,
  };
}

const NODES: VaultNode[] = [
  note("n1", ["Hardware"]),
  note("n2", ["Hardware", "Finance"]),
  note("n3", ["Hardware", "Finance", "Legal"]),
  note("n4", ["Finance"]),
  note("n5", []),
  note("n6", ["Hardware"], { status: "MOC" }),
  note("n7", ["Hardware"], { status: "scope" }),
  note("n8", ["Hardware"], { status: "WBS" }),
  note("n9", ["Software"]),
];

describe("vault topic report", () => {
  it("counts only notes, never maps, scopes or work breakdowns", () => {
    expect(notesOf(NODES).map((node) => node.documentId)).toEqual([
      "n1",
      "n2",
      "n3",
      "n4",
      "n5",
      "n9",
    ]);
  });

  it("counts knowledge notes approved or in review, not drafts, archived notes or other graph records", () => {
    const nodes: VaultNode[] = [
      note("open", ["Hardware"], { status: "CANONICAL" }),
      note("draft", ["Hardware"], { status: "DRAFT" }),
      note("review", ["Hardware"], { status: "IN_REVIEW" }),
      note("archived", ["Hardware"], { status: "ARCHIVED" }),
      note("claim", ["Hardware"], {
        documentType: "bai/research-claim",
        status: "CANONICAL",
      }),
      note("tension", ["Hardware"], {
        documentType: "bai/tension",
        status: "OPEN",
      }),
      note("observation", ["Hardware"], {
        documentType: "bai/observation",
        status: "PENDING",
      }),
      note("moc", ["Hardware"], {
        documentType: "bai/moc",
        status: "MOC",
      }),
      note("scope", ["Hardware"], {
        documentType: "powerhouse/scopeofwork",
        status: "SCOPE",
      }),
      note("wbs", ["Hardware"], { documentType: "bai/wbs", status: "WBS" }),
      note("untyped", ["Hardware"], { documentType: null }),
    ];
    expect(notesOf(nodes).map((node) => node.documentId)).toEqual([
      "open",
      "review",
    ]);
    const report = topicReport(nodes, {
      approvedTopics: ["Hardware"],
      keptFromModels: [],
    });
    expect(report.notes).toBe(2);
    expect(report.open).toBe(2);
    expect(report.approved).toEqual([{ topic: "Hardware", notes: 2, open: 2 }]);
  });

  it("opens nothing while no topic is approved", () => {
    const report = topicReport(NODES, {
      approvedTopics: [],
      keptFromModels: [],
    });
    expect(report.notes).toBe(6);
    expect(report.open).toBe(0);
    expect(report.withoutTopics).toBe(1);
    expect(report.approved).toEqual([]);
  });

  it("says how many more notes each topic would open, and what blocks the rest", () => {
    const report = topicReport(NODES, {
      approvedTopics: [],
      keptFromModels: [],
    });
    const hardware = report.unapproved.find(
      (each) => each.topic === "Hardware",
    );
    expect(hardware).toEqual({
      topic: "Hardware",
      notes: 3,
      wouldOpen: 1,
      stillClosed: 2,
      blockedBy: [
        { topic: "Finance", notes: 2 },
        { topic: "Legal", notes: 1 },
      ],
      examples: ["Note n1"],
    });
    const legal = report.unapproved.find((each) => each.topic === "Legal");
    expect(legal).toMatchObject({ notes: 1, wouldOpen: 0, stillClosed: 1 });
    expect(legal?.blockedBy.map((each) => each.topic)).toEqual([
      "Finance",
      "Hardware",
    ]);
  });

  it("orders unapproved topics by what they would open", () => {
    const report = topicReport(NODES, {
      approvedTopics: [],
      keptFromModels: [],
    });
    // Finance, Hardware and Software each open one note alone; the one that closes more comes first.
    expect(report.unapproved.map((each) => each.topic)).toEqual([
      "Finance",
      "Hardware",
      "Software",
      "Legal",
    ]);
  });

  it("needs every topic of a note approved, not just one", () => {
    const report = topicReport(NODES, {
      approvedTopics: ["Hardware"],
      keptFromModels: [],
    });
    expect(report.open).toBe(1);
    expect(report.approved).toEqual([{ topic: "Hardware", notes: 3, open: 1 }]);
    const finance = report.unapproved.find((each) => each.topic === "Finance");
    // n2 opens with Finance. n3 still waits for Legal, and n4 opens too.
    expect(finance).toMatchObject({
      notes: 3,
      wouldOpen: 2,
      stillClosed: 1,
      blockedBy: [{ topic: "Legal", notes: 1 }],
    });
    expect(report.unapproved.some((each) => each.topic === "Hardware")).toBe(
      false,
    );
  });

  it("matches topic names whatever their case or spacing", () => {
    const report = topicReport(
      [note("a", [" hardware "]), note("b", ["HARDWARE", "Finance"])],
      { approvedTopics: ["Hardware"], keptFromModels: [] },
    );
    expect(report.open).toBe(1);
    expect(report.approved[0]).toEqual({
      topic: "Hardware",
      notes: 2,
      open: 1,
    });
  });

  it("flags an approved topic that no note has", () => {
    const report = topicReport(NODES, {
      approvedTopics: ["Hardwear"],
      keptFromModels: [],
    });
    expect(report.approved).toEqual([{ topic: "Hardwear", notes: 0, open: 0 }]);
    expect(report.open).toBe(0);
  });

  it("never opens a note kept from models, and never counts it as closed by a topic", () => {
    const report = topicReport(NODES, {
      approvedTopics: ["Hardware"],
      keptFromModels: [{ documentId: "n1" }],
    });
    expect(report.open).toBe(0);
    expect(report.kept).toBe(1);
    expect(report.approved).toEqual([{ topic: "Hardware", notes: 3, open: 0 }]);
  });

  it("counts a note once when it names a topic twice", () => {
    const report = topicReport([note("a", ["Finance", "finance"])], {
      approvedTopics: [],
      keptFromModels: [],
    });
    expect(report.unapproved).toHaveLength(1);
    expect(report.unapproved[0]).toMatchObject({ notes: 1, wouldOpen: 1 });
  });

  it("gives titles as examples, a few at most, and never more than titles", () => {
    const many = Array.from({ length: 8 }, (_, at) =>
      note(`m${at}`, ["Finance"], { title: at === 0 ? "  " : `Title ${at}` }),
    );
    const report = topicReport(many, {
      approvedTopics: [],
      keptFromModels: [],
    });
    expect(report.unapproved[0].examples).toEqual([
      "Title 1",
      "Title 2",
      "Title 3",
      "Title 4",
      "Title 5",
    ]);
    expect(Object.keys(report.unapproved[0])).not.toContain("content");
  });

  it("filters topics by part of their name", () => {
    const topics = [{ topic: "Hardware" }, { topic: "Software" }];
    expect(filterTopics(topics, " WARE ")).toHaveLength(2);
    expect(filterTopics(topics, "soft")).toEqual([{ topic: "Software" }]);
    expect(filterTopics(topics, "")).toHaveLength(2);
  });
});

describe("vault query", () => {
  it("asks for no note text and changes nothing", () => {
    expect(VAULT_TOPICS_QUERY).not.toMatch(/content|mutation/i);
    expect(VAULT_TOPICS_QUERY).toContain("knowledgeGraphNodes");
    expect(VAULT_TOPICS_QUERY).toContain("documentType");
    expect(VAULT_TOPICS_QUERY).toContain("status");
  });

  it("says exactly why the vault gave no answer", () => {
    const problem = (kind: string, message = "") =>
      ({ kind, message }) as Parameters<typeof vaultTrouble>[0];
    expect(vaultTrouble(problem("NOT_SIGNED_IN"))).toBe("NOT_SIGNED_IN");
    expect(vaultTrouble(problem("FORBIDDEN"))).toBe("MAY_NOT_READ");
    expect(vaultTrouble(problem("OFFLINE"))).toBe("OFFLINE");
    expect(vaultTrouble(problem("OTHER", "Unknown failure."))).toBe("OTHER");
    expect(
      vaultTrouble(
        problem(
          "OTHER",
          "The server has no knowledge vault at its graph address.",
        ),
      ),
    ).toBe("NO_VAULT_HERE");
    expect(
      vaultTrouble(
        problem(
          "OTHER",
          'Cannot query field "knowledgeGraphTopics" on type "Query".',
        ),
      ),
    ).toBe("NO_VAULT_HERE");
    expect(vaultTrouble(problem("OTHER", "Drive with id abc not found"))).toBe(
      "DRIVE_NOT_FOUND",
    );
    expect(vaultTrouble(problem("REJECTED", "Something else"))).toBe("OTHER");
  });

  it("tells an answer without notes from a vault with none", () => {
    expect(vaultNodes(undefined)).toBeNull();
    expect(vaultNodes({ knowledgeGraphNodes: null })).toBeNull();
    expect(vaultNodes({ knowledgeGraphNodes: [] })).toEqual([]);
  });

  it("lists every topic name once, from approved notes only", () => {
    expect(
      vaultTopicNames({
        knowledgeGraphNodes: [
          note("a", [" hardware ", "Finance"]),
          note("b", ["hardware"]),
          note("draft", ["Secret"], { status: "DRAFT" }),
          note("claim", ["Claimed"], {
            documentType: "bai/research-claim",
            status: "CANONICAL",
          }),
          note("moc", ["Mapped"], {
            documentType: "bai/moc",
            status: "MOC",
          }),
        ],
      }),
    ).toEqual(["Finance", "hardware"]);
    expect(vaultTopicNames(undefined)).toEqual([]);
  });
});
