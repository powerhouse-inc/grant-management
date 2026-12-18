import { describe, expect, it } from "vitest";
import { checkApplication, checkBudget } from "../../../kit/rules/index.js";
import {
  budgetInput,
  checkInput,
  placeFormFindings,
  ruleEvidence,
  uploadedForms,
} from "../checks.js";
import {
  NOW,
  aCall,
  anApplication,
  evidence,
  requirement,
  row,
  statement,
} from "./fixtures.js";

const company = {
  signers: [{ name: "Mira Example" }],
  awards: [
    { id: "aw1", programme: "Maker pilots", project: "Pilot line 2024" },
  ],
};
const totals = { total: "the total cost", requested: "the amount requested" };

describe("ruleEvidence", () => {
  it("gives the checks what they read of each file, by document id", () => {
    const byId = ruleEvidence([
      evidence("tax", {
        issuer: "Tax office",
        issuedOn: "2026-09-01T00:00:00.000Z",
        validUntil: "2026-12-01T00:00:00.000Z",
        signedBy: "Mira Example",
        pages: 2,
      }),
      evidence("bare", { file: null, kind: null }),
    ]);
    expect(byId.tax).toEqual({
      kind: "TAX_CERTIFICATE",
      fileName: "tax.pdf",
      issuer: "Tax office",
      issuedOn: "2026-09-01T00:00:00.000Z",
      validUntil: "2026-12-01T00:00:00.000Z",
      signedBy: "Mira Example",
      pages: 2,
      personal: false,
    });
    // A document without a file still counts as there.
    expect(byId.bare).toMatchObject({ kind: null, fileName: null });
  });

  it("marks a personal file, so a finding never names it", () => {
    const byId = ruleEvidence([evidence("cv", { personal: true })]);
    expect(byId.cv.personal).toBe(true);
  });
});

