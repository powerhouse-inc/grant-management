import { describe, expect, it, vi } from "vitest";
import { TYPES } from "../documents.js";
import { cleanUp, fileUseOf } from "../jobs/clean-up.js";
import type { ApplicationState } from "../documents.js";
import type { Doc } from "../ports.js";
import { PEOPLE, ROWS, scene, submit } from "./scene.js";
import {
  APPLICATION,
  COMPANY_DRIVE,
  EVIDENCE,
  NOW,
  REF_A,
  SETTINGS,
  asAlice,
  world,
  type World,
} from "./world.js";

/** Today is 1 March 2027. Twelve months before is 1 March 2026. */
const LONG_AGO = "2025-11-03T10:00:00.000Z";
const A_YEAR_AGO_TODAY = "2026-03-01T10:00:00.000Z";
const A_YEAR_AGO_TOMORROW = "2026-03-02T10:00:00.000Z";
const RECENTLY = "2026-12-01T10:00:00.000Z";

/** A personal file, added on a day. */
function personal(w: World, id: string, addedAt = LONG_AGO): World {
  return w.put(
    TYPES.evidence,
    id,
    COMPANY_DRIVE,
    EVIDENCE.setFile({
      file: { ref: REF_A, name: "file.pdf", mimeType: "application/pdf" },
      at: addedAt,
      kind: "CV",
      confidential: true,
      personal: true,
    }),
  );
}

/** Puts the file on a row of the application. */
function use(w: World, fileId: string, applicationId = "application"): World {
  return w.act(
    applicationId,
    asAlice(
      APPLICATION.writeRow({
        rowId: ROWS.B,
        statements: [],
        evidenceIds: [fileId],
      }),
    ),
  );
}

const preparing = () => scene({ stage: "PREPARING" });
const kept = {
  deleted: [],
  erasureAsked: [],
  eraseByHand: [],
  askContractDate: [],
};

describe("Clean up deletes a personal file that is due", () => {
  it("deletes a file no application ever used, twelve months after it was added, and has it erased", async () => {
    const w = personal(world(), "cv");
    const result = await cleanUp(w.ports);
    expect(result).toEqual({
      deleted: ["cv"],
      erasureAsked: ["cv"],
      eraseByHand: [],
      askContractDate: [],
      kept: 0,
    });
    expect(w.removed).toEqual(["cv"]);
    expect(w.erased).toEqual(["cv"]);
    expect(w.entries.has("cv")).toBe(false);
    // No model takes part. The reminder written before the delete is taken back once the server confirms.
    expect(w.sent).toEqual([]);
    expect(w.written.map((each) => each.documentId)).toEqual([
      "settings",
      "settings",
    ]);
    expect(w.wrote("settings")).toEqual([
      "RECORD_ERASURE_NEEDED",
      "FINISH_ERASURE_ASK",
    ]);
    expect(w.settings("settings").pendingErasures).toEqual([]);
  });

  it("deletes on the day it is due, and not the day before", async () => {
    const w = personal(
      personal(world(), "due", A_YEAR_AGO_TODAY),
      "tomorrow",
      A_YEAR_AGO_TOMORROW,
    );
    const result = await cleanUp(w.ports);
    expect(result.deleted).toEqual(["due"]);
    expect(result.kept).toBe(1);
    expect(w.entries.has("tomorrow")).toBe(true);
  });

  it("deletes a file twelve months after the last application that used it closed", async () => {
    const w = use(personal(preparing(), "cv"), "cv").act(
      "application",
      asAlice(
        APPLICATION.decide({ go: false, reason: "Too small.", at: LONG_AGO }),
      ),
    );
    expect((await cleanUp(w.ports)).deleted).toEqual(["cv"]);
  });

  it("deletes after a win once the contract's date and the twelve months have both passed", async () => {
    const w = submit(use(personal(preparing(), "cv"), "cv")).act(
      "application",
      asAlice(
        APPLICATION.recordResult({
          funded: true,
          decidedOn: "2025-06-01T00:00:00.000Z",
          points: [],
        }),
      ),
      asAlice(
        APPLICATION.setKeepFilesUntil({ date: "2027-02-28T00:00:00.000Z" }),
      ),
    );
    expect((await cleanUp(w.ports)).deleted).toEqual(["cv"]);
  });

  it("reports a deleted file the server couldn't be asked to erase", async () => {
    const w = personal(personal(world(), "cv-1"), "cv-2");
    w.erasureFails = new Error(
      "The connection has no erasure address and key.",
    );
    const result = await cleanUp(w.ports);
    expect(result).toMatchObject({
      deleted: ["cv-1", "cv-2"],
      erasureAsked: [],
      eraseByHand: [
        { id: "cv-1", why: "No erasure connection is configured." },
        { id: "cv-2", why: "No erasure connection is configured." },
      ],
    });
    expect(w.removed).toEqual(["cv-1", "cv-2"]);
    expect(w.settings("settings").pendingErasures).toEqual(
      ["cv-1", "cv-2"].map((documentId) => ({
        documentId,
        name: "Personal file",
        deletedAt: NOW,
        why: "No erasure connection is configured.",
        asking: false,
      })),
    );
  });

  it("keeps server error details out of the admin reminder", async () => {
    const w = personal(world(), "cv");
    w.erasureFails = new Error("original.pdf");
    const result = await cleanUp(w.ports);
    expect(result.eraseByHand[0]?.why).toBe(
      "The server did not confirm the erasure request.",
    );
    expect(w.settings("settings").pendingErasures?.[0]?.why).toBe(
      "The server did not confirm the erasure request.",
    );
  });
});

