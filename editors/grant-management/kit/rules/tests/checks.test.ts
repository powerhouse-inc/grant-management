import { describe, expect, it } from "vitest";
import { checkApplication, rowText } from "../check-application.js";
import type {
  CheckInput,
  RuleEvidence,
  RuleRequirement,
  RuleRow,
} from "../check-application.js";
import { checkBudget } from "../check-budget.js";
import { checkForm } from "../check-form.js";

const checks = (findings: { check: string }[]) =>
  findings.map((finding) => finding.check);

describe("checkBudget", () => {
  const line = (id: string, amount: number, eligible = true) => ({
    id,
    category: "Staff",
    description: id,
    amount,
    eligible,
  });
  const call = { amountMin: null, amountMax: null, fundingRate: null };

  it("adds up in cents, so rounding never invents or loses a cent", () => {
    const result = checkBudget({
      lines: [line("a", 0.1), line("b", 0.2)],
      requested: 0.3,
      call,
    });
    expect(result).toMatchObject({
      total: 0.3,
      eligible: 0.3,
      ownShare: 0,
      findings: [],
    });
    const thirds = [line("a", 333.33), line("b", 333.33), line("c", 333.33)];
    const atRate = checkBudget({
      lines: thirds,
      requested: 699.99,
      call: { ...call, fundingRate: 70 },
    });
    expect(atRate).toMatchObject({
      total: 999.99,
      maxRequest: 699.99,
      ownShare: 300,
      findings: [],
    });
    const oneCentOver = checkBudget({
      lines: thirds,
      requested: 700,
      call: { ...call, fundingRate: 70 },
    });
    expect(checks(oneCentOver.findings)).toStrictEqual(["budget.over-rate"]);
    expect(oneCentOver.findings[0].blocks).toBe(true);
  });

  it("leaves an ineligible line out of what can be asked for", () => {
    const lines = [line("staff", 8000), line("hospitality", 2000, false)];
    const result = checkBudget({ lines, requested: 9000, call });
    expect(result).toMatchObject({
      total: 10000,
      eligible: 8000,
      ownShare: 1000,
    });
    expect(checks(result.findings)).toStrictEqual(["budget.over-eligible"]);
    expect(
      checkBudget({ lines, requested: 8000, call }).findings,
    ).toStrictEqual([]);
  });

  it("holds the request within the call's limits", () => {
    const lines = [line("staff", 60000)];
    const limits = { amountMin: 5000, amountMax: 50000, fundingRate: null };
    expect(
      checks(
        checkBudget({ lines, requested: 50000.01, call: limits }).findings,
      ),
    ).toStrictEqual(["budget.over-max"]);
    expect(
      checks(checkBudget({ lines, requested: 4999.99, call: limits }).findings),
    ).toStrictEqual(["budget.below-min"]);
    expect(
      checkBudget({ lines, requested: 5000, call: limits }).findings,
    ).toStrictEqual([]);
    expect(
      checkBudget({ lines, requested: 50000, call: limits }).findings,
    ).toStrictEqual([]);
  });

  it("asks for the amount when there are lines but no request", () => {
    const result = checkBudget({
      lines: [line("staff", 100)],
      requested: null,
      call,
    });
    expect(checks(result.findings)).toStrictEqual(["budget.no-request"]);
    expect(result.ownShare).toBeNull();
    expect(
      checkBudget({ lines: [], requested: null, call }).findings,
    ).toStrictEqual([]);
  });

  it("works without a project name, without awards and without a request", () => {
    const lines = [line("staff", 100)];
    expect(
      checkBudget({
        lines,
        requested: 100,
        call,
        projectName: "  ",
        awards: [{ id: "a", programme: "P", project: "" }],
      }).findings,
    ).toStrictEqual([]);
    expect(
      checkBudget({
        lines,
        requested: 100,
        call,
        projectName: "Harbour Sensors",
      }).findings,
    ).toStrictEqual([]);
    expect(
      checkBudget({ lines, requested: undefined, call: { fundingRate: 50 } }),
    ).toMatchObject({ maxRequest: 50, ownShare: null });
    expect(checkBudget({ lines, requested: 40, call: {} })).toMatchObject({
      maxRequest: null,
      ownShare: 60,
      findings: [],
    });
  });

  it("points out a past award for the same project, without blocking", () => {
    const result = checkBudget({
      lines: [line("staff", 100)],
      requested: 100,
      call,
      projectName: " Harbour Sensors ",
      awards: [
        {
          id: "a-1",
          programme: "Example Fund 2025",
          project: "harbour sensors",
        },
        {
          id: "a-2",
          programme: "Example Fund 2024",
          project: "Something else",
        },
      ],
    });
    expect(result.findings).toMatchObject([
      { check: "budget.similar-award", blocks: false },
    ]);
  });
});

