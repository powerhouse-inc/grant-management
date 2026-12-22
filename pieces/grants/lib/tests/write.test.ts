import { describe, expect, it } from "vitest";
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { GrantCall } from "../../../../document-models/grant-call/index.js";
import { GrantCompany } from "../../../../document-models/grant-company/index.js";
import { GrantEvidence } from "../../../../document-models/grant-evidence/index.js";
import { GrantSettings } from "../../../../document-models/grant-settings/index.js";
import { GrantSource } from "../../../../document-models/grant-source/index.js";
import { ALICE } from "../../../../tests/support/signed.js";
import { TYPES, type DocumentType } from "../documents.js";
import {
  JOB_CREATES,
  JOB_DELETES,
  JOB_OPERATIONS,
  NotAJobOperation,
  WriteRejected,
  write,
} from "../write.js";
import { scene } from "./scene.js";
import {
  APPLICATION,
  CALL,
  COMPANY,
  COMPANY_DRIVE,
  DAY,
  NOW,
  SETTINGS,
  SOURCE,
  world,
} from "./world.js";

/**
 * Who may run each operation, from section 5 of the specification:
 * P is a person on the list, D a person who may decide, J a job.
 * Every operation of every model is here. The test below fails when a model
 * gains an operation this table doesn't know.
 */
const WHO: Record<DocumentType, Record<string, string>> = {
  [TYPES.company]: {
    SET_FACT: "PJ",
    CONFIRM_FACT: "P",
    REMOVE_FACT: "P",
    REQUEST_FACTS: "P",
    FINISH_FACTS: "J",
    SET_COMPANY_ENGLISH: "J",
    REQUEST_PROFILE: "P",
    PROPOSE_PROFILE: "J",
    FINISH_PROFILE: "J",
    CONFIRM_PROFILE: "P",
    DISMISS_PROFILE: "P",
    LEAVE_OUT_NOTE: "P",
    SET_AWARD: "P",
    REMOVE_AWARD: "P",
    SET_SIGNER: "P",
    REMOVE_SIGNER: "P",
  },
  [TYPES.evidence]: {
    SET_FILE: "P",
    REQUEST_FILE_READING: "P",
    SET_FILE_TEXT: "J",
    PROPOSE_DETAILS: "J",
    SET_DETAILS: "P",
    SET_PRIVACY: "P",
  },
  [TYPES.call]: {
    SET_CALL_DETAILS: "J",
    SET_CALL_AI_RULE: "J",
    CORRECT_DETAILS: "P",
    SET_CALL_DATE: "J",
    ADD_DATE: "P",
    CORRECT_DATE: "P",
    ADD_CALL_FILE: "PJ",
    SET_FILE_COPY: "J",
    REQUEST_FETCH: "PJ",
    REQUEST_READING: "PJ",
    RECORD_READING: "J",
    START_READING: "J",
    FAIL_READING: "J",
    CORRECT_ITEM: "P",
    ADD_ITEM: "P",
    // Signed by a person; a job, which signs as the server, is refused here.
    MARK_FILE_READ: "P",
    UNMARK_FILE_READ: "P",
    SET_FIT: "J",
    SET_CALL_ENGLISH: "J",
    SET_PAST_AWARDS: "J",
    RECORD_CHANGE: "J",
  },
  [TYPES.application]: {
    SET_CALL: "PJ",
    SET_PEOPLE: "D",
    SET_APPLICANT: "P",
    SET_DECIDE_BY: "P",
    // A decider sets any rule. A person and a job can only ban.
    SET_AI_RULE: "DPJ",
    REQUEST_MATCH: "P",
    CLAIM_MATCH: "J",
    SET_MATCH: "J",
    MATCH_FAILED: "J",
    REQUEST_REFRESH: "P",
    FINISH_REFRESH: "J",
    PROPOSE_JUDGEMENTS: "J",
    JUDGE_CONDITION: "P",
    CONFIRM_READING: "P",
    DECIDE: "D",
    MARK_MISSED: "J",
    EXPLAIN_MISSED: "P",
    SET_BRIEF: "P",
    CONFIRM_BRIEF: "P",
    SYNC_CALL: "PJ",
    SET_EXTRA_ITEM: "P",
    REMOVE_EXTRA_ITEM: "P",
    REQUEST_DRAFT: "P",
    DRAFT_ROW: "J",
    FINISH_DRAFT: "J",
    ANSWER_QUESTION: "P",
    WRITE_ROW: "P",
    CONFIRM_ROW: "P",
    REOPEN_ROW: "P",
    SKIP_ROW: "P",
    ASSIGN_ROW: "P",
    SET_BUDGET_LINE: "P",
    REMOVE_BUDGET_LINE: "P",
    SET_REQUESTED: "P",
    RECORD_CHECKS: "PJ",
    REQUEST_REVIEW: "P",
    RECORD_REVIEW: "J",
    FINISH_REVIEW: "J",
    CLOSE_FINDING: "P",
    LOG_AI_USE: "J",
    ADD_PACKAGE: "P",
    MARK_SUBMITTED: "D",
    UNDO_SUBMISSION: "D",
    WITHDRAW: "D",
    RECORD_REQUEST: "P",
    CORRECT_REQUEST: "P",
    REMOVE_REQUEST: "P",
    MARK_REQUEST_ANSWERED: "P",
    PROPOSE_RESULT: "J",
    REJECT_PROPOSED_RESULT: "P",
    RECORD_RESULT: "D",
    UNDO_RESULT: "D",
    SET_KEEP_FILES_UNTIL: "P",
    SET_LESSON: "P",
    REMOVE_LESSON: "P",
    APPROVE_WRITE_BACK: "P",
    RECORD_WRITE_BACK_SENT: "J",
    RECORD_WRITE_BACK_FAILED: "J",
  },
  [TYPES.source]: {
    SET_SOURCE: "P",
    SET_ACTIVE: "P",
    RECORD_CHECK: "J",
  },
  [TYPES.settings]: {
    SET_PERSON: "D",
    REMOVE_PERSON: "D",
    SET_VAULT_DRIVE: "D",
    APPROVE_TOPIC: "D",
    WITHDRAW_TOPIC: "P",
    KEEP_FROM_MODELS: "P",
    ALLOW_TO_MODELS: "D",
    SET_SUGGESTING: "D",
    SET_MONTHLY_LIMIT: "D",
    RECORD_SPENDING: "J",
    REPORT_MODEL_PROBLEM: "J",
    CLEAR_MODEL_PROBLEM: "J",
    RECORD_ERASURE_NEEDED: "J",
    FINISH_ERASURE_ASK: "J",
    RECORD_REMINDER: "J",
    CONFIRM_ERASURE: "D",
  },
};