describe("checkInput", () => {
  const call = aCall({
    aiRule: { rule: "BANNED", source: null },
    amountMin: 10000,
    amountMax: 60000,
    fundingRate: 70,
    requirements: [
      requirement("req-a", { number: "2.1", limit: 3, limitUnit: "WORDS" }),
      requirement("req-b", { number: "3", kind: "DOCUMENT", maxAgeDays: 90 }),
      requirement("req-c", { number: "4", gone: true }),
    ],
  });
  const state = anApplication({
    cutOff: {
      dateId: "d1",
      at: "2026-11-01T16:00:00.000Z",
      timeKnown: true,
      timeZone: "Europe/Brussels",
    },
    brief: {
      name: "Pilot line",
      problem: "p",
      work: "w",
      result: "r",
      months: null,
      cost: null,
      copiedFrom: null,
      confirmedBy: null,
    },
    extraItems: [
      {
        id: "extra-1",
        from: "LEAD",
        text: "A partner letter",
        kind: "DOCUMENT",
        mandatory: true,
        limit: null,
        limitUnit: null,
        dueAt: null,
      },
    ],
    rows: [
      row("a", {
        state: "CONFIRMED",
        statements: [
          statement("s1", "One two three four five.", { madeBy: "MODEL" }),
        ],
      }),
      row("b", { evidenceIds: ["tax", "lost"] }),
      row("c", { state: "NOT_NEEDED" }),
      row("x", { askedById: "extra-1" }),
    ],
    budget: [
      {
        id: "l1",
        category: "Staff",
        description: "Engineers",
        amount: 30000,
        eligible: true,
      },
    ],
    requested: 21000,
    judgements: [
      {
        id: "j1",
        conditionId: "cond-1",
        outcome: "MET",
        madeBy: "MODEL",
        why: "The register says so.",
        sources: [],
      },
    ],
  });
  const files = [evidence("tax", { validUntil: "2026-10-15T00:00:00.000Z" })];
  const input = checkInput(state, call, files, company, NOW);

  it("hands over the rows, the extra items, the budget and the deadline", () => {
    expect(input.now).toBe(NOW);
    expect(input.application.rows).toHaveLength(4);
    expect(input.application.rows[0]).toEqual({
      id: "a",
      askedById: "req-a",
      mandatory: true,
      state: "CONFIRMED",
      statements: [
        { id: "s1", text: "One two three four five.", madeBy: "MODEL" },
      ],
      evidenceIds: [],
    });
    expect(input.application.extraItems).toEqual([
      {
        id: "extra-1",
        kind: "DOCUMENT",
        mandatory: true,
        limit: null,
        limitUnit: null,
      },
    ]);
    expect(input.application.budget).toEqual([
      {
        id: "l1",
        amount: 30000,
        eligible: true,
        category: "Staff",
        description: "Engineers",
      },
    ]);
    expect(input.application.requested).toBe(21000);
    expect(input.application.cutOff).toEqual({
      at: "2026-11-01T16:00:00.000Z",
      timeKnown: true,
      timeZone: "Europe/Brussels",
    });
    expect(input.application.brief).toEqual({ name: "Pilot line" });
    expect(input.application.judgements).toEqual([
      { conditionId: "cond-1", madeBy: "MODEL" },
    ]);
  });

  it("hands over the call's rule, limits and requirements, and the company", () => {
    expect(input.call.aiRule).toEqual({ rule: "BANNED" });
    expect(input.call).toMatchObject({
      amountMin: 10000,
      amountMax: 60000,
      fundingRate: 70,
    });
    expect(input.call.requirements.map((each) => each.id)).toEqual([
      "req-a",
      "req-b",
      "req-c",
    ]);
    expect(input.call.requirements[0]).toMatchObject({
      number: "2.1",
      limit: 3,
      limitUnit: "WORDS",
      gone: false,
    });
    expect(input.company).toEqual({
      signers: [{ name: "Mira Example" }],
      awards: [
        { id: "aw1", programme: "Maker pilots", project: "Pilot line 2024" },
      ],
    });
    expect(Object.keys(input.evidence)).toEqual(["tax"]);
  });

  it("is what checkApplication takes: the rules find the faults in it", () => {
    const found = checkApplication(input);
    const of = (rowId: string) =>
      found.filter((each) => each.rowId === rowId).map((each) => each.check);
    expect(of("a")).toEqual(
      expect.arrayContaining(["ai.banned-text", "row.over-limit"]),
    );
    expect(of("b")).toEqual(
      expect.arrayContaining([
        "row.missing",
        "evidence.missing",
        "evidence.expired",
      ]),
    );
    expect(of("x")).toContain("row.missing");
    // A row that is not needed, or whose item the call dropped, is left alone.
    expect(of("c")).toEqual([]);
  });

  it("works without a company and without a deadline", () => {
    const bare = checkInput(
      anApplication({ rows: [row("a")] }),
      aCall({ aiRule: null, requirements: [requirement("req-a")] }),
      [],
      null,
      NOW,
    );
    expect(bare.company).toEqual({ signers: [], awards: [] });
    expect(bare.application.cutOff).toBeNull();
    expect(bare.application.brief).toBeNull();
    expect(bare.call.aiRule).toBeNull();
    expect(checkApplication(bare).map((each) => each.check)).toEqual([
      "row.missing",
    ]);
  });
});

describe("budgetInput", () => {
  const state = anApplication({
    budget: [
      {
        id: "l1",
        category: "Staff",
        description: "",
        amount: 30000,
        eligible: true,
      },
      {
        id: "l2",
        category: "Travel",
        description: "",
        amount: 2000,
        eligible: false,
      },
    ],
    requested: 25000,
  });

  it("is what checkBudget takes, with the call's limits and rate", () => {
    const sums = checkBudget(
      budgetInput(state, aCall({ fundingRate: 70, amountMax: 60000 }), company),
    );
    expect(sums).toMatchObject({
      total: 32000,
      eligible: 30000,
      maxRequest: 21000,
      ownShare: 7000,
    });
    expect(sums.findings.map((each) => each.check)).toContain(
      "budget.over-rate",
    );
  });

  it("takes the rate for the company's size when the call sets rates by size", () => {
    const call = aCall({
      amountMax: 60000,
      fundingRatesBySize: [
        { size: "SMALL", rate: 45 },
        { size: "LARGE", rate: 25 },
      ],
    });
    const small = budgetInput(state, call, { ...company, size: "SMALL" });
    expect(small.call.fundingRate).toBe(45);
    expect(checkBudget(small)).toMatchObject({
      maxRequest: 13500,
      ownShare: 7000,
    });
    expect(
      budgetInput(state, call, { ...company, size: "MEDIUM" }).call.fundingRate,
    ).toBeNull();
    expect(budgetInput(state, call, company).call.fundingRate).toBeNull();
    // The call's one rate wins over its rates by size.
    expect(
      budgetInput(
        state,
        { ...call, fundingRate: 70 },
        { ...company, size: "LARGE" },
      ).call.fundingRate,
    ).toBe(70);
    const now = "2026-10-01T09:00:00.000Z";
    expect(
      checkInput(state, call, [], { ...company, size: "large" }, now).call
        .fundingRate,
    ).toBe(25);
  });

  it("still adds up while the call isn't loaded, and leaves its limits out", () => {
    const input = budgetInput(state, null, null);
    expect(input.call).toEqual({
      amountMin: null,
      amountMax: null,
      fundingRate: null,
    });
    expect(input.awards).toEqual([]);
    expect(input.projectName).toBeNull();
    const sums = checkBudget(input);
    expect(sums.total).toBe(32000);
    expect(sums.maxRequest).toBeNull();
    expect(sums.findings).toEqual([]);
  });
});

