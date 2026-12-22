import { GrantApplication } from "document-models/grant-application";
import { describe, expect, it } from "vitest";
import {
  ALICE,
  BOB,
  CAROL,
  signed,
} from "../../../../../tests/support/signed.js";
import { confirmReading, decideGo } from "../go.js";
import type { GoPorts } from "../go.js";
import { syncCallInput } from "../sync.js";
import type { CallState } from "../types.js";
import { aCall, condition, NOW, requirement } from "./fixtures.js";

const { actions, reducer, utils } = GrantApplication;
type Doc = ReturnType<typeof utils.createDocument>;
type AnyAction = Parameters<typeof reducer>[1];

/** Alice decides, Bob is listed without deciding, Carol is not listed. */
const people = [
  { address: ALICE, name: "Alice", mayDecide: true },
  { address: BOB, name: "Bob", mayDecide: false },
];

const NOT_CHECKED =
  "Before a go, a person must confirm our reading of the call's current version.";

const version1 = aCall({
  conditions: [condition("1"), condition("2")],
  requirements: [requirement("1")],
});
const version2 = aCall({
  version: 2,
  conditions: [
    condition("1"),
    condition("2", { text: "Two years in the region", changedIn: 2 }),
  ],
  requirements: [requirement("1")],
});

function apply(document: Doc, ...steps: AnyAction[]): Doc {
  let next = document;
  for (const step of steps) {
    next = reducer(next, step);
    const error = next.operations.global.at(-1)?.error;
    if (error) throw new Error(`${step.type} was refused: ${error}`);
  }
  return next;
}

/** An application being considered, matched to version 1 of the call. */
function considering(): Doc {
  let ids = 0;
  return apply(
    utils.createDocument(),
    actions.setCall({
      callId: "call-1",
      companyId: "company-1",
      role: "ALONE",
      people,
    }),
    actions.syncCall(
      syncCallInput(
        version1,
        { cutOff: null, callVersion: 0, rows: [], judgements: [] },
        {
          now: NOW,
          newId: () => `row-${++ids}`,
        },
      ),
    ),
  );
}

/**
 * The ports over the real reducer: every action is signed by `signer` and
 * applied to the application, and a refusal comes back in the reducer's
 * own words. `served` is the call the server would answer with.
 */
function world(start: Doc, served: CallState | null, signer: string | null) {
  const state = { document: start, sent: [] as string[], ids: 0 };
  const send = (action: AnyAction) => {
    state.sent.push(action.type);
    state.document = reducer(
      state.document,
      signer === null ? action : signed(action, signer),
    );
    return Promise.resolve(
      state.document.operations.global.at(-1)?.error ?? null,
    );
  };
  const ports: GoPorts = {
    readCall: () =>
      Promise.resolve(
        served === null
          ? { ok: false, message: "No connection." }
          : { ok: true, call: served },
      ),
    syncCall: (input) => send(actions.syncCall(input)),
    confirmReading: (input) => send(actions.confirmReading(input)),
    decide: (input) => send(actions.decide(input)),
    requestRefresh: (input) => send(actions.requestRefresh(input)),
    newId: () => `id-${++state.ids}`,
    now: () => NOW,
  };
  return { state, ports, application: () => state.document.state.global };
}

/** Ports that apply nothing and refuse where the test says. */
function standIn(refuse: Partial<Record<keyof GoPorts, string>> = {}) {
  const sent: string[] = [];
  const answer = (name: keyof GoPorts) => {
    sent.push(name);
    return Promise.resolve(refuse[name] ?? null);
  };
  const ports: GoPorts = {
    readCall: () => Promise.resolve({ ok: true, call: version1 }),
    syncCall: () => answer("syncCall"),
    confirmReading: () => answer("confirmReading"),
    decide: () => answer("decide"),
    requestRefresh: () => answer("requestRefresh"),
    newId: () => "id",
    now: () => NOW,
  };
  return { ports, sent };
}

/** Bob confirms our reading of version 1. */
function checked(): Doc {
  return apply(
    considering(),
    signed(actions.confirmReading({ callVersion: 1, at: NOW }), BOB),
  );
}

