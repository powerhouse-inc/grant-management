import { describe, expect, it } from "vitest";
import {
  COPY_A,
  MONDAY,
  actions,
  condition,
  criterion,
  guide,
  quote,
  requirement,
  run,
  utils,
} from "./fixtures.js";

describe("Grant Call v1", () => {
  it("creates a document with the declared initial state", () => {
    const document = utils.createDocument();
    expect(document.header.documentType).toBe("grant-management/call");
    expect(document.state.global).toStrictEqual({
      externalId: null,
      sourceId: null,
      title: null,
      funder: null,
      programme: null,
      url: null,
      summary: null,
      languages: [],
      status: "UPCOMING",
      rolling: false,
      amountMin: null,
      amountMax: null,
      currency: null,
      fundingRate: null,
      fundingRatesBySize: null,
      aiRule: null,
      dates: [],
      files: [],
      fetchAskedAt: null,
      fetchWaitsFor: [],
      conditions: [],
      requirements: [],
      criteria: [],
      threshold: null,
      points: null,
      reading: "NOT_READ",
      readAskedAt: null,
      readWith: null,
      readingProblem: null,
      leftOut: null,
      filesReadByHand: null,
      conflicts: null,
      readingBy: null,
      version: 0,
      fits: [],
      english: null,
      pastAwards: [],
      changes: [],
      setByPerson: [],
    });
  });

  it("holds a whole call the way the jobs fill it in", () => {
    const form = {
      id: "file-form",
      name: "Project presentation form",
      url: "https://northwind.example/calls/open-tools-3/form.docx",
    };
    const document = run(
      actions.setCallDetails({
        externalId: "northwind-open-tools-3",
        sourceId: "source-northwind",
        title: "Open Tools Round 3",
        url: "https://northwind.example/calls/open-tools-3",
        status: "OPEN",
      }),
      actions.addCallFile(guide),
      actions.addCallFile(form),
      actions.requestReading({ at: MONDAY }),
      actions.setFileCopy({
        id: guide.id,
        copy: COPY_A,
        pages: 31,
        copiedAt: MONDAY,
      }),
      actions.setFileCopy({
        id: form.id,
        problem: "The file is in a format that can't be read.",
        copiedAt: MONDAY,
      }),
      actions.setCallAiRule({ rule: "NOT_STATED" }),
      actions.setCallDetails({
        funder: "Northwind Science Fund",
        programme: "Open Tools",
        summary: "Grants for young companies that build research tools.",
        languages: ["en"],
        amountMin: 5000,
        amountMax: 50000,
        currency: "EUR",
        fundingRate: 80,
        threshold: 60,
      }),
      actions.setCallDate({
        id: "date-cut-off",
        kind: "CUT_OFF",
        at: "2027-06-15T12:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Vienna",
        source: quote("Applications close on 15 June 2027 at 14:00."),
        gone: false,
      }),
      actions.recordReading({
        conditions: [
          {
            ...condition(
              "4.1",
              "Founded at most three years before the cut-off.",
            ),
            test: {
              fact: "REGISTERED_ON",
              op: "BETWEEN",
              values: ["2024-06-15", "2027-06-15"],
            },
          },
          {
            ...condition("4.2", "No unpaid taxes."),
            checkedBy: "DECLARATION",
          },
          {
            ...condition("4.3", "Not a winner of Open Tools Round 2."),
            checkedBy: "FUNDER_RECORDS",
            group: "open-tools-2027",
            test: { fact: "EARLIER_AWARD", op: "NONE_OF", values: ["Round 2"] },
          },
        ],
        requirements: [
          {
            ...requirement("5.1", "Project presentation with financial plan."),
            kind: "DOCUMENT",
            formFileId: form.id,
            formats: ["docx", "pdf"],
          },
          {
            ...requirement("5.2", "A summary of the project."),
            limit: 1000,
            limitUnit: "CHARACTERS",
          },
          {
            ...requirement("5.3", "Two letters of support."),
            kind: "DOCUMENT",
            mandatory: false,
            copies: 2,
            maxAgeDays: 120,
          },
        ],
        criteria: [
          { ...criterion("6.1", "Innovation"), maxPoints: 40, threshold: 20 },
          { ...criterion("6.2", "Team"), maxPoints: 60 },
        ],
        readWith: "reader-model-1",
      }),
      actions.setFit({
        companyId: "company-1",
        fits: true,
        score: 71,
        because: "A young company that builds a research tool.",
        callVersion: 3,
      }),
    );
    expect(
      document.operations.global.filter((each) => each.error !== undefined),
    ).toStrictEqual([]);
    expect(document.operations.global).toHaveLength(11);
    const state = document.state.global;
    expect(state.version).toBe(3);
    expect(state.reading).toBe("READ");
    expect(state.readAskedAt).toBeNull();
    expect(state.aiRule).toStrictEqual({ rule: "NOT_STATED", source: null });
    expect(state.files[1]).toStrictEqual({
      ...form,
      copy: null,
      copiedAt: null,
      pages: null,
      problem: "The file is in a format that can't be read.",
    });
    expect(state.conditions.map((each) => each.changedIn)).toStrictEqual([
      3, 3, 3,
    ]);
    expect(state.conditions[2]).toStrictEqual({
      id: "condition-4.3",
      number: "4.3",
      text: "Not a winner of Open Tools Round 2.",
      appliesTo: "EVERYONE",
      test: {
        fact: "EARLIER_AWARD",
        year: null,
        op: "NONE_OF",
        values: ["Round 2"],
      },
      checkedBy: "FUNDER_RECORDS",
      group: "open-tools-2027",
      source: {
        fileId: guide.id,
        page: 4,
        words: "Not a winner of Open Tools Round 2.",
      },
      corrected: false,
      gone: false,
      changedIn: 3,
    });
    expect(state.requirements[2]).toMatchObject({
      mandatory: false,
      copies: 2,
      maxAgeDays: 120,
      limit: null,
      limitUnit: null,
      formFileId: null,
    });
    expect(state.criteria[0]).toMatchObject({ maxPoints: 40, threshold: 20 });
  });
});
