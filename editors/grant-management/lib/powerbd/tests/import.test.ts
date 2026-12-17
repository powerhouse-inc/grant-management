import { describe, expect, it, vi } from "vitest";
import type { ConvertedPowerBdLead } from "../convert.js";
import { importPowerBdLead, remainingActions } from "../import.js";

const lead: ConvertedPowerBdLead = {
  sourceId: "opp-1",
  title: "Harbour Open Tools",
  status: "OPEN",
  powerBdUrl: "https://connect.example/d/powerhouse/opp-1",
  details: {
    externalId: "opp-1",
    title: "Harbour Open Tools",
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
  conditions: [{ id: "cond-1", number: "BD-1", text: "Be registered." }],
};

const ok = <T>(value: T) => Promise.resolve({ ok: true as const, value });
const nothingHeld = () => ok({ dateIds: [], conditionIds: [] });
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
      readCall: () => {
        throw new Error("A new call is never read.");
      },
      relate: (callId, sourceId, url) => {
        order.push(`relate:${callId}:${sourceId}:${url}`);
        return ok(undefined);
      },
    });

    expect(result).toEqual({ ok: true, callId: "call-1" });
    expect(order).toEqual([
      "create:Harbour Open Tools",
      "write:call-1:3",
      "relate:call-1:opp-1:https://connect.example/d/powerhouse/opp-1",
    ]);
    expect(writeCall.mock.calls[0]?.[1]).toEqual([
      expect.objectContaining({
        type: "CORRECT_DETAILS",
        input: lead.details,
      }),
      expect.objectContaining({ type: "ADD_DATE", input: lead.dates[0] }),
      expect.objectContaining({ type: "ADD_ITEM" }),
    ]);
  });

  it("stops at the failed step and says what exists", async () => {
    const afterCreate = await importPowerBdLead(lead, {
      createCall: () => ok({ id: "call-1" }),
      writeCall: () => failure("The change was refused."),
      readCall: nothingHeld,
      relate: () => {
        throw new Error("should not relate");
      },
    });
    expect(afterCreate).toMatchObject({
      ok: false,
      problem: { kind: "OTHER", message: "The change was refused." },
      callId: "call-1",
    });

    const afterWrite = await importPowerBdLead(lead, {
      createCall: () => ok({ id: "call-1" }),
      writeCall: () => ok(undefined),
      readCall: nothingHeld,
      relate: () => failure("Link refused."),
    });
    expect(afterWrite).toMatchObject({
      ok: false,
      problem: { kind: "OTHER", message: "Link refused." },
      callId: "call-1",
    });

    const createRefused = await importPowerBdLead(lead, {
      createCall: () => failure("Could not create."),
      writeCall: () => {
        throw new Error("should not write");
      },
      readCall: nothingHeld,
      relate: () => {
        throw new Error("should not relate");
      },
    });
    expect(createRefused).toMatchObject({
      ok: false,
      problem: { kind: "OTHER", message: "Could not create." },
      callId: null,
    });
  });

  it("goes on with the call an earlier try made, writing only what it lacks", async () => {
    const first = await importPowerBdLead(lead, {
      createCall: () => ok({ id: "call-1" }),
      writeCall: () => failure("Offline."),
      readCall: nothingHeld,
      relate: () => ok(undefined),
    });
    if (first.ok) throw new Error("It should have failed.");
    expect(first.progress).toEqual({ callId: "call-1", written: false });

    const created = vi.fn(() => ok({ id: "call-2" }));
    const writeCall = vi.fn((_callId: string, _actions: unknown[]) =>
      ok(undefined),
    );
    const again = await importPowerBdLead(
      lead,
      {
        createCall: created,
        writeCall,
        // The date landed before the connection dropped.
        readCall: () => ok({ dateIds: ["cutoff"], conditionIds: [] }),
        relate: () => ok(undefined),
      },
      first.progress,
    );
    expect(again).toEqual({ ok: true, callId: "call-1" });
    expect(created).not.toHaveBeenCalled();
    expect(
      ((writeCall.mock.calls[0]?.[1] ?? []) as { type: string }[]).map(
        (action) => action.type,
      ),
    ).toEqual(["CORRECT_DETAILS", "ADD_ITEM"]);
  });

  it("only links the record again when the writes had landed", async () => {
    const writeCall = vi.fn(() => ok(undefined));
    const again = await importPowerBdLead(
      lead,
      {
        createCall: () => ok({ id: "call-2" }),
        writeCall,
        readCall: nothingHeld,
        relate: () => ok(undefined),
      },
      { callId: "call-1", written: true },
    );
    expect(again).toEqual({ ok: true, callId: "call-1" });
    expect(writeCall).not.toHaveBeenCalled();
  });

  it("stops when the earlier call can't be read", async () => {
    const result = await importPowerBdLead(
      lead,
      {
        createCall: () => ok({ id: "call-2" }),
        writeCall: () => ok(undefined),
        readCall: () => failure("Not found."),
        relate: () => ok(undefined),
      },
      { callId: "call-1", written: false },
    );
    expect(result).toMatchObject({ ok: false, callId: "call-1" });
  });

  it("skips the dates and conditions a call already holds", () => {
    expect(
      remainingActions(lead, {
        dateIds: ["cutoff"],
        conditionIds: ["cond-1"],
      }).map((action) => action.type),
    ).toEqual(["CORRECT_DETAILS"]);
  });
});