describe("decideGo", () => {
  it("sends syncCall, then decide, and the application is being prepared", async () => {
    const { state, ports, application } = world(checked(), version1, ALICE);
    const result = await decideGo(ports, {
      application: application(),
      shown: version1,
      reason: "A good fit.",
    });
    expect(result).toEqual({ outcome: "DONE", refreshRefused: null });
    expect(state.sent).toEqual(["SYNC_CALL", "DECIDE"]);
    expect(application().stage).toBe("PREPARING");
    expect(application().decision).toMatchObject({
      go: true,
      reason: "A good fit.",
      by: ALICE,
    });
  });

  it("is refused when the call changed since the reading was checked, and says what changed", async () => {
    const { state, ports, application } = world(checked(), version2, ALICE);
    const result = await decideGo(ports, {
      application: application(),
      shown: version1,
      reason: "A good fit.",
    });
    expect(state.sent).toEqual(["SYNC_CALL", "DECIDE"]);
    expect(application().stage).toBe("CONSIDERING");
    expect(application().decision).toBeNull();
    expect(result).toMatchObject({
      outcome: "CALL_CHANGED",
      message: NOT_CHECKED,
      checkedVersion: 1,
      callVersion: 2,
    });
    if (result.outcome !== "CALL_CHANGED") throw new Error("unreachable");
    expect(result.found).toHaveLength(1);
    expect(result.found[0]).toMatchObject({
      about: "CONDITION",
      what: "CHANGED",
      before: "Condition 2",
      after: "Two years in the region",
    });
  });

  it("still names the changed items when the screen never saw the checked version", async () => {
    const { ports, application } = world(checked(), version2, ALICE);
    const result = await decideGo(ports, {
      application: application(),
      shown: null,
      reason: "A good fit.",
    });
    if (result.outcome !== "CALL_CHANGED") throw new Error(result.outcome);
    expect(result.found.map((each) => each.key)).toEqual(["item:condition-2"]);
  });

  it("removes the judgement of the changed condition, so it is asked again", async () => {
    const judged = apply(
      checked(),
      ...["condition-1", "condition-2"].map((conditionId) =>
        signed(
          actions.judgeCondition({
            id: `judgement-${conditionId}`,
            conditionId,
            outcome: "NOT_KNOWN",
            why: "Nobody looked yet.",
            sources: [],
          }),
          BOB,
        ),
      ),
    );
    const { ports, application } = world(judged, version2, ALICE);
    await decideGo(ports, {
      application: application(),
      shown: version1,
      reason: "A good fit.",
    });
    expect(application().judgements.map((each) => each.conditionId)).toEqual([
      "condition-1",
    ]);
    expect(application().readingCheck).toBeNull();
  });

  it("goes through once the new version is confirmed", async () => {
    const { ports, application } = world(checked(), version2, ALICE);
    await decideGo(ports, {
      application: application(),
      shown: version1,
      reason: "A good fit.",
    });
    const confirmed = await confirmReading(ports, {
      application: application(),
      shown: version2,
    });
    expect(confirmed).toEqual({ outcome: "DONE", callVersion: 2 });
    const result = await decideGo(ports, {
      application: application(),
      shown: version2,
      reason: "Still a good fit.",
    });
    expect(result.outcome).toBe("DONE");
    expect(application().stage).toBe("PREPARING");
  });

  it("stops when syncCall is refused, and never sends decide", async () => {
    const { ports, sent } = standIn({ syncCall: "The server said no." });
    const result = await decideGo(ports, {
      application: checked().state.global,
      shown: version1,
      reason: "A good fit.",
    });
    expect(result).toEqual({
      outcome: "SYNC_REFUSED",
      message: "The server said no.",
    });
    expect(sent).toEqual(["syncCall"]);
  });

  it("stops when the call can't be read, and sends nothing", async () => {
    const { state, ports, application } = world(checked(), null, ALICE);
    const result = await decideGo(ports, {
      application: application(),
      shown: version1,
      reason: "A good fit.",
    });
    expect(result).toEqual({
      outcome: "CALL_NOT_READ",
      message: "No connection.",
    });
    expect(state.sent).toEqual([]);
  });

  it("gives the reducer's refusal when the person may not decide", async () => {
    const { state, ports, application } = world(checked(), version1, BOB);
    const result = await decideGo(ports, {
      application: application(),
      shown: version1,
      reason: "A good fit.",
    });
    expect(result).toEqual({
      outcome: "DECIDE_REFUSED",
      message: "Only a person who may decide can do this.",
    });
    expect(state.sent).toEqual(["SYNC_CALL", "DECIDE"]);
    expect(application().stage).toBe("CONSIDERING");
  });

  it("gives the reducer's refusal when nobody ever checked the reading", async () => {
    const { ports, application } = world(considering(), version1, ALICE);
    const result = await decideGo(ports, {
      application: application(),
      shown: version1,
      reason: "A good fit.",
    });
    expect(result).toEqual({ outcome: "DECIDE_REFUSED", message: NOT_CHECKED });
  });

  it("gives the reducer's refusal for a go without a reason", async () => {
    const { ports, application } = world(checked(), version1, ALICE);
    const result = await decideGo(ports, {
      application: application(),
      shown: version1,
      reason: "  ",
    });
    expect(result.outcome).toBe("DECIDE_REFUSED");
    expect(application().stage).toBe("CONSIDERING");
  });

  describe("after a no-go", () => {
    const noGo = () =>
      apply(
        checked(),
        signed(
          actions.decide({ go: false, reason: "Too early.", at: NOW }),
          ALICE,
        ),
      );

    it("matches the call first, then decides", async () => {
      const { state, ports, application } = world(noGo(), version1, ALICE);
      const result = await decideGo(ports, {
        application: application(),
        shown: version1,
        reason: "The partner is ready now.",
      });
      expect(result).toEqual({ outcome: "DONE", refreshRefused: null });
      expect(state.sent).toEqual(["SYNC_CALL", "DECIDE"]);
      expect(application().stage).toBe("PREPARING");
    });

    it("asks for no refresh when the go is refused", async () => {
      const { ports, sent } = standIn({ decide: NOT_CHECKED });
      const result = await decideGo(ports, {
        application: noGo().state.global,
        shown: version1,
        reason: "The partner is ready now.",
      });
      expect(result).toEqual({
        outcome: "DECIDE_REFUSED",
        message: NOT_CHECKED,
      });
      expect(sent).toEqual(["syncCall", "decide"]);
    });
  });
});