const MODELS: Record<DocumentType, { actions: object }> = {
  [TYPES.company]: GrantCompany,
  [TYPES.evidence]: GrantEvidence,
  [TYPES.call]: GrantCall,
  [TYPES.application]: GrantApplication,
  [TYPES.source]: GrantSource,
  [TYPES.settings]: GrantSettings,
};

/** The actions every document has, whatever its model. */
const BASE = [
  "setName",
  "setPreferredEditor",
  "setSlug",
  "undo",
  "redo",
  "noop",
];

const asKey = (name: string) =>
  name.replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase();

const operationsOf = (type: DocumentType) =>
  Object.keys(MODELS[type].actions)
    .filter((name) => !BASE.includes(name))
    .map(asKey)
    .toSorted();

const types = Object.values(TYPES);

describe("the list of job operations", () => {
  it.each(types)("the table knows every operation of %s", (type) => {
    expect(Object.keys(WHO[type]).toSorted()).toEqual(operationsOf(type));
  });

  it.each(types)("holds only operations marked J on %s", (type) => {
    for (const operation of JOB_OPERATIONS[type]) {
      expect(WHO[type][operation], `${type} ${operation}`).toContain("J");
    }
  });

  it("covers the six document types and no other", () => {
    expect(Object.keys(JOB_OPERATIONS).toSorted()).toEqual(types.toSorted());
  });

  it("holds no base action, so a job can't undo", () => {
    const listed = Object.values(JOB_OPERATIONS).flat();
    for (const base of ["UNDO", "REDO", "SET_NAME", "NOOP", "RETRACT"]) {
      expect(listed).not.toContain(base);
    }
  });

  it("lets a job create calls and applications, and delete evidence only", () => {
    expect(JOB_CREATES).toEqual([TYPES.call, TYPES.application]);
    expect(JOB_DELETES).toEqual([TYPES.evidence]);
  });
});