/** A reminder that a job wrote before it deleted, and never finished. */
function askLeft(w: World, documentId: string): World {
  return w.act(
    "settings",
    SETTINGS.recordErasureNeeded({
      documentId,
      name: "Personal file 1",
      deletedAt: "2027-02-28T06:00:00.000Z",
      why: "The server did not confirm the erasure request.",
      asking: true,
    }),
  );
}

describe("Clean up never loses track of a file it didn't erase", () => {
  it("writes the reminder before it deletes, so a step cut off before the erasure leaves one", async () => {
    const w = personal(world(), "cv");
    // The server never answers, and the runtime cuts the step off.
    const ports = {
      ...w.ports,
      erasure: { request: () => new Promise<void>(() => {}) },
    };
    void cleanUp(ports);
    await vi.waitFor(() => expect(w.removed).toEqual(["cv"]));
    expect(w.settings("settings").pendingErasures).toEqual([
      {
        documentId: "cv",
        name: "Personal file",
        deletedAt: NOW,
        why: "The server did not confirm the erasure request.",
        asking: true,
      },
    ]);
  });

  it("keeps a file whose reminder can't be written, and goes on with the next", async () => {
    const w = personal(personal(world(), "cv-1"), "cv-2");
    let broken = false;
    const ports = {
      ...w.ports,
      writer: {
        ...w.ports.writer,
        execute: (
          id: string,
          actions: Parameters<typeof w.ports.writer.execute>[1],
        ) => {
          if (!broken && actions[0]?.type === "RECORD_ERASURE_NEEDED") {
            broken = true;
            return Promise.reject(new Error("The server is gone."));
          }
          return w.ports.writer.execute(id, actions);
        },
      },
    };
    const result = await cleanUp(ports);
    expect(result).toMatchObject({
      deleted: ["cv-2"],
      erasureAsked: ["cv-2"],
      failed: ["cv-1"],
    });
    expect(w.entries.has("cv-1")).toBe(true);
    expect(w.removed).toEqual(["cv-2"]);
    expect(w.settings("settings").pendingErasures).toEqual([]);
  });

  it("keeps a file it couldn't delete, takes its reminder back, and goes on with the next", async () => {
    const w = personal(personal(world(), "cv-1"), "cv-2");
    const ports = {
      ...w.ports,
      writer: {
        ...w.ports.writer,
        remove: (id: string) =>
          id === "cv-1"
            ? Promise.reject(new Error("The server is gone."))
            : w.ports.writer.remove(id),
      },
    };
    const result = await cleanUp(ports);
    expect(result).toMatchObject({
      deleted: ["cv-2"],
      erasureAsked: ["cv-2"],
      failed: ["cv-1"],
    });
    expect(w.entries.has("cv-1")).toBe(true);
    expect(w.erased).toEqual(["cv-2"]);
    expect(w.settings("settings").pendingErasures).toEqual([]);
  });

  it("keeps the reminder when a delete went through but its answer was lost", async () => {
    const w = personal(world(), "cv");
    const ports = {
      ...w.ports,
      writer: {
        ...w.ports.writer,
        remove: async (id: string) => {
          await w.ports.writer.remove(id);
          throw new Error("The connection was lost.");
        },
      },
    };
    const result = await cleanUp(ports);
    expect(result).toMatchObject({ deleted: [], failed: ["cv"] });
    expect(w.entries.has("cv")).toBe(false);
    expect(w.settings("settings").pendingErasures).toMatchObject([
      { documentId: "cv", asking: true },
    ]);
  });

  it("goes on with the next file when the erasure's reason can't be written", async () => {
    const w = personal(personal(world(), "cv-1"), "cv-2");
    w.erasureFails = new Error("The server answered 500.");
    let writes = 0;
    const ports = {
      ...w.ports,
      writer: {
        ...w.ports.writer,
        execute: (
          id: string,
          actions: Parameters<typeof w.ports.writer.execute>[1],
        ) =>
          // The second write is cv-1's reason.
          ++writes === 2
            ? Promise.reject(new Error("The server is gone."))
            : w.ports.writer.execute(id, actions),
      },
    };
    const result = await cleanUp(ports);
    expect(result.deleted).toEqual(["cv-1", "cv-2"]);
    expect(result.eraseByHand.map((each) => each.id)).toEqual(["cv-1", "cv-2"]);
    // cv-1 keeps the reminder written before its delete.
    expect(w.settings("settings").pendingErasures).toMatchObject([
      { documentId: "cv-1", asking: true },
      { documentId: "cv-2", asking: false },
    ]);
  });

  it("finishes what a step cut off before the delete left: deletes what is due, and drops the reminder of what stays", async () => {
    const w = askLeft(
      askLeft(personal(personal(world(), "cv"), "new", RECENTLY), "cv"),
      "new",
    );
    const result = await cleanUp(w.ports);
    expect(result).toMatchObject({
      deleted: ["cv"],
      erasureAsked: ["cv"],
      kept: 1,
    });
    expect(w.entries.has("new")).toBe(true);
    expect(w.settings("settings").pendingErasures).toEqual([]);
  });

  it("leaves an admin the reminder of a deleted file whose erasure was never confirmed", async () => {
    const w = askLeft(world(), "gone");
    await cleanUp(w.ports);
    expect(w.settings("settings").pendingErasures).toMatchObject([
      { documentId: "gone", asking: true },
    ]);
    expect(w.erased).toEqual([]);
  });

  it("can run twice in a row without asking twice", async () => {
    const w = personal(world(), "cv");
    await cleanUp(w.ports);
    expect(await cleanUp(w.ports)).toEqual({ ...kept, kept: 0 });
    expect(w.erased).toEqual(["cv"]);
    expect(w.settings("settings").pendingErasures).toEqual([]);
  });
});

