import { describe, expect, it } from "vitest";
import { actionsFor, deletableStage, mayDo, whoIs } from "../stage-actions.js";
import type { CallScreenAction, Who } from "../stage-actions.js";
import type { Stage } from "../types.js";

const DECIDER: Who = { signedIn: true, listed: true, mayDecide: true };
const PERSON: Who = { signedIn: true, listed: true, mayDecide: false };
const STRANGER: Who = { signedIn: true, listed: false, mayDecide: false };
const NOBODY: Who = { signedIn: false, listed: false, mayDecide: false };

const STAGES: Stage[] = [
  "CONSIDERING",
  "NO_GO",
  "MISSED",
  "PREPARING",
  "SUBMITTED",
  "ANSWERING",
  "DECIDED",
  "WITHDRAWN",
];

/** The stages in which a decider may run the action. */
const stagesOf = (action: CallScreenAction) =>
  STAGES.filter((stage) => mayDo(action, stage, DECIDER).ok);

describe("whoIs", () => {
  const people = [
    { address: "0x00000000000000000000000000000000000000A1", mayDecide: true },
    { address: "0x00000000000000000000000000000000000000b2", mayDecide: false },
  ];

  it("finds a person whatever the case of the address", () => {
    expect(whoIs(people, "0x00000000000000000000000000000000000000a1")).toEqual(
      DECIDER,
    );
    expect(whoIs(people, "0x00000000000000000000000000000000000000B2")).toEqual(
      PERSON,
    );
  });

  it("knows a signed-in stranger from nobody", () => {
    expect(whoIs(people, "0x00000000000000000000000000000000000000c3")).toEqual(
      STRANGER,
    );
    expect(whoIs(people, undefined)).toEqual(NOBODY);
    expect(whoIs(people, null)).toEqual(NOBODY);
  });
});

describe("mayDo", () => {
  it("allows each action in the stages its reducer takes it", () => {
    expect(stagesOf("SET_APPLICANT")).toEqual(["CONSIDERING", "PREPARING"]);
    expect(stagesOf("SET_DECIDE_BY")).toEqual(["CONSIDERING", "PREPARING"]);
    expect(stagesOf("SYNC_CALL")).toEqual([
      "CONSIDERING",
      "NO_GO",
      "PREPARING",
    ]);
    expect(stagesOf("DECIDE_GO")).toEqual(["CONSIDERING", "NO_GO"]);
    expect(stagesOf("DECIDE_NO_GO")).toEqual(["CONSIDERING", "PREPARING"]);
    expect(stagesOf("EXPLAIN_MISSED")).toEqual(["MISSED"]);
    expect(stagesOf("REOPEN_MISSED")).toEqual(["MISSED"]);
    expect(stagesOf("REQUEST_REFRESH")).toEqual([
      "CONSIDERING",
      "PREPARING",
      "SUBMITTED",
      "ANSWERING",
    ]);
  });

  it("offers judging and confirming only while a go is open or prepared", () => {
    expect(stagesOf("JUDGE")).toEqual(["CONSIDERING", "NO_GO", "PREPARING"]);
    expect(stagesOf("CONFIRM_READING")).toEqual([
      "CONSIDERING",
      "NO_GO",
      "PREPARING",
    ]);
  });

  it("keeps go and no-go for a person who may decide", () => {
    expect(mayDo("DECIDE_GO", "CONSIDERING", PERSON)).toEqual({
      ok: false,
      why: "DECIDER",
    });
    expect(mayDo("DECIDE_NO_GO", "PREPARING", PERSON)).toEqual({
      ok: false,
      why: "DECIDER",
    });
    expect(mayDo("DECIDE_GO", "CONSIDERING", DECIDER)).toEqual({ ok: true });
  });

  it("deletes an application only before its work starts, and only for a decider", () => {
    expect(stagesOf("DELETE_APPLICATION")).toEqual(["CONSIDERING", "NO_GO"]);
    expect(mayDo("DELETE_APPLICATION", "CONSIDERING", PERSON)).toEqual({
      ok: false,
      why: "DECIDER",
    });
    expect(mayDo("DELETE_APPLICATION", "NO_GO", NOBODY)).toEqual({
      ok: false,
      why: "SIGN_IN",
    });
    expect(mayDo("DELETE_APPLICATION", "PREPARING", DECIDER)).toEqual({
      ok: false,
      why: "STAGE",
    });
  });

  it("knows the stages in which an application can still be deleted", () => {
    expect(STAGES.filter(deletableStage)).toEqual(["CONSIDERING", "NO_GO"]);
  });

  it("says to sign in, or that the person is not on the list", () => {
    expect(mayDo("JUDGE", "CONSIDERING", NOBODY)).toEqual({
      ok: false,
      why: "SIGN_IN",
    });
    expect(mayDo("JUDGE", "CONSIDERING", STRANGER)).toEqual({
      ok: false,
      why: "NOT_LISTED",
    });
    expect(mayDo("JUDGE", "CONSIDERING", PERSON)).toEqual({ ok: true });
  });

  it("names the stage first, because signing in would not help", () => {
    expect(mayDo("DECIDE_GO", "SUBMITTED", NOBODY)).toEqual({
      ok: false,
      why: "STAGE",
    });
  });

  it("lets anyone ban AI, and only a decider set another rule", () => {
    for (const stage of STAGES) {
      expect(mayDo("BAN_AI", stage, NOBODY)).toEqual({ ok: true });
      expect(mayDo("SET_AI_RULE", stage, DECIDER)).toEqual({ ok: true });
      expect(mayDo("SET_AI_RULE", stage, PERSON).ok).toBe(false);
    }
  });

  it("lets anyone match the application to its call", () => {
    expect(mayDo("SYNC_CALL", "CONSIDERING", NOBODY)).toEqual({ ok: true });
  });
});

describe("actionsFor", () => {
  it("answers for every action of the screen at once", () => {
    const missed = actionsFor("MISSED", PERSON);
    expect(missed.EXPLAIN_MISSED).toEqual({ ok: true });
    expect(missed.REOPEN_MISSED).toEqual({ ok: true });
    expect(missed.DECIDE_GO).toEqual({ ok: false, why: "STAGE" });
    expect(missed.DELETE_APPLICATION).toEqual({ ok: false, why: "STAGE" });
    expect(Object.keys(missed)).toHaveLength(13);
  });

  it("offers a decider what the stage allows and nothing else", () => {
    const allowed = (stage: Stage) =>
      Object.entries(actionsFor(stage, DECIDER))
        .filter(([, each]) => each.ok)
        .map(([action]) => action)
        .toSorted();
    expect(allowed("NO_GO")).toEqual([
      "BAN_AI",
      "CONFIRM_READING",
      "DECIDE_GO",
      "DELETE_APPLICATION",
      "JUDGE",
      "SET_AI_RULE",
      "SYNC_CALL",
    ]);
    expect(allowed("DECIDED")).toEqual(["BAN_AI", "SET_AI_RULE"]);
  });
});
