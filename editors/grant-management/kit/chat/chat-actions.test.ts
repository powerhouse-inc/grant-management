import { describe, expect, it } from "vitest";
import { documentModels } from "../../../../document-models/document-models.js";
import {
  actionsRefusal,
  alwaysAsks,
  CHAT_ACTION_TYPES,
  chatActionKind,
  signerRefusal,
  SIGNER_REFUSALS,
} from "./chat-actions.js";
import { PEOPLE_ONLY_ACTIONS } from "./people-only.js";

/** Every operation of the six Grant Management models, by model. */
const OPERATIONS = Object.fromEntries(
  documentModels.map((model) => {
    const { global } = model.documentModel;
    const spec = global.specifications.at(-1);
    return [
      global.id,
      (spec?.modules ?? []).flatMap((module) =>
        module.operations.map((op) => op.name ?? ""),
      ),
    ];
  }),
);

describe("chatActionKind: every operation of the six models has a place", () => {
  it.each(Object.entries(OPERATIONS))("%s", (_model, operations) => {
    expect(operations.length).toBeGreaterThan(0);
    for (const type of operations)
      expect([type, chatActionKind(type)]).not.toEqual([type, "other"]);
  });

  it("names no operation the models don't have", () => {
    const known = new Set(Object.values(OPERATIONS).flat());
    expect(CHAT_ACTION_TYPES.filter((type) => !known.has(type))).toEqual([]);
  });

  it("always asks for every people-only and decider-only step", () => {
    for (const type of PEOPLE_ONLY_ACTIONS)
      expect(chatActionKind(type)).toBe("asked");
  });

  it("always asks for every Settings operation the chat may send", () => {
    for (const type of OPERATIONS["grant-management/settings"])
      expect(["asked", "jobs"]).toContain(chatActionKind(type));
  });
});

describe("actionsRefusal", () => {
  it("passes a batch of operations the chat may send", () => {
    expect(
      actionsRefusal([
        { type: "REQUEST_DRAFT", input: {} },
        { type: "DECIDE", input: {} },
      ]),
    ).toBeNull();
  });

  it.each([
    "WRITE_ROW",
    "ANSWER_QUESTION",
    "SET_BRIEF",
    "JUDGE_CONDITION",
    "SET_DETAILS",
    "SET_LESSON",
    "EXPLAIN_MISSED",
    "MARK_FILE_READ",
    "UNMARK_FILE_READ",
  ])("refuses %s: a person's own words", (type) =>
    expect(actionsRefusal([{ type }])).toContain("person's own words"),
  );

  it.each([
    "DRAFT_ROW",
    "PROPOSE_JUDGEMENTS",
    "RECORD_REVIEW",
    "LOG_AI_USE",
    "SET_FIT",
    "RECORD_SPENDING",
    "REPORT_MODEL_PROBLEM",
    "CLEAR_MODEL_PROBLEM",
    "SYNC_CALL",
  ])("refuses %s: a job's own", (type) =>
    expect(actionsRefusal([{ type }])).toContain("job"),
  );

  it("refuses ADD_PACKAGE and points to the Application screen", () => {
    const refusal = actionsRefusal([{ type: "ADD_PACKAGE" }]);
    expect(refusal).toContain("Application screen");
    expect(refusal).not.toContain("job");
  });

  it.each([
    "UNDO",
    "REDO",
    "PRUNE",
    "LOAD_STATE",
    "SET_NAME",
    "ADD_FILE",
    "DELETE_NODE",
    "MOVE_NODE",
    "UPDATE_NODE",
    "",
  ])("refuses %s: never from the chat", (type) =>
    expect(actionsRefusal([{ type }])).toContain(
      "not an operation the chat may send",
    ),
  );

  it("refuses the whole batch for one refused action", () => {
    expect(
      actionsRefusal([{ type: "REOPEN_ROW" }, { type: "UNDO" }]),
    ).not.toBeNull();
  });

  it("refuses no actions, or something that is not a list", () => {
    expect(actionsRefusal([])).not.toBeNull();
    expect(actionsRefusal("DECIDE")).not.toBeNull();
    expect(actionsRefusal([null])).not.toBeNull();
  });

  it("passes a fact only as the model's", () => {
    expect(
      actionsRefusal([{ type: "SET_FACT", input: { madeBy: "PERSON" } }]),
    ).toContain("madeBy MODEL");
    expect(
      actionsRefusal([
        { type: "SET_FACT", input: { source: { kind: "PERSON" } } },
      ]),
    ).toContain("madeBy MODEL");
    expect(
      actionsRefusal([
        {
          type: "SET_FACT",
          input: { madeBy: "MODEL", source: { kind: "PERSON" } },
        },
      ]),
    ).toBeNull();
    expect(
      actionsRefusal([
        { type: "SET_FACT", input: { source: { kind: "WEB" } } },
      ]),
    ).toBeNull();
  });

  it("lets a correction only tighten a call's AI rule to banned", () => {
    expect(
      actionsRefusal([
        { type: "CORRECT_DETAILS", input: { aiRule: { rule: "ALLOWED" } } },
      ]),
    ).toContain("BANNED");
    expect(
      actionsRefusal([
        { type: "CORRECT_DETAILS", input: { aiRule: { rule: "BANNED" } } },
      ]),
    ).toBeNull();
    expect(
      actionsRefusal([{ type: "CORRECT_DETAILS", input: { title: "Pilot" } }]),
    ).toBeNull();
  });
});

describe("alwaysAsks", () => {
  it("asks for a delete, and for a batch holding a decision or a permission", () => {
    expect(alwaysAsks("deleteDocument", { documentId: "x" })).toBe(true);
    expect(
      alwaysAsks("addActions", {
        actions: [{ type: "REOPEN_ROW" }, { type: "DECIDE" }],
      }),
    ).toBe(true);
    expect(
      alwaysAsks("addActions", { actions: [{ type: "APPROVE_TOPIC" }] }),
    ).toBe(true);
    expect(
      alwaysAsks("addActions", { actions: [{ type: "SET_PRIVACY" }] }),
    ).toBe(true);
  });

  it("asks for a batch it can't read", () => {
    expect(alwaysAsks("addActions", {})).toBe(true);
    expect(alwaysAsks("addActions", { actions: [{}] })).toBe(true);
    expect(alwaysAsks("addActions", null)).toBe(true);
  });

  it("leaves ordinary writes to auto-approve", () => {
    expect(
      alwaysAsks("addActions", {
        actions: [{ type: "REQUEST_DRAFT" }, { type: "SET_REQUESTED" }],
      }),
    ).toBe(false);
    expect(
      alwaysAsks("createDocument", { documentType: "grant-management/call" }),
    ).toBe(false);
  });
});

describe("signerRefusal", () => {
  it("writes as the person the answer began with", () => {
    expect(signerRefusal("0xAbc", "0xabc")).toBeNull();
  });

  it("refuses while nobody is signed in", () => {
    expect(signerRefusal("0xabc", null)).toBe(SIGNER_REFUSALS.signedOut);
    expect(signerRefusal(null, null)).toBe(SIGNER_REFUSALS.signedOut);
  });

  it("refuses once someone else is signed in", () => {
    expect(signerRefusal("0xabc", "0xdef")).toBe(SIGNER_REFUSALS.changed);
    expect(signerRefusal(null, "0xdef")).toBe(SIGNER_REFUSALS.changed);
  });
});