describe("checkApplication", () => {
  const requirement = (
    over: Partial<RuleRequirement> = {},
  ): RuleRequirement => ({
    id: "req-1",
    number: "1",
    kind: "ANSWER",
    mandatory: true,
    limit: null,
    limitUnit: null,
    copies: null,
    maxAgeDays: null,
    formats: [],
    gone: false,
    ...over,
  });
  const row = (over: Partial<RuleRow> = {}): RuleRow => ({
    id: "row-1",
    askedById: "req-1",
    mandatory: true,
    state: "CONFIRMED",
    statements: [{ id: "s-1", text: "We build sensors.", madeBy: "PERSON" }],
    evidenceIds: [],
    ...over,
  });
  const evidence = (over: Partial<RuleEvidence> = {}): RuleEvidence => ({
    kind: "REGISTER_EXTRACT",
    fileName: "extract.pdf",
    issuer: "Example Register",
    issuedOn: "2026-11-01T00:00:00.000Z",
    validUntil: null,
    signedBy: null,
    pages: 2,
    ...over,
  });
  const input = (
    over: {
      rows?: RuleRow[];
      requirements?: RuleRequirement[];
      evidence?: Record<string, RuleEvidence>;
      application?: Partial<CheckInput["application"]>;
      call?: Partial<CheckInput["call"]>;
    } = {},
  ): CheckInput => ({
    application: {
      rows: over.rows ?? [row()],
      extraItems: [],
      budget: [],
      requested: null,
      judgements: [],
      cutOff: {
        at: "2027-01-03T11:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Amsterdam",
      },
      brief: null,
      ...over.application,
    },
    call: {
      aiRule: null,
      requirements: over.requirements ?? [requirement()],
      amountMin: null,
      amountMax: null,
      fundingRate: null,
      ...over.call,
    },
    evidence: over.evidence ?? {},
    company: { signers: [{ name: "Ana Example" }], awards: [] },
    now: "2026-12-17T09:00:00.000Z",
  });

  it("finds nothing wrong with a complete application", () => {
    expect(checkApplication(input())).toStrictEqual([]);
  });

  it("finds a mandatory row that isn't confirmed, and blocks", () => {
    const findings = checkApplication(
      input({ rows: [row({ state: "DRAFTED" })] }),
    );
    expect(findings).toMatchObject([
      { check: "row.missing", blocks: true, rowId: "row-1" },
    ]);
    const optional = input({
      rows: [row({ state: "OPEN", mandatory: false })],
    });
    expect(checkApplication(optional)).toStrictEqual([]);
    const notNeeded = input({ rows: [row({ state: "NOT_NEEDED" })] });
    expect(checkApplication(notNeeded)).toStrictEqual([]);
  });

  it("finds an answer over its limit in characters or in words", () => {
    const long = row({
      statements: [
        { id: "s-1", text: "One two three.", madeBy: "PERSON" },
        { id: "s-2", text: "Four five.", madeBy: "PERSON" },
      ],
    });
    expect(rowText(long)).toBe("One two three. Four five.");
    const characters = input({
      rows: [long],
      requirements: [requirement({ limit: 24, limitUnit: "CHARACTERS" })],
    });
    expect(checkApplication(characters)).toMatchObject([
      { check: "row.over-limit", blocks: true },
    ]);
    const exactly = input({
      rows: [long],
      requirements: [requirement({ limit: 25, limitUnit: "CHARACTERS" })],
    });
    expect(checkApplication(exactly)).toStrictEqual([]);
    const words = input({
      rows: [long],
      requirements: [requirement({ limit: 4, limitUnit: "WORDS" })],
    });
    expect(checks(checkApplication(words))).toStrictEqual(["row.over-limit"]);
  });

  it("finds a document over its page limit", () => {
    const document = requirement({
      kind: "DOCUMENT",
      limit: 3,
      limitUnit: "PAGES",
    });
    const findings = checkApplication(
      input({
        rows: [row({ evidenceIds: ["e-1"] })],
        requirements: [document],
        evidence: { "e-1": evidence({ pages: 4 }) },
      }),
    );
    expect(checks(findings)).toStrictEqual(["row.over-limit"]);
  });

  it("finds evidence that will have expired by the deadline", () => {
    const expiring = evidence({ validUntil: "2027-01-02T00:00:00.000Z" });
    const findings = checkApplication(
      input({
        rows: [row({ evidenceIds: ["e-1"] })],
        evidence: { "e-1": expiring },
      }),
    );
    expect(findings).toMatchObject([
      { check: "evidence.expired", blocks: true, rowId: "row-1" },
    ]);
    const onTheDay = evidence({ validUntil: "2027-01-03T00:00:00.000Z" });
    expect(
      checkApplication(
        input({
          rows: [row({ evidenceIds: ["e-1"] })],
          evidence: { "e-1": onTheDay },
        }),
      ),
    ).toStrictEqual([]);
  });

  it("finds evidence older than the funder allows, and says when it can't tell", () => {
    const fresh = requirement({ kind: "DOCUMENT", maxAgeDays: 30 });
    const rows = [row({ evidenceIds: ["e-1"] })];
    const old = checkApplication(
      input({ rows, requirements: [fresh], evidence: { "e-1": evidence() } }),
    );
    expect(old).toMatchObject([{ check: "evidence.too-old", blocks: true }]);
    const recent = evidence({ issuedOn: "2026-12-10T00:00:00.000Z" });
    expect(
      checkApplication(
        input({ rows, requirements: [fresh], evidence: { "e-1": recent } }),
      ),
    ).toStrictEqual([]);
    const undated = checkApplication(
      input({
        rows,
        requirements: [fresh],
        evidence: { "e-1": evidence({ issuedOn: null }) },
      }),
    );
    expect(undated).toMatchObject([
      { check: "evidence.no-issue-date", blocks: false },
    ]);
  });

  it("finds an unsigned declaration, and one signed by someone who may not sign", () => {
    const declaration = requirement({ kind: "DECLARATION" });
    const rows = [row({ evidenceIds: ["e-1"] })];
    const unsigned = checkApplication(
      input({
        rows,
        requirements: [declaration],
        evidence: { "e-1": evidence({ kind: "SIGNED_FORM" }) },
      }),
    );
    expect(unsigned).toMatchObject([
      { check: "evidence.unsigned", blocks: true },
    ]);
    const stranger = evidence({
      kind: "SIGNED_FORM",
      signedBy: "Someone Else",
    });
    expect(
      checks(
        checkApplication(
          input({
            rows,
            requirements: [declaration],
            evidence: { "e-1": stranger },
          }),
        ),
      ),
    ).toStrictEqual(["evidence.wrong-signer"]);
    const signed = evidence({ kind: "SIGNED_FORM", signedBy: "ana example" });
    expect(
      checkApplication(
        input({
          rows,
          requirements: [declaration],
          evidence: { "e-1": signed },
        }),
      ),
    ).toStrictEqual([]);
  });

  it("finds too few copies, and offers from the same supplier", () => {
    const offers = requirement({ kind: "DOCUMENT", copies: 3 });
    const offer = (issuer: string) => evidence({ kind: "OFFER", issuer });
    const two = checkApplication(
      input({
        rows: [row({ evidenceIds: ["e-1", "e-2"] })],
        requirements: [offers],
        evidence: { "e-1": offer("A"), "e-2": offer("B") },
      }),
    );
    expect(checks(two)).toStrictEqual(["row.too-few-copies"]);
    const sameSupplier = checkApplication(
      input({
        rows: [row({ evidenceIds: ["e-1", "e-2", "e-3"] })],
        requirements: [offers],
        evidence: { "e-1": offer("A"), "e-2": offer("B"), "e-3": offer(" a ") },
      }),
    );
    expect(sameSupplier).toMatchObject([
      { check: "row.same-supplier", blocks: true },
    ]);
  });

  it("finds a file in a format the funder didn't ask for, and a file that is gone", () => {
    const pdfOnly = requirement({ kind: "DOCUMENT", formats: [".PDF"] });
    const rows = [row({ evidenceIds: ["e-1"] })];
    const docx = checkApplication(
      input({
        rows,
        requirements: [pdfOnly],
        evidence: { "e-1": evidence({ fileName: "plan.docx" }) },
      }),
    );
    expect(checks(docx)).toStrictEqual(["evidence.wrong-format"]);
    expect(
      checkApplication(
        input({
          rows,
          requirements: [pdfOnly],
          evidence: { "e-1": evidence() },
        }),
      ),
    ).toStrictEqual([]);
    expect(
      checkApplication(input({ rows, requirements: [pdfOnly], evidence: {} })),
    ).toMatchObject([{ check: "evidence.missing", blocks: true }]);
  });

  it("finds a budget that is wrongly added up", () => {
    const findings = checkApplication(
      input({
        application: {
          budget: [
            {
              id: "b-1",
              category: "Staff",
              description: "Engineer",
              amount: 1000,
              eligible: true,
            },
          ],
          requested: 800,
        },
        call: { fundingRate: 70 },
      }),
    );
    expect(findings).toMatchObject([
      { check: "budget.over-rate", blocks: true, rowId: null },
    ]);
  });

  it("finds AI text and AI judgements where the call bans AI, even after a person edited them", () => {
    const aiRow = row({
      statements: [{ id: "s-1", text: "Edited by a person.", madeBy: "MODEL" }],
    });
    const banned = input({
      rows: [aiRow],
      call: { aiRule: { rule: "BANNED" } },
      application: {
        judgements: [
          { conditionId: "c-1", madeBy: "MODEL" },
          { conditionId: "c-2", madeBy: "PERSON" },
        ],
      },
    });
    expect(checkApplication(banned)).toMatchObject([
      { check: "ai.banned-text", blocks: true, rowId: "row-1" },
      { check: "ai.banned-judgement", blocks: true, rowId: null },
    ]);
    const allowed = input({
      rows: [aiRow],
      call: { aiRule: { rule: "DISCLOSE" } },
    });
    expect(checkApplication(allowed)).toStrictEqual([]);
  });

  it("uses the day the call names when the deadline has no time, and today when there is no deadline", () => {
    const rows = [row({ evidenceIds: ["e-1"] })];
    const files = {
      "e-1": evidence({
        validUntil: "2026-12-20T00:00:00.000Z",
        fileName: null,
        issuer: null,
      }),
    };
    const timeless = {
      at: "2026-12-21T00:00:00.000Z",
      timeKnown: false,
      timeZone: "America/Los_Angeles",
    };
    expect(
      checkApplication(
        input({ rows, evidence: files, application: { cutOff: timeless } }),
      ),
    ).toMatchObject([
      {
        check: "evidence.expired",
        text: "A file expires on 2026-12-20, before the deadline on 2026-12-21.",
      },
    ]);
    const noZone = { at: "2026-12-20T23:30:00.000Z" };
    expect(
      checkApplication(
        input({ rows, evidence: files, application: { cutOff: noZone } }),
      ),
    ).toStrictEqual([]);
    expect(
      checkApplication(
        input({ rows, evidence: files, application: { cutOff: null } }),
      ),
    ).toStrictEqual([]);
    const rolling = {
      "e-1": evidence({ validUntil: "2026-12-16T00:00:00.000Z" }),
    };
    expect(
      checks(
        checkApplication(
          input({ rows, evidence: rolling, application: { cutOff: null } }),
        ),
      ),
    ).toStrictEqual(["evidence.expired"]);
  });

  it("counts files without a name or an issuer as they are", () => {
    const pdfOnly = requirement({
      kind: "DOCUMENT",
      formats: ["pdf"],
      copies: 2,
    });
    const nameless = evidence({ fileName: null, issuer: null });
    const findings = checkApplication(
      input({
        rows: [row({ evidenceIds: ["e-1", "e-2"] })],
        requirements: [pdfOnly],
        evidence: { "e-1": nameless, "e-2": nameless },
      }),
    );
    expect(checks(findings)).toStrictEqual([
      "evidence.wrong-format",
      "evidence.wrong-format",
      "row.same-supplier",
    ]);
    const unnumbered = checkApplication(
      input({
        rows: [row({ askedById: "x-1", state: "OPEN" })],
        requirements: [],
        application: {
          extraItems: [{ id: "x-1", kind: "DOCUMENT", mandatory: true }],
        },
      }),
    );
    expect(unnumbered).toMatchObject([
      {
        check: "row.missing",
        text: "This item is required and isn't confirmed.",
      },
    ]);
  });

  it("checks a row asked for by the lead or the funder like any other", () => {
    const extra = {
      id: "x-1",
      kind: "ANSWER" as const,
      mandatory: true,
      limit: 5,
      limitUnit: "CHARACTERS" as const,
    };
    const findings = checkApplication(
      input({
        rows: [row({ askedById: "x-1" })],
        requirements: [],
        application: { extraItems: [extra] },
      }),
    );
    expect(checks(findings)).toStrictEqual(["row.over-limit"]);
  });

  it("skips a row whose requirement is gone from the call", () => {
    const gone = input({
      rows: [row({ state: "OPEN" })],
      requirements: [requirement({ gone: true })],
    });
    expect(checkApplication(gone)).toStrictEqual([]);
  });
});

