import { describe, expect, it } from "vitest";
import { suggestionFacts } from "../suggestion.js";
import type { NowCall } from "../suggestion.js";

const NOW = "2026-12-18T10:00:00.000Z";
const cutOff = (id: string, at: string) => ({
  id,
  kind: "CUT_OFF",
  at,
  timeKnown: true,
  timeZone: "Europe/Brussels",
  gone: false,
});

function call(id: string, more: Partial<NowCall> = {}): NowCall {
  return {
    id,
    title: `Harbour Fund call ${id}`,
    programme: "Harbour Innovation",
    status: "OPEN",
    rolling: false,
    amountMin: null,
    amountMax: 200000,
    currency: "EUR",
    dates: [],
    conditions: [],
    reading: null,
    version: 1,
    ...more,
  } as NowCall;
}

const SUGGESTED = {
  callId: "call-new",
  applicationId: "app-new",
  companyId: "company-1",
};
const no = (id: string, callId: string, at: string, more = {}) => ({
  id,
  callId,
  companyId: "company-1",
  stage: "CLOSED",
  decision: { go: false, reason: `Too little time (${id})`, at },
  ...more,
});

describe("what a suggestion on Now shows", () => {
  it("shows the next cut-off and the amount", () => {
    const facts = suggestionFacts(
      SUGGESTED,
      [
        call("call-new", {
          dates: [
            cutOff("d1", "2026-11-01T16:00:00.000Z"),
            cutOff("d2", "2027-02-01T16:00:00.000Z"),
            { ...cutOff("d3", "2027-01-15T16:00:00.000Z"), gone: true },
          ],
        }),
      ],
      [],
      NOW,
    );
    expect(facts).toStrictEqual({
      cutOff: {
        id: "d2",
        at: "2027-02-01T16:00:00.000Z",
        timeKnown: true,
        timeZone: "Europe/Brussels",
      },
      rolling: false,
      amount: "Up to €200,000",
      lastNo: null,
    });
  });

  it("says nothing it doesn't know, and nothing for a call it can't find", () => {
    const facts = suggestionFacts(
      SUGGESTED,
      [call("call-new", { amountMax: null, rolling: true })],
      [],
      NOW,
    );
    expect(facts).toMatchObject({ cutOff: null, rolling: true, amount: null });
    expect(suggestionFacts(SUGGESTED, [], [], NOW)).toBeNull();
  });

  it("shows the latest no this company gave the same call or programme", () => {
    const calls = [
      call("call-new"),
      call("call-2025"),
      call("call-other", { programme: "Another Programme" }),
    ];
    const facts = suggestionFacts(
      SUGGESTED,
      calls,
      [
        no("app-1", "call-2025", "2025-03-01T09:00:00.000Z"),
        no("app-2", "call-2025", "2025-09-01T09:00:00.000Z"),
        // Not this programme, another company, a go, a blank reason, itself.
        no("app-3", "call-other", "2026-01-01T09:00:00.000Z"),
        no("app-4", "call-2025", "2026-02-01T09:00:00.000Z", {
          companyId: "company-2",
        }),
        no("app-5", "call-2025", "2026-03-01T09:00:00.000Z", {
          decision: {
            go: true,
            reason: "Good fit",
            at: "2026-03-01T09:00:00.000Z",
          },
        }),
        no("app-6", "call-2025", "2026-04-01T09:00:00.000Z", {
          decision: { go: false, reason: "  ", at: "2026-04-01T09:00:00.000Z" },
        }),
        no("app-new", "call-new", "2026-05-01T09:00:00.000Z"),
        {
          id: "app-7",
          callId: "call-2025",
          companyId: "company-1",
          stage: "NEW",
        },
      ],
      NOW,
    );
    expect(facts?.lastNo).toStrictEqual({
      reason: "Too little time (app-2)",
      at: "2025-09-01T09:00:00.000Z",
      callTitle: "Harbour Fund call call-2025",
    });
  });

  it("matches the same call even when it names no programme", () => {
    const facts = suggestionFacts(
      SUGGESTED,
      [
        call("call-new", { programme: null }),
        call("call-x", { programme: null }),
      ],
      [
        no("app-1", "call-new", "2025-03-01T09:00:00.000Z"),
        no("app-2", "call-x", "2025-09-01T09:00:00.000Z"),
        no("app-3", "call-gone", "2025-10-01T09:00:00.000Z"),
      ],
      NOW,
    );
    expect(facts?.lastNo?.reason).toBe("Too little time (app-1)");
  });
});