describe("write", () => {
  it("runs a listed operation, signed by the server", async () => {
    const w = world().put(TYPES.source, "source", COMPANY_DRIVE);
    await write(w.ports, {
      do: "RUN",
      on: { id: "source", type: TYPES.source },
      actions: [SOURCE.recordCheck({ at: NOW, count: 3 })],
    });
    expect(w.source("source").lastGoodCount).toBe(3);
    expect(w.wrote("source")).toEqual(["RECORD_CHECK"]);
  });

  it.each(types)(
    "refuses every operation of %s that isn't on the list, before writing",
    async (type) => {
      const w = world();
      const forbidden = Object.keys(WHO[type]).filter(
        (operation) => !JOB_OPERATIONS[type].includes(operation),
      );
      expect(forbidden.length).toBeGreaterThan(0);
      for (const operation of forbidden) {
        const action = {
          id: `action-${operation}`,
          type: operation,
          input: {},
          scope: "global",
          timestampUtcMs: NOW,
        };
        await expect(
          write(w.ports, {
            do: "RUN",
            on: { id: "any", type },
            actions: [action],
          }),
        ).rejects.toBeInstanceOf(NotAJobOperation);
      }
      expect(w.written).toEqual([]);
    },
  );

  it("refuses to say a person read a call's file, though the server would sign it", async () => {
    const w = world().put(TYPES.call, "call", COMPANY_DRIVE);
    await expect(
      write(w.ports, {
        do: "RUN",
        on: { id: "call", type: TYPES.call },
        actions: [CALL.markFileRead({ fileId: "guide", at: NOW })],
      }),
    ).rejects.toThrow("A job can't run MARK_FILE_READ");
    expect(w.written).toEqual([]);
  });

  it("refuses the whole batch when one action isn't on the list", async () => {
    const w = world().put(TYPES.company, "company", COMPANY_DRIVE);
    await expect(
      write(w.ports, {
        do: "RUN",
        on: { id: "company", type: TYPES.company },
        actions: [COMPANY.finishFacts({}), COMPANY.confirmFact({ id: "f" })],
      }),
    ).rejects.toThrow("A job can't run CONFIRM_FACT");
    expect(w.written).toEqual([]);
  });

  it("refuses a document type that isn't ours, and base actions", async () => {
    const w = world();
    await expect(
      write(w.ports, {
        do: "RUN",
        on: { id: "drive", type: "powerhouse/document-drive" },
        actions: [COMPANY.finishFacts({})],
      }),
    ).rejects.toThrow("A job can't write to a powerhouse/document-drive");
    await expect(
      write(w.ports, {
        do: "RUN",
        on: { id: "settings", type: TYPES.settings },
        actions: [SETTINGS.undo()],
      }),
    ).rejects.toBeInstanceOf(NotAJobOperation);
    // A type that is a property of every object must not slip through.
    await expect(
      write(w.ports, {
        do: "RUN",
        on: { id: "x", type: "constructor" },
        actions: [],
      }),
    ).rejects.toBeInstanceOf(NotAJobOperation);
    expect(w.written).toEqual([]);
  });

  it("lets a job ban AI on an application, and set no other rule", async () => {
    const w = world().put(TYPES.application, "application", COMPANY_DRIVE);
    const on = { id: "application", type: TYPES.application };
    for (const rule of ["ALLOWED", "DISCLOSE", "NOT_STATED"] as const) {
      await expect(
        write(w.ports, {
          do: "RUN",
          on,
          actions: [APPLICATION.setAiRule({ rule })],
        }),
      ).rejects.toThrow(
        "A job can only set an application's AI rule to banned.",
      );
    }
    expect(w.written).toEqual([]);
    await write(w.ports, {
      do: "RUN",
      on,
      actions: [APPLICATION.setAiRule({ rule: "BANNED" })],
    });
    expect(w.application("application").aiRule).toBe("BANNED");
  });

  it("writes nothing for an empty list of actions", async () => {
    const w = world();
    await expect(
      write(w.ports, {
        do: "RUN",
        on: { id: "settings", type: TYPES.settings },
        actions: [],
      }),
    ).resolves.toBe("settings");
    expect(w.written).toEqual([]);
  });

  it("throws when the document refuses a listed action", async () => {
    const w = world().put(TYPES.call, "call", COMPANY_DRIVE);
    const attempt = write(w.ports, {
      do: "RUN",
      on: { id: "call", type: TYPES.call },
      actions: [CALL.requestReading({ at: NOW })],
    });
    await expect(attempt).rejects.toBeInstanceOf(WriteRejected);
    await expect(attempt).rejects.toThrow(
      "Document call refused REQUEST_READING: Add a file of the call before asking for a reading.",
    );
    await expect(attempt).rejects.toMatchObject({
      rejected: [{ type: "REQUEST_READING" }],
    });
  });

  it("creates a call or an application, and nothing else", async () => {
    const w = world();
    const id = await write(w.ports, {
      do: "CREATE",
      type: TYPES.call,
      driveId: COMPANY_DRIVE,
      name: "Open Tools Round 3",
    });
    expect(w.call(id).reading).toBe("NOT_READ");
    for (const type of [
      TYPES.settings,
      TYPES.evidence,
      "powerhouse/workflow",
    ]) {
      await expect(
        write(w.ports, {
          do: "CREATE",
          type,
          driveId: COMPANY_DRIVE,
          name: "x",
        }),
      ).rejects.toThrow(`A job can't create a ${type} document.`);
    }
    expect(w.created).toEqual([id]);
  });

  it("deletes evidence, and nothing else", async () => {
    const w = world().put(TYPES.evidence, "evidence", COMPANY_DRIVE);
    await write(w.ports, {
      do: "DELETE",
      on: { id: "evidence", type: TYPES.evidence },
    });
    await expect(
      write(w.ports, {
        do: "DELETE",
        on: { id: "settings", type: TYPES.settings },
      }),
    ).rejects.toThrow(
      "A job can't delete a grant-management/settings document.",
    );
    expect(w.removed).toEqual(["evidence"]);
  });
});