describe("uploadedForms", () => {
  const call = aCall({
    requirements: [
      requirement("req-a", { number: "1", formFileId: "form-A" }),
      requirement("req-b", { number: "2", formFileId: "form-A" }),
      requirement("req-c", {
        number: "3",
        kind: "BUDGET",
        formFileId: "form-A",
      }),
      requirement("req-d", { number: "4", kind: "DOCUMENT" }),
    ],
  });
  const files = [
    evidence("filled", { kind: "FILLED_FORM" }),
    evidence("signed", { kind: "SIGNED_FORM" }),
    evidence("tax"),
    evidence("nofile", { kind: "FILLED_FORM", file: null }),
  ];
  const state = anApplication({
    rows: [
      row("a", {
        state: "CONFIRMED",
        statements: [statement("s1", "We build a pilot line.")],
        evidenceIds: ["filled", "tax", "nofile", "lost"],
      }),
      row("b", {
        state: "DRAFTED",
        statements: [statement("s2", "Not confirmed yet.")],
      }),
      row("c", { state: "CONFIRMED", evidenceIds: ["filled", "signed"] }),
      row("d", { state: "CONFIRMED", evidenceIds: ["filled"] }),
    ],
    budget: [
      {
        id: "l1",
        category: "Staff",
        description: "",
        amount: 30000,
        eligible: true,
      },
    ],
    requested: 21000,
  });

  it("finds each filled-in form once, on the first row that holds it", () => {
    const forms = uploadedForms(state, call, files, totals);
    expect(
      forms.map((each) => [each.evidenceId, each.rowId, each.formFileId]),
    ).toEqual([
      ["filled", "a", "form-A"],
      ["signed", "c", "form-A"],
    ]);
    expect(forms[0].file.name).toBe("filled.pdf");
  });

  it("expects the form to hold the confirmed answers and the budget's totals", () => {
    const [form] = uploadedForms(state, call, files, totals);
    expect(form.confirmed).toEqual({
      answers: [{ rowId: "a", text: "We build a pilot line." }],
      totals: [
        { label: "the total cost", amount: 30000 },
        { label: "the amount requested", amount: 21000 },
      ],
    });
  });

  it("expects no totals from a form without a budget part, or before an amount is requested", () => {
    const noBudgetPart = aCall({
      requirements: call.requirements.filter((each) => each.kind !== "BUDGET"),
    });
    expect(
      uploadedForms(state, noBudgetPart, files, totals)[0].confirmed.totals,
    ).toEqual([]);
    expect(
      uploadedForms({ ...state, requested: null }, call, files, totals)[0]
        .confirmed.totals,
    ).toEqual([{ label: "the total cost", amount: 30000 }]);
  });

  it("checks no form on a row that is not needed or whose item names no form", () => {
    const skipped = {
      ...state,
      rows: [
        row("a", { state: "NOT_NEEDED" as const, evidenceIds: ["filled"] }),
        row("d", { state: "CONFIRMED" as const, evidenceIds: ["filled"] }),
      ],
    };
    expect(uploadedForms(skipped, call, files, totals)).toEqual([]);
  });
});

describe("placeFormFindings", () => {
  it("shows a finding about the whole form on the row the form is attached to", () => {
    expect(
      placeFormFindings(
        [
          {
            check: "form.unreadable",
            blocks: false,
            rowId: null,
            text: "The form can't be read.",
          },
          {
            check: "form.answer-differs",
            blocks: true,
            rowId: "b",
            text: "The form's answer differs.",
          },
        ],
        { rowId: "a" },
      ).map((each) => each.rowId),
    ).toEqual(["a", "b"]);
  });
});
