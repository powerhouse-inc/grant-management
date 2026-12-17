import { describe, expect, it, vi } from "vitest";
import type { ConvertedPowerBdLead } from "../convert.js";
import { importPowerBdLead } from "../import.js";

const lead: ConvertedPowerBdLead = {
  sourceId: "opp-1",
  title: "Harbour Open Tools",
  powerBdUrl: "https://connect.example/d/powerhouse/opp-1",
  details: {
    externalId: "opp-1",
    title: "Harbour Open Tools",
    status: "OPEN",
    rolling: false,
  },
  dates: [
    {
      id: "cutoff",
      kind: "CUT_OFF",
      at: "2027-03-15T12:00:00.000Z",
      timeKnown: true,
      timeZone: "Europe/Vienna",
    },
  ],
  recordFile: null,
  conditions: [],
};

const ok = <T>(value: T) => Promise.resolve({ ok: true as const, value });
const failure = (message = "No.") =>
  Promise.resolve({
    ok: false as const,
    problem: { kind: "OTHER" as const, message },
  });

describe("importing a Power BD lead", () => {
  it("creates the call, writes its facts and dates, then links the Power BD record", async () => {
    const order: string[] = [];
    const writeCall = vi.fn((callId: string, actions: unknown[]) => {
      order.push(`write:${callId}:${actions.length}`);
      return ok(undefined);
    });
    const result = await importPowerBdLead(lead, {
      createCall: (name) => {
        order.push(`create:${name}`);
        return ok({ id: "call-1" });
      },
      writeCall,
      relate: (callId, sourceId, url) => {
        order.push(`relate:${callId}:${sourceId}:${url}`);
        return ok(undefined);
      },
    });

    expect(result).toEqual({ ok: true, callId: "call-1" });
    expect(order).toEqual([
      "create:Harbour Open Tools",
      "write:call-1:2",
      "relate:call-1:opp-1:https://connect.example/d/powerhouse/opp-1",
    ]);
    expect(writeCall.mock.calls[0]?.[1]).toEqual([
      expect.objectContaining({
        type: "CORRECT_DETAILS",
        input: lead.details,
      }),
      expect.objectContaining({ type: "ADD_DATE", input: lead.dates[0] }),
    ]);
  });

  it("stops at the failed step and says what exists", async () => {
    const afterCreate = await importPowerBdLead(lead, {
      createCall: () => ok({ id: "call-1" }),
      writeCall: () => failure("The change was refused."),
      relate: () => {
        throw new Error("should not relate");
      },
    });
    expect(afterCreate).toEqual({
      ok: false,
      problem: { kind: "OTHER", message: "The change was refused." },
      callId: "call-1",
    });

    const afterWrite = await importPowerBdLead(lead, {
      createCall: () => ok({ id: "call-1" }),
      writeCall: () => ok(undefined),
      relate: () => failure("Link refused."),
    });
    expect(afterWrite).toEqual({
      ok: false,
      problem: { kind: "OTHER", message: "Link refused." },
      callId: "call-1",
    });

    const createRefused = await importPowerBdLead(lead, {
      createCall: () => failure("Could not create."),
      writeCall: () => {
        throw new Error("should not write");
      },
      relate: () => {
        throw new Error("should not relate");
      },
    });
    expect(createRefused).toEqual({
      ok: false,
      problem: { kind: "OTHER", message: "Could not create." },
      callId: null,
    });
  });
});