describe("confirmReading", () => {
  it("matches the application to the call first, then confirms that version", async () => {
    const { state, ports, application } = world(considering(), version1, BOB);
    const result = await confirmReading(ports, {
      application: application(),
      shown: version1,
    });
    expect(result).toEqual({ outcome: "DONE", callVersion: 1 });
    expect(state.sent).toEqual(["SYNC_CALL", "CONFIRM_READING"]);
    expect(application().readingCheck).toEqual({
      callVersion: 1,
      by: BOB,
      at: NOW,
    });
  });

  it("confirms nothing when the call moved on while the person was reading", async () => {
    const { state, ports, application } = world(considering(), version2, BOB);
    const result = await confirmReading(ports, {
      application: application(),
      shown: version1,
    });
    expect(state.sent).toEqual(["SYNC_CALL"]);
    expect(application().readingCheck).toBeNull();
    expect(application().callVersion).toBe(2);
    if (result.outcome !== "CALL_CHANGED") throw new Error(result.outcome);
    expect(result.callVersion).toBe(2);
    expect(result.changes.map((each) => each.after)).toEqual([
      "Two years in the region",
    ]);
  });

  it("stops when syncCall is refused", async () => {
    const { ports, sent } = standIn({ syncCall: "The server said no." });
    const result = await confirmReading(ports, {
      application: considering().state.global,
      shown: version1,
    });
    expect(result).toEqual({
      outcome: "SYNC_REFUSED",
      message: "The server said no.",
    });
    expect(sent).toEqual(["syncCall"]);
  });

  it("stops when the call can't be read", async () => {
    const { state, ports, application } = world(considering(), null, BOB);
    expect(
      await confirmReading(ports, {
        application: application(),
        shown: version1,
      }),
    ).toEqual({ outcome: "CALL_NOT_READ", message: "No connection." });
    expect(state.sent).toEqual([]);
  });

  it("gives the reducer's refusal to a person who is not listed", async () => {
    const { ports, application } = world(considering(), version1, CAROL);
    expect(
      await confirmReading(ports, {
        application: application(),
        shown: version1,
      }),
    ).toEqual({
      outcome: "CONFIRM_REFUSED",
      message: "Only a person on the people list can do this.",
    });
    expect(application().readingCheck).toBeNull();
  });

  it("refuses a confirmation nobody signed", async () => {
    const { ports, application } = world(considering(), version1, null);
    const result = await confirmReading(ports, {
      application: application(),
      shown: version1,
    });
    expect(result.outcome).toBe("CONFIRM_REFUSED");
  });

  it("matches the call after a no-go too", async () => {
    const noGo = apply(
      checked(),
      signed(
        actions.decide({ go: false, reason: "Too early.", at: NOW }),
        ALICE,
      ),
    );
    const { state, ports, application } = world(noGo, version1, BOB);
    const result = await confirmReading(ports, {
      application: application(),
      shown: version1,
    });
    expect(result.outcome).toBe("DONE");
    expect(state.sent).toEqual(["SYNC_CALL", "CONFIRM_READING"]);
  });
});