describe("a job's signature can't make a person's decision", () => {
  it("is refused by the reducers of settings and applications", async () => {
    // Even past the list, the server's signature is on no people list.
    const w = world().put(TYPES.application, "application", COMPANY_DRIVE);
    const rejected = await w.ports.writer.execute("settings", [
      SETTINGS.setVaultDrive({ vaultDriveId: "another-vault" }),
      SETTINGS.setMonthlyLimit({ eur: 9999 }),
    ]);
    expect(rejected.map((each) => each.type)).toEqual([
      "SET_VAULT_DRIVE",
      "SET_MONTHLY_LIMIT",
    ]);
    const refused = await w.ports.writer.execute("application", [
      APPLICATION.decide({ go: true, reason: "A job says so", at: NOW }),
      APPLICATION.setAiRule({ rule: "ALLOWED" }),
      APPLICATION.confirmReading({ callVersion: 0, at: DAY }),
    ]);
    expect(refused).toHaveLength(3);
    expect(w.settings("settings").vaultDriveId).not.toBe("another-vault");
    expect(w.application("application").aiRule).toBe("NOT_STATED");
  });

  it("is still stopped by the list when the server is signed in as a person who may decide", async () => {
    // The worse case: the host signs a job's actions with a decider's own
    // address. Then the reducers accept a person's operation from a job.
    const w = scene();
    w.signAs = ALICE;
    const decide = APPLICATION.decide({
      go: false,
      reason: "A job says so",
      at: NOW,
    });
    const limit = SETTINGS.setMonthlyLimit({ eur: 9999 });

    // So the list in `write` is the barrier: nothing reaches the writer.
    await expect(
      write(w.ports, {
        do: "RUN",
        on: { id: "application", type: TYPES.application },
        actions: [decide],
      }),
    ).rejects.toBeInstanceOf(NotAJobOperation);
    await expect(
      write(w.ports, {
        do: "RUN",
        on: { id: "settings", type: TYPES.settings },
        actions: [limit],
      }),
    ).rejects.toBeInstanceOf(NotAJobOperation);
    await expect(
      write(w.ports, {
        do: "RUN",
        on: { id: "application", type: TYPES.application },
        actions: [APPLICATION.setAiRule({ rule: "ALLOWED" })],
      }),
    ).rejects.toBeInstanceOf(NotAJobOperation);
    expect(w.written).toEqual([]);
    expect(w.application("application").stage).toBe("CONSIDERING");

    // Without the list, the same actions would have gone through.
    expect(await w.ports.writer.execute("application", [decide])).toEqual([]);
    expect(await w.ports.writer.execute("settings", [limit])).toEqual([]);
    expect(w.application("application").stage).toBe("NO_GO");
  });
});
