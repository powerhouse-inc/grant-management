import { describe, expect, it } from "vitest";
import type { CodeFinding } from "../../../kit/rules/index.js";
import {
  blockers,
  budgetPlace,
  callFocusOf,
  callSourceOf,
  codedFindingId,
  groupFindings,
  isBudgetCheck,
  isFormCheck,
  openCount,
  standingsOf,
  toCheckFindings,
} from "../findings.js";
import { aCall, finding, requirement, row } from "./fixtures.js";

const coded = (changes: Partial<CodeFinding> = {}): CodeFinding => ({
  check: "row.missing",
  blocks: true,
  rowId: "a",
  text: "Item 1 is required and isn't confirmed.",
  ...changes,
});

describe("codedFindingId", () => {
  it("gives the same fault on the same row the same id on every run", () => {
    expect(codedFindingId(coded())).toBe(codedFindingId(coded()));
    expect(codedFindingId(coded())).toMatch(
      /^code-row\.missing-a-[0-9a-f]{8}$/,
    );
  });

  it("tells apart another row, another check and another text", () => {
    const base = codedFindingId(coded());
    expect(codedFindingId(coded({ rowId: "b" }))).not.toBe(base);
    expect(codedFindingId(coded({ check: "row.over-limit" }))).not.toBe(base);
    expect(codedFindingId(coded({ text: "Another file." }))).not.toBe(base);
  });

  it("files a finding without a row under the whole application", () => {
    expect(codedFindingId(coded({ rowId: null }))).toContain("-all-");
  });
});

describe("toCheckFindings", () => {
  it("turns the findings of a run into the input of recordChecks", () => {
    expect(toCheckFindings([coded()])).toEqual([
      {
        id: codedFindingId(coded()),
        check: "row.missing",
        blocks: true,
        rowId: "a",
        text: "Item 1 is required and isn't confirmed.",
      },
    ]);
  });

  it("numbers two findings that would share an id, so neither is lost", () => {
    const ids = toCheckFindings([coded(), coded(), coded()]).map(
      (each) => each.id,
    );
    expect(new Set(ids).size).toBe(3);
    expect(ids[1]).toBe(`${ids[0]}-2`);
    expect(ids[2]).toBe(`${ids[0]}-3`);
  });
});

describe("budgetPlace", () => {
  it("puts a finding about the amount requested beside that amount", () => {
    for (const check of [
      "budget.no-request",
      "budget.over-eligible",
      "budget.over-rate",
      "budget.over-max",
      "budget.below-min",
    ]) {
      expect(budgetPlace(check)).toBe("REQUESTED");
    }
  });

  it("puts every other budget finding over the whole budget", () => {
    expect(budgetPlace("budget.similar-award")).toBe("BUDGET");
  });

  it("knows a budget check and a form check by name", () => {
    expect(isBudgetCheck("budget.over-max")).toBe(true);
    expect(isBudgetCheck("row.missing")).toBe(false);
    expect(isFormCheck("form.total-differs")).toBe(true);
    expect(isFormCheck("budget.over-max")).toBe(false);
  });
});

describe("groupFindings", () => {
  it("sorts findings to their row, the budget or the whole application", () => {
    const findings = [
      finding("f1", { rowId: "a" }),
      finding("f2", { rowId: "a", check: "row.over-limit" }),
      finding("f3", { check: "budget.over-rate" }),
      finding("f4"),
      finding("f5", { rowId: "gone" }),
      finding("f6", { rowId: "b", from: "MODEL", check: "review" }),
    ];
    const groups = groupFindings(findings, [row("a"), row("b")]);
    expect(groups.byRow.get("a")?.map((each) => each.id)).toEqual(["f1", "f2"]);
    expect(groups.byRow.get("b")?.map((each) => each.id)).toEqual(["f6"]);
    expect(groups.budget.map((each) => each.id)).toEqual(["f3"]);
    // A finding about a row that no longer exists is still shown.
    expect(groups.general.map((each) => each.id)).toEqual(["f4", "f5"]);
  });

  it("keeps a budget finding with the budget even when it names a row", () => {
    const groups = groupFindings(
      [finding("f1", { rowId: "a", check: "budget.over-max" })],
      [row("a")],
    );
    expect(groups.budget).toHaveLength(1);
    expect(groups.byRow.size).toBe(0);
  });
});

describe("blockers and openCount", () => {
  it("counts what blocks and what is still open", () => {
    const findings = [
      finding("f1", { blocks: true }),
      finding("f2", { state: "FIXED" }),
      finding("f3", { state: "DISMISSED", because: "Agreed with the funder." }),
      finding("f4"),
    ];
    expect(blockers(findings).map((each) => each.id)).toEqual(["f1"]);
    expect(openCount(findings)).toBe(2);
  });
});

