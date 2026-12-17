import { describe, expect, it } from "vitest";
import {
  judgedConditions,
  judgementInput,
  needsSource,
  nextToJudge,
  pageOfSource,
  tally,
} from "../judgements.js";
import type { JudgeForm } from "../judgements.js";
import type { Judgement, SourceRef } from "../types.js";
import { condition, NOW } from "./fixtures.js";

const source = (changes: Partial<SourceRef> = {}): SourceRef => ({
  kind: "EVIDENCE",
  documentId: "evidence-1",
  fileId: null,
  url: null,
  page: 2,
  quote: "Registered on 4 March 2019.",
  seenAt: NOW,
  ...changes,
});

const judgement = (
  conditionId: string,
  outcome: Judgement["outcome"],
  changes: Partial<Judgement> = {},
): Judgement => ({
  id: `judgement-${conditionId}-${outcome}`,
  conditionId,
  outcome,
  madeBy: "CODE",
  why: "From the register extract.",
  sources: [source()],
  ...changes,
});

const conditions = [
  condition("1"),
  condition("2", { appliesTo: "PARTNER" }),
  condition("3"),
  condition("4", { gone: true }),
  condition("5"),
];

describe("judgedConditions", () => {
  const items = judgedConditions({
    callId: "call-1",
    conditions,
    role: "ALONE",
    judgements: [
      judgement("condition-1", "NOT_KNOWN"),
      judgement("condition-1", "MET", { madeBy: "PERSON" }),
      judgement("condition-4", "MET"),
      judgement("condition-5", "TO_DECLARE", { sources: [] }),
    ],
  });

  it("keeps the call's order and leaves out dropped conditions", () => {
    expect(items.map((each) => each.condition.number)).toEqual([
      "1",
      "2",
      "3",
      "5",
    ]);
  });

  it("takes the newest judgement of a condition, with who made it", () => {
    expect(items[0]?.judgement).toMatchObject({
      outcome: "MET",
      madeBy: "PERSON",
    });
  });

  it("gives each judgement its sources and the page to open", () => {
    expect(items[0]?.sources).toEqual([
      {
        key: "judgement-condition-1-MET:0",
        source: source(),
        page: { documentId: "evidence-1", fileId: null, page: 2 },
      },
    ]);
    expect(items[3]?.sources).toEqual([]);
  });

  it("marks a condition that isn't for our role", () => {
    expect(items.map((each) => each.applies)).toEqual([
      true,
      false,
      true,
      true,
    ]);
    const asPartner = judgedConditions({
      callId: "call-1",
      conditions,
      role: "PARTNER",
      judgements: [],
    });
    expect(asPartner[1]?.applies).toBe(true);
  });

  it("counts how the conditions that apply to us stand", () => {
    expect(tally(items)).toEqual({
      applies: 3,
      met: 1,
      notMet: 0,
      notKnown: 0,
      toDeclare: 1,
      notJudged: 1,
    });
  });
});

describe("nextToJudge", () => {
  const judged = (list: Judgement[]) =>
    judgedConditions({
      callId: "call-1",
      conditions,
      role: "ALONE",
      judgements: list,
    });

  it("asks first about a condition nobody judged", () => {
    expect(
      nextToJudge(judged([judgement("condition-1", "NOT_KNOWN")]))?.condition
        .number,
    ).toBe("3");
  });

  it("then asks about one that is not known", () => {
    expect(
      nextToJudge(
        judged([
          judgement("condition-1", "NOT_KNOWN"),
          judgement("condition-3", "MET"),
          judgement("condition-5", "NOT_MET"),
        ]),
      )?.condition.number,
    ).toBe("1");
  });

  it("asks nothing once every condition for our role is settled", () => {
    expect(
      nextToJudge(
        judged([
          judgement("condition-1", "MET"),
          judgement("condition-3", "MET"),
          judgement("condition-5", "TO_DECLARE"),
        ]),
      ),
    ).toBeNull();
  });
});

describe("pageOfSource", () => {
  it("opens a page of the call's own file", () => {
    expect(
      pageOfSource(
        source({ kind: "CALL", documentId: null, fileId: "file-guide" }),
        "call-1",
      ),
    ).toEqual({ documentId: "call-1", fileId: "file-guide", page: 2 });
  });

  it("has no page for a web page, a person or a source without a page", () => {
    expect(pageOfSource(source({ kind: "WEB" }), "call-1")).toBeNull();
    expect(pageOfSource(source({ kind: "PERSON" }), "call-1")).toBeNull();
    expect(pageOfSource(source({ page: null }), "call-1")).toBeNull();
    expect(
      pageOfSource(source({ kind: "CALL", fileId: null }), "call-1"),
    ).toBeNull();
  });
});

describe("judgementInput", () => {
  const form: JudgeForm = {
    outcome: "MET",
    why: " The extract shows it. ",
    sourceKind: "EVIDENCE",
    evidenceId: "evidence-1",
    url: "",
    page: "2",
    quote: " Registered on 4 March 2019. ",
  };
  const context = { id: "j1", now: NOW };

  it("builds the input with an evidence file as the source", () => {
    expect(judgementInput("condition-1", form, context)).toEqual({
      ok: true,
      value: {
        id: "j1",
        conditionId: "condition-1",
        outcome: "MET",
        why: "The extract shows it.",
        sources: [
          {
            kind: "EVIDENCE",
            documentId: "evidence-1",
            page: 2,
            quote: "Registered on 4 March 2019.",
            seenAt: NOW,
          },
        ],
      },
    });
  });

  it("never carries who judged: the signature says that", () => {
    const built = judgementInput("condition-1", form, context);
    expect(built.ok && Object.keys(built.value)).not.toContain("madeBy");
  });

  it("builds a web page or a person as the source", () => {
    const web = judgementInput(
      "c",
      {
        ...form,
        sourceKind: "WEB",
        url: "https://register.example/x",
        quote: "",
      },
      context,
    );
    expect(web.ok && web.value.sources).toEqual([
      { kind: "WEB", url: "https://register.example/x", seenAt: NOW },
    ]);
    const person = judgementInput(
      "c",
      { ...form, sourceKind: "PERSON", quote: "The director said so." },
      context,
    );
    expect(person.ok && person.value.sources[0]).toMatchObject({
      kind: "PERSON",
      quote: "The director said so.",
    });
  });

  it("lets 'not known' go without a source", () => {
    const built = judgementInput(
      "c",
      { ...form, outcome: "NOT_KNOWN", sourceKind: "NONE" },
      context,
    );
    expect(built.ok && built.value.sources).toEqual([]);
    expect(needsSource("NOT_KNOWN")).toBe(false);
    expect(needsSource("TO_DECLARE")).toBe(false);
  });

  it.each([
    [{ outcome: "" as const }, "NO_OUTCOME"],
    [{ why: "  " }, "NO_REASON"],
    [{ sourceKind: "NONE" as const }, "NO_SOURCE"],
    [{ outcome: "NOT_MET" as const, sourceKind: "NONE" as const }, "NO_SOURCE"],
    [{ evidenceId: "" }, "NO_EVIDENCE"],
    [{ page: "0" }, "BAD_PAGE"],
    [{ page: "two" }, "BAD_PAGE"],
    [{ sourceKind: "WEB" as const, url: "register.example" }, "BAD_LINK"],
    [{ sourceKind: "WEB" as const, url: "ftp://register.example" }, "BAD_LINK"],
  ])("refuses %o with %s", (changes, problem) => {
    expect(judgementInput("c", { ...form, ...changes }, context)).toEqual({
      ok: false,
      problem,
    });
  });
});
