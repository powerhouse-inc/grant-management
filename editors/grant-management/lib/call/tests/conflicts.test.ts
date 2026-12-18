import { GrantCall } from "document-models/grant-call";
import { describe, expect, it } from "vitest";
import { detailConflicts } from "../conflicts.js";
import { detailsCorrection, detailsFormOf } from "../corrections.js";
import { readCallState } from "../read-call.js";
import { GUIDE, aCall, quote } from "./fixtures.js";

const CONTRACT = "file-contract";
const file = (id: string, name: string, pages: number) => ({
  id,
  name,
  url: null,
  copy: null,
  copiedAt: null,
  pages,
  problem: null,
});
const files = [
  file(GUIDE, "Guide for applicants", 12),
  file(CONTRACT, "Model contract", 40),
];
const rate = {
  field: "fundingRate",
  kept: { value: 70, source: quote("pays 70% of eligible costs", 2) },
  others: [
    {
      value: 50,
      source: { fileId: CONTRACT, page: 31, words: "co-finances 50%" },
    },
  ],
};
const largest = {
  field: "amountMax",
  kept: { value: 70000, source: quote("at most 70,000 euro", 3) },
  others: [
    { value: 90000, source: { fileId: CONTRACT, page: null, words: "90,000" } },
    { value: 65000, source: { fileId: "file-gone", page: 2, words: "65,000" } },
  ],
};

describe("where the files of a call disagree", () => {
  it("reads the disagreements the subgraph sends, and drops what it can't use", () => {
    const call = readCallState({
      files,
      conflicts: [
        rate,
        { field: "threshold", kept: { value: 3 }, others: [] },
        { field: 7, kept: rate.kept, others: rate.others },
        {
          ...largest,
          others: [...largest.others, { value: "a lot", source: rate.kept.source }],
        },
      ],
    });
    expect(call?.conflicts).toEqual([rate, largest]);
    expect(readCallState({ files })?.conflicts).toBeNull();
  });

  it("says what was kept from which file and page, and what the other files say", () => {
    const call = aCall({ files, conflicts: [rate, largest] });
    const lines = detailConflicts(call);
    expect(lines.map((line) => line.sentence)).toEqual([
      "Files disagree on the funding rate: we kept 70% from Guide for applicants, p. 2; Model contract, p. 31 says 50%.",
      "Files disagree on the largest grant: we kept €70,000 from Guide for applicants, p. 3; Model contract says €90,000; A file the call no longer lists, p. 2 says €65,000.",
    ]);
    expect(lines[0]).toMatchObject({
      field: "fundingRate",
      detail: "the funding rate",
      kept: { quote: rate.kept.source, file: "Guide for applicants" },
      others: [{ quote: rate.others[0].source, file: "Model contract" }],
    });
  });

  it("writes amounts without a currency as plain numbers, and points as points", () => {
    const call = aCall({
      files,
      currency: null,
      conflicts: [
        { ...largest, others: [largest.others[0]] },
        { ...rate, field: "threshold", kept: { ...rate.kept, value: 12.5 } },
      ],
    });
    expect(detailConflicts(call).map((line) => line.sentence)).toEqual([
      "Files disagree on the largest grant: we kept 70,000 from Guide for applicants, p. 3; Model contract says 90,000.",
      "Files disagree on the points needed to pass: we kept 12.5 points from Guide for applicants, p. 2; Model contract, p. 31 says 50 points.",
    ]);
  });

  it("goes away once a person set the detail, and shows nothing for a detail it doesn't know", () => {
    const call = aCall({
      files,
      conflicts: [rate, largest, { ...rate, field: "title" }],
      setByPerson: ["fundingRate"],
    });
    expect(detailConflicts(call).map((line) => line.field)).toEqual([
      "amountMax",
    ]);
    expect(detailConflicts(aCall())).toEqual([]);
  });

  it("settles a detail a person saves unchanged, so the call marks it as theirs", () => {
    const call = aCall({ files, conflicts: [rate] });
    const form = detailsFormOf(call);
    expect(detailsCorrection(call, form)).toEqual({ ok: true, value: null });
    const settled = detailsCorrection(call, form, ["fundingRate"]);
    expect(settled).toEqual({ ok: true, value: { fundingRate: 70 } });
    const emptied = detailsCorrection(call, { ...form, fundingRate: "" }, [
      "fundingRate",
    ]);
    expect(emptied).toEqual({ ok: true, value: { fundingRate: null } });

    const document = GrantCall.utils.createDocument();
    const after = GrantCall.reducer(
      document,
      GrantCall.actions.correctDetails({ fundingRate: 70 }),
    );
    expect(
      detailConflicts({
        ...call,
        setByPerson: after.state.global.setByPerson,
      }),
    ).toEqual([]);
  });
});