describe("callSourceOf", () => {
  const rows = [
    row("a", { askedById: "req-3" }),
    row("b", { askedById: "extra-1" }),
    row("c", { askedById: "req-gone" }),
    row("d", { askedById: "req-sign" }),
  ];
  const call = aCall({
    requirements: [
      requirement("req-3"),
      requirement("req-gone", { gone: true }),
      requirement("req-sign", { number: "4", kind: "DECLARATION" }),
    ],
  });
  const blocker = (check: string, rowId: string | null = "a") =>
    finding("f", { check, blocks: true, rowId });

  it("leads a blocker about what a requirement says to that requirement", () => {
    for (const check of [
      "row.missing",
      "row.over-limit",
      "row.too-few-copies",
      "row.same-supplier",
      "evidence.too-old",
      "evidence.wrong-format",
    ]) {
      expect(callSourceOf(blocker(check), rows, call)).toEqual({
        kind: "REQUIREMENT",
        requirementId: "req-3",
        number: "3",
      });
    }
  });

  it("leads a missing signature to the requirement only when the call asks for a declaration", () => {
    expect(callSourceOf(blocker("evidence.unsigned", "d"), rows, call)).toEqual(
      { kind: "REQUIREMENT", requirementId: "req-sign", number: "4" },
    );
    expect(callSourceOf(blocker("evidence.unsigned", "a"), rows, call)).toBe(
      null,
    );
  });

  it("leads a ban on AI to the funder's rule, and the call's limits to its details", () => {
    expect(callSourceOf(blocker("ai.banned-text"), rows, call)).toEqual({
      kind: "AI_RULE",
    });
    expect(
      callSourceOf(blocker("ai.banned-judgement", null), rows, null),
    ).toEqual({ kind: "AI_RULE" });
    for (const check of [
      "budget.over-rate",
      "budget.over-max",
      "budget.below-min",
    ]) {
      expect(callSourceOf(blocker(check, null), rows, call)).toEqual({
        kind: "DETAILS",
      });
    }
  });

  it("finds nothing on the call for a fault that is ours alone", () => {
    for (const check of [
      "evidence.missing",
      "evidence.expired",
      "evidence.wrong-signer",
      "budget.no-request",
      "budget.over-eligible",
      "form.answer-differs",
      "form.total-differs",
    ]) {
      expect(callSourceOf(blocker(check), rows, call)).toBeNull();
    }
  });

  it("finds nothing for an extra item, a requirement that is gone, a row that is gone or a call not loaded", () => {
    expect(callSourceOf(blocker("row.missing", "b"), rows, call)).toBeNull();
    expect(callSourceOf(blocker("row.missing", "c"), rows, call)).toBeNull();
    expect(callSourceOf(blocker("row.missing", "x"), rows, call)).toBeNull();
    expect(callSourceOf(blocker("row.missing", null), rows, call)).toBeNull();
    expect(callSourceOf(blocker("row.missing"), rows, null)).toBeNull();
  });

  it("only leads an open blocker of the checks to the call", () => {
    const missing = blocker("row.missing");
    expect(callSourceOf({ ...missing, blocks: false }, rows, call)).toBeNull();
    expect(callSourceOf({ ...missing, from: "MODEL" }, rows, call)).toBeNull();
    expect(callSourceOf({ ...missing, state: "FIXED" }, rows, call)).toBeNull();
  });
});

describe("callFocusOf", () => {
  it("opens the Call screen on the part a finding rests on", () => {
    expect(
      callFocusOf({ kind: "REQUIREMENT", requirementId: "req-3", number: "3" }),
    ).toBe("requirement:req-3");
    expect(callFocusOf({ kind: "AI_RULE" })).toBe("ai-rule");
    expect(callFocusOf({ kind: "DETAILS" })).toBe("details");
  });
});

describe("standingsOf", () => {
  const judged = (criterionId: string | null, standing: "STRONG" | "WEAK") => ({
    criterionId,
    name: `Criterion ${criterionId}`,
    standing,
    because: "Because.",
    rowId: null,
    quote: null,
  });
  const criterion = (id: string, gone = false) =>
    ({ id, name: id, gone }) as NonNullable<
      ReturnType<typeof aCall>
    >["criteria"][number];

  it("lists the weakest first, and a criterion without a sound answer as not judged", () => {
    const call = {
      criteria: [
        criterion("k1"),
        criterion("k2"),
        criterion("k3"),
        criterion("k4", true),
      ],
    };
    expect(
      standingsOf([judged("k1", "STRONG"), judged("k2", "WEAK")], call).map(
        ({ key, standing }) => [key, standing],
      ),
    ).toEqual([
      ["k2", "WEAK"],
      ["k3", "NOT_JUDGED"],
      ["k1", "STRONG"],
    ]);
  });

  it("is empty before a review, and works without the call", () => {
    expect(standingsOf(null, null)).toEqual([]);
    expect(standingsOf([judged(null, "WEAK")], null)).toMatchObject([
      { key: "said-0", standing: "WEAK" },
    ]);
  });
});