describe("Clean up never deletes when anything says keep", () => {
  it("keeps a file that isn't marked personal, however old", async () => {
    const w = world().put(
      TYPES.evidence,
      "extract",
      COMPANY_DRIVE,
      EVIDENCE.setFile({
        file: { ref: REF_A, name: "extract.pdf", mimeType: "application/pdf" },
        at: LONG_AGO,
        kind: "REGISTER_EXTRACT",
        confidential: true,
        personal: false,
      }),
    );
    expect(await cleanUp(w.ports)).toEqual({ ...kept, kept: 0 });
    expect(w.removed).toEqual([]);
  });

  it("keeps a personal file that was added less than twelve months ago", async () => {
    const w = personal(world(), "cv", RECENTLY);
    expect(await cleanUp(w.ports)).toEqual({ ...kept, kept: 1 });
    expect(w.removed).toEqual([]);
    expect(w.erased).toEqual([]);
  });

  it.each(["CONSIDERING", "PREPARING", "SUBMITTED", "ANSWERING"] as const)(
    "keeps a file an open application uses, in stage %s",
    async (stage) => {
      const w = use(personal(preparing(), "cv"), "cv");
      if (stage === "CONSIDERING") {
        // The decision is taken back, so the application is considered again.
        const state = w.entries.get("application")?.document.state.global as
          ApplicationState | undefined;
        if (state) state.stage = "CONSIDERING";
      }
      if (stage === "SUBMITTED" || stage === "ANSWERING") submit(w);
      if (stage === "ANSWERING") {
        w.act(
          "application",
          asAlice(
            APPLICATION.recordRequest({
              id: "request-1",
              receivedAt: NOW,
              dueAt: "2027-03-20T00:00:00.000Z",
              timeZone: "Europe/Brussels",
              text: "Send the missing item.",
              rowIds: [ROWS.B],
            }),
          ),
        );
      }
      expect(w.application("application").stage).toBe(stage);
      expect(await cleanUp(w.ports)).toEqual({ ...kept, kept: 1 });
      expect(w.entries.has("cv")).toBe(true);
      expect(w.removed).toEqual([]);
    },
  );

  it("keeps a file while one of two applications that use it is open", async () => {
    const w = use(personal(preparing(), "cv"), "cv").act(
      "application",
      asAlice(
        APPLICATION.decide({ go: false, reason: "Too small.", at: LONG_AGO }),
      ),
    );
    w.put(
      TYPES.application,
      "second",
      "drive-other",
      APPLICATION.setCall({
        callId: "call",
        companyId: "company",
        role: "ALONE",
        people: PEOPLE,
      }),
      APPLICATION.syncCall({
        callVersion: 1,
        requirements: [
          {
            id: "r2",
            rowId: ROWS.B,
            mandatory: true,
            gone: false,
            changedIn: 1,
          },
        ],
        conditions: [],
      }),
      asAlice(APPLICATION.confirmReading({ callVersion: 1, at: NOW })),
      asAlice(APPLICATION.decide({ go: true, reason: "Yes.", at: NOW })),
    );
    use(w, "cv", "second");
    // The second application lives in another drive, and still counts.
    expect(await cleanUp(w.ports)).toEqual({ ...kept, kept: 1 });
    expect(w.removed).toEqual([]);
  });

  it("keeps a file for twelve months after its application closed", async () => {
    const w = use(personal(preparing(), "cv"), "cv").act(
      "application",
      asAlice(
        APPLICATION.decide({ go: false, reason: "Too small.", at: RECENTLY }),
      ),
    );
    expect(await cleanUp(w.ports)).toEqual({ ...kept, kept: 1 });
    expect(w.removed).toEqual([]);
  });

  it("keeps a file after a win and asks for the contract's date", async () => {
    const w = submit(use(personal(preparing(), "cv"), "cv")).act(
      "application",
      asAlice(
        APPLICATION.recordResult({
          funded: true,
          decidedOn: "2025-06-01T00:00:00.000Z",
          points: [],
        }),
      ),
    );
    expect(await cleanUp(w.ports)).toEqual({
      ...kept,
      askContractDate: ["application"],
      kept: 1,
    });
    expect(w.removed).toEqual([]);
    expect(w.erased).toEqual([]);
  });

  it("keeps a file after a win until the contract's date has passed", async () => {
    const w = submit(use(personal(preparing(), "cv"), "cv")).act(
      "application",
      asAlice(
        APPLICATION.recordResult({
          funded: true,
          decidedOn: "2025-06-01T00:00:00.000Z",
          points: [],
        }),
      ),
      asAlice(
        APPLICATION.setKeepFilesUntil({ date: "2030-01-01T00:00:00.000Z" }),
      ),
    );
    expect(await cleanUp(w.ports)).toEqual({ ...kept, kept: 1 });
    expect(w.removed).toEqual([]);
  });

  it("counts every way an application can point at a file", async () => {
    // Listed in a package only.
    const inPackage = personal(preparing(), "cv").act(
      "application",
      asAlice(
        APPLICATION.addPackage({
          id: "pkg",
          purpose: "REVIEW",
          file: { ref: REF_A, name: "p.zip", mimeType: "application/zip" },
          personalFileIds: ["cv"],
          builtAt: NOW,
          callVersion: 1,
        }),
      ),
    );
    expect((await cleanUp(inPackage.ports)).deleted).toEqual([]);

    // Cited by a statement only.
    const cited = personal(preparing(), "cv").act(
      "application",
      asAlice(
        APPLICATION.writeRow({
          rowId: ROWS.A,
          statements: [
            {
              id: "s1",
              text: "Our lead engineer has ten years of practice.",
              sources: [{ kind: "EVIDENCE", documentId: "cv", seenAt: NOW }],
            },
          ],
          evidenceIds: [],
        }),
      ),
    );
    expect((await cleanUp(cited.ports)).deleted).toEqual([]);

    // Cited by a judgement only.
    const judged = personal(preparing(), "cv").act(
      "application",
      asAlice(
        APPLICATION.judgeCondition({
          id: "j1",
          conditionId: "c3",
          outcome: "MET",
          why: "The CV shows it.",
          sources: [{ kind: "EVIDENCE", documentId: "cv", seenAt: NOW }],
        }),
      ),
    );
    expect((await cleanUp(judged.ports)).deleted).toEqual([]);

    // The funder's letter of a decision without a contract date.
    const letter = submit(personal(preparing(), "cv")).act(
      "application",
      asAlice(
        APPLICATION.recordResult({
          funded: true,
          decidedOn: "2025-06-01T00:00:00.000Z",
          points: [],
          letterId: "cv",
        }),
      ),
    );
    expect(await cleanUp(letter.ports)).toMatchObject({
      deleted: [],
      askContractDate: ["application"],
    });
  });

  it("keeps a personal file with no day it was added and no use", async () => {
    const w = world().put(
      TYPES.evidence,
      "empty",
      COMPANY_DRIVE,
      EVIDENCE.setPrivacy({ kind: "CV", confidential: true, personal: true }),
    );
    expect(await cleanUp(w.ports)).toEqual({ ...kept, kept: 1 });
    expect(w.removed).toEqual([]);
  });

  it("goes by its uses when a used file has no day it was added", async () => {
    const w = scene({ stage: "PREPARING" }).put(
      TYPES.evidence,
      "empty",
      COMPANY_DRIVE,
      EVIDENCE.setPrivacy({ kind: "CV", confidential: true, personal: true }),
    );
    use(w, "empty");
    expect(await cleanUp(w.ports)).toEqual({ ...kept, kept: 1 });
  });

  it("keeps a file that stopped being personal a moment ago, or is gone", async () => {
    const w = personal(personal(world(), "cv-1"), "cv-2");
    const get = (id: string) => w.ports.documents.get(id);
    const ports = {
      ...w.ports,
      documents: {
        ...w.ports.documents,
        get: async (id: string) => {
          if (id === "cv-2") return null;
          const found = await get(id);
          return found === null || id !== "cv-1"
            ? found
            : {
                ...found,
                state: { ...(found.state as object), personal: false },
              };
        },
      },
    };
    expect(await cleanUp(ports)).toEqual({ ...kept, kept: 0 });
    expect(w.removed).toEqual([]);
  });

  it("deletes nothing but evidence", async () => {
    const w = personal(use(personal(preparing(), "used"), "used"), "old");
    await cleanUp(w.ports);
    expect(w.removed).toEqual(["old"]);
    expect([...w.entries.keys()]).toEqual(
      expect.arrayContaining([
        "settings",
        "company",
        "call",
        "application",
        "used",
      ]),
    );
  });
});

describe("how an application uses a file", () => {
  const doc = (state: Partial<ApplicationState>) =>
    ({ id: "a", state }) as Doc<ApplicationState>;

  it("counts as open whenever anything says so", () => {
    expect(
      fileUseOf(doc({ stage: "PREPARING", closedOn: LONG_AGO })),
    ).toMatchObject({
      closedOn: null,
    });
    // Closed by its stage, but with no day it closed: kept as if open.
    expect(fileUseOf(doc({ stage: "NO_GO", closedOn: null }))).toMatchObject({
      closedOn: null,
      funded: false,
      keepFilesUntil: null,
    });
    expect(
      fileUseOf(
        doc({
          stage: "DECIDED",
          closedOn: LONG_AGO,
          keepFilesUntil: NOW,
          result: { funded: true } as ApplicationState["result"],
        }),
      ),
    ).toEqual({
      applicationId: "a",
      closedOn: LONG_AGO,
      funded: true,
      keepFilesUntil: NOW,
    });
  });
});