describe("checkForm", () => {
  const confirmed = {
    answers: [
      {
        rowId: "row-1",
        text: "We build harbour sensors that report water quality every hour.",
      },
    ],
    totals: [{ label: "Total project cost", amount: 12500 }],
  };
  const form = (text: string) => ({ readable: true as const, text });

  it("accepts a form that holds what was confirmed", () => {
    const text =
      "1. Project summary\nWe build harbour sensors that report\nwater quality every hour.\n\nTotal project cost: 12.500,00 EUR";
    expect(checkForm(confirmed, form(text))).toStrictEqual([]);
    expect(
      checkForm(confirmed, form(text.replace("12.500,00", "12,500.00"))),
    ).toStrictEqual([]);
    expect(
      checkForm(confirmed, form(text.replace("12.500,00", "12 500"))),
    ).toStrictEqual([]);
  });

  it("finds a changed answer", () => {
    const text =
      "We build harbour sensors that report water quality every day.\nTotal project cost: 12500";
    expect(checkForm(confirmed, form(text))).toMatchObject([
      { check: "form.answer-differs", blocks: true, rowId: "row-1" },
    ]);
  });

  it("finds a wrong total", () => {
    const text =
      "We build harbour sensors that report water quality every hour.\nTotal project cost: 12.050,00";
    expect(checkForm(confirmed, form(text))).toMatchObject([
      { check: "form.total-differs", blocks: true, rowId: null },
    ]);
    const cents = {
      answers: [],
      totals: [{ label: "Requested", amount: 699.99 }],
    };
    expect(checkForm(cents, form("Requested 699,99"))).toStrictEqual([]);
    expect(checkForm(cents, form("Requested 699.9"))).toHaveLength(1);
  });

  it("says so when it can't read the file, instead of passing it", () => {
    const findings = checkForm(confirmed, {
      readable: false,
      problem: "An old .doc file. Upload a DOCX or PDF copy as well.",
    });
    expect(findings).toStrictEqual([
      {
        check: "form.unreadable",
        blocks: false,
        rowId: null,
        text: "This form couldn't be read, so it wasn't checked. An old .doc file. Upload a DOCX or PDF copy as well.",
      },
    ]);
  });
});
