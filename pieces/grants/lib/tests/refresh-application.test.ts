import { GrantEvidence } from "document-models/grant-evidence";
import { describe, expect, it } from "vitest";
import { TYPES } from "../documents.js";
import {
  REFRESH_WRITES,
  refreshApplication,
} from "../jobs/refresh-application.js";
import { WORKFLOWS } from "../workflows.js";
import { JOB_OPERATIONS } from "../write.js";
import { CUT_OFF, ROWS, rowOf, scene } from "./scene.js";
import {
  APPLICATION,
  CALL,
  COMPANY,
  NOW,
  OPEN,
  PRIVATE,
  SETTINGS,
  asAlice,
  world,
} from "./world.js";

/** A ban the funder's own words prove, as a reading writes it. */
const PROVEN_BAN = CALL.setCallAiRule({
  rule: "BANNED",
  source: { fileId: "f1", page: 1, words: "Applicants must be registered" },
});

const judgementOf = (w: ReturnType<typeof scene>, conditionId: string) =>
  w
    .application("application")
    .judgements.find((each) => each.conditionId === conditionId);

describe("Refresh application", () => {
  it("does nothing for an application that isn't there", async () => {
    const w = world();
    expect(await refreshApplication(w.ports, "nothing")).toMatchObject({
      skipped: "NO_APPLICATION",
    });
    expect(w.written).toEqual([]);
  });

  it("closes the request when the application has no call yet", async () => {
    const w = world().put(TYPES.application, "application", "drive-company");
    expect(await refreshApplication(w.ports, "application")).toMatchObject({
      skipped: "NO_CALL",
    });
    expect(w.written).toEqual([]);
  });

  it("gives the application its rows and the judgements code can make", async () => {
    const w = scene({ callRule: "NOT_STATED" }).reply({ judgements: [] });
    const result = await refreshApplication(w.ports, "application");
    expect(result).toMatchObject({
      banned: false,
      synced: true,
      judgedByCode: 2,
      findings: null,
    });
    const state = w.application("application");
    expect(state.callVersion).toBe(w.call("call").version);
    expect(state.rows.map((row) => row.askedById)).toEqual([
      "r1",
      "r2",
      "r3",
      "r4",
    ]);
    expect(judgementOf(w, "c1")).toMatchObject({
      outcome: "MET",
      madeBy: "CODE",
      why: "The company's COUNTRY is SI. The call asks for one of: SI, AT.",
    });
    // The condition's own words and the fact both back the judgement.
    expect(judgementOf(w, "c1")?.sources.map((each) => each.kind)).toEqual([
      "CALL",
      "PERSON",
    ]);
    expect(judgementOf(w, "c2")).toMatchObject({
      outcome: "TO_DECLARE",
      madeBy: "CODE",
    });
  });

  it("judges a failed condition and a missing fact by code", async () => {
    const failing = scene({ country: "DE", callRule: "BANNED" });
    await refreshApplication(failing.ports, "application");
    expect(judgementOf(failing, "c1")).toMatchObject({ outcome: "NOT_MET" });

    const unknown = scene({ country: null, callRule: "BANNED" });
    await refreshApplication(unknown.ports, "application");
    expect(judgementOf(unknown, "c1")).toMatchObject({
      outcome: "NOT_KNOWN",
      why: "The company has no fact for COUNTRY.",
    });
  });

  it("judges again by code when the fact changes, and leaves a person's judgement alone", async () => {
    const w = scene({ country: "DE", callRule: "BANNED" });
    await refreshApplication(w.ports, "application");
    const first = judgementOf(w, "c1");
    w.act(
      "company",
      COMPANY.setFact({
        id: "company-country",
        key: "COUNTRY",
        value: "AT",
        source: { kind: "PERSON", seenAt: NOW },
      }),
    );
    await refreshApplication(w.ports, "application");
    expect(judgementOf(w, "c1")).toMatchObject({
      id: first?.id,
      outcome: "MET",
    });

    w.act(
      "application",
      asAlice(
        APPLICATION.judgeCondition({
          id: "by-alice",
          conditionId: "c1",
          outcome: "NOT_MET",
          why: "The branch is not the applicant.",
          sources: [{ kind: "PERSON", seenAt: NOW }],
        }),
      ),
    );
    const before = w.written.length;
    await refreshApplication(w.ports, "application");
    expect(judgementOf(w, "c1")).toMatchObject({
      id: "by-alice",
      madeBy: "PERSON",
      outcome: "NOT_MET",
    });
    expect(w.written.slice(before)).toEqual([]);
  });

  it("writes nothing the second time when nothing changed", async () => {
    const w = scene({ callRule: "BANNED" });
    await refreshApplication(w.ports, "application");
    const before = w.written.length;
    const again = await refreshApplication(w.ports, "application");
    expect(again).toMatchObject({ synced: false, judgedByCode: 0 });
    expect(w.written.slice(before)).toEqual([]);
  });

  it("closes a person's request, and only then", async () => {
    const w = scene({ callRule: "BANNED" });
    await refreshApplication(w.ports, "application");
    expect(w.wrote("application")).not.toContain("FINISH_REFRESH");
    w.act("application", asAlice(APPLICATION.requestRefresh({ at: NOW })));
    await refreshApplication(w.ports, "application");
    expect(w.wrote("application").at(-1)).toBe("FINISH_REFRESH");
    expect(w.application("application").refreshAskedAt).toBeNull();
  });

  it("follows the call's deadline, and moves the default day to decide with it", async () => {
    const w = scene({ callRule: "BANNED" });
    await refreshApplication(w.ports, "application");
    w.act(
      "call",
      CALL.setCallDate({
        id: "d1",
        kind: "CUT_OFF",
        at: "2027-07-01T00:00:00.000Z",
        timeKnown: false,
        timeZone: CUT_OFF.timeZone,
        gone: false,
      }),
    );
    const result = await refreshApplication(w.ports, "application");
    expect(result.synced).toBe(true);
    expect(w.application("application")).toMatchObject({
      cutOff: { dateId: "d1", at: "2027-07-01T00:00:00.000Z" },
      decideBy: "2027-06-10T00:00:00.000Z",
    });
  });

  it("leaves a request made while it runs open, for the next run", async () => {
    const w = scene({ callRule: "DISCLOSE" });
    const later = "2027-03-01T06:05:00.000Z";
    w.act("application", asAlice(APPLICATION.requestRefresh({ at: NOW })));
    w.reply(() => {
      // While the model judges, the person adds a fact and asks again.
      w.act("application", asAlice(APPLICATION.requestRefresh({ at: later })));
      return JSON.stringify({
        judgements: [
          { condition: "c1", outcome: "NOT_KNOWN", why: "No letter." },
        ],
      });
    });
    await refreshApplication(w.ports, "application");
    expect(w.application("application").refreshAskedAt).toBe(later);
    // The queued run finds the condition asked about on the same material.
    await refreshApplication(w.ports, "application");
    expect(w.application("application").refreshAskedAt).toBeNull();
  });

  it("leaves a closed application alone, whose request closed with it", async () => {
    // A no-go ends the request itself, so the refresh has nothing to close.
    const noGo = scene({ callRule: "ALLOWED" });
    noGo.act(
      "application",
      asAlice(APPLICATION.requestRefresh({ at: NOW })),
      asAlice(APPLICATION.decide({ go: false, reason: "Too small.", at: NOW })),
    );
    expect(noGo.application("application").refreshAskedAt).toBeNull();
    expect(await refreshApplication(noGo.ports, "application")).toMatchObject({
      skipped: "CLOSED",
    });
    expect(noGo.written).toEqual([]);
    expect(noGo.sent).toEqual([]);
  });
});

describe("Refresh application and the funder's ban", () => {
  it("copies the ban, removes what a model wrote, and asks no model", async () => {
    const w = scene({
      stage: "PREPARING",
      applicationRule: "ALLOWED",
      callRule: "ALLOWED",
    });
    w.act(
      "application",
      APPLICATION.draftRow({
        rowId: ROWS.A,
        statements: [
          {
            id: "s1",
            text: "A model wrote this.",
            sources: [{ kind: "PERSON", seenAt: NOW }],
          },
        ],
        evidenceIds: [],
      }),
    ).act("call", PROVEN_BAN);

    const result = await refreshApplication(w.ports, "application");
    expect(result).toMatchObject({ banned: true, judgedByModel: 0 });
    expect(w.wrote("application")[0]).toBe("SET_AI_RULE");
    expect(w.application("application").aiRule).toBe("BANNED");
    expect(rowOf(w, ROWS.A).statements).toEqual([]);
    expect(w.sent).toEqual([]);
  });

  it("looks at the ban on every refresh, so a decider's later 'allowed' doesn't last", async () => {
    const w = scene({ stage: "PREPARING", callRule: "BANNED" });
    w.act("call", PROVEN_BAN);
    await refreshApplication(w.ports, "application");
    expect(w.application("application").aiRule).toBe("BANNED");

    // Held already: nothing is written a second time.
    const before = w.written.length;
    await refreshApplication(w.ports, "application");
    expect(
      w.written.slice(before).map((each) => each.action.type),
    ).not.toContain("SET_AI_RULE");

    w.act("application", asAlice(APPLICATION.setAiRule({ rule: "ALLOWED" })));
    await refreshApplication(w.ports, "application");
    expect(w.application("application").aiRule).toBe("BANNED");
    expect(w.sent).toEqual([]);
  });

  it("copies no ban that no words prove, and keeps what a person confirmed", async () => {
    const w = scene({
      stage: "PREPARING",
      applicationRule: "ALLOWED",
      callRule: "ALLOWED",
    });
    w.act(
      "application",
      APPLICATION.draftRow({
        rowId: ROWS.A,
        statements: [
          {
            id: "s1",
            text: "We install a 2 MWh battery.",
            sources: [{ kind: "PERSON", seenAt: NOW }],
          },
        ],
        evidenceIds: [],
      }),
      asAlice(
        APPLICATION.writeRow({
          rowId: ROWS.A,
          statements: [
            {
              id: "s1",
              text: "We install a 2 MWh battery at Kranj.",
              sources: [{ kind: "PERSON", seenAt: NOW }],
            },
          ],
          evidenceIds: [],
        }),
      ),
      asAlice(APPLICATION.confirmRow({ rowId: ROWS.A })),
    );
    // A reading that says banned without a quote on any page: a model's guess.
    w.act("call", CALL.setCallAiRule({ rule: "BANNED" }));
    const result = await refreshApplication(w.ports, "application");
    expect(result).toMatchObject({ banned: false, judgedByModel: 0 });
    expect(w.application("application").aiRule).toBe("ALLOWED");
    expect(w.wrote("application")).not.toContain("SET_AI_RULE");
    expect(rowOf(w, ROWS.A)).toMatchObject({
      state: "CONFIRMED",
      statements: [{ id: "s1", text: "We install a 2 MWh battery at Kranj." }],
    });
    // No model is asked, and the checks block the final package while AI text is left.
    expect(w.sent).toEqual([]);
    expect(
      w
        .application("application")
        .findings.filter((each) => each.check === "ai.banned-text"),
    ).toMatchObject([{ blocks: true, rowId: ROWS.A }]);

    // A ban the funder's words prove is copied; the person's edited words stay.
    w.act("call", PROVEN_BAN);
    expect(await refreshApplication(w.ports, "application")).toMatchObject({
      banned: true,
    });
    expect(w.application("application").aiRule).toBe("BANNED");
    expect(rowOf(w, ROWS.A).statements).toMatchObject([{ id: "s1" }]);
  });

  it("copies a ban a person set on the call", async () => {
    const w = scene({ stage: "PREPARING", applicationRule: "ALLOWED" });
    w.act("call", CALL.correctDetails({ aiRule: { rule: "BANNED" } }));
    expect(await refreshApplication(w.ports, "application")).toMatchObject({
      banned: true,
    });
    expect(w.application("application").aiRule).toBe("BANNED");
  });

  it("proposes no model judgement while the call's rule isn't known", async () => {
    const w = scene({ callRule: null });
    const result = await refreshApplication(w.ports, "application");
    expect(result).toMatchObject({ judgedByModel: 0, stopped: "AI_RULE" });
    expect(w.sent).toEqual([]);
  });

  it("proposes no model judgement when the application itself bans AI", async () => {
    const w = scene({ callRule: "ALLOWED" });
    w.act("application", APPLICATION.setAiRule({ rule: "BANNED" }));
    const result = await refreshApplication(w.ports, "application");
    expect(result.judgedByModel).toBe(0);
    expect(w.sent).toEqual([]);
    expect(
      w.application("application").judgements.map((each) => each.madeBy),
    ).toEqual(["CODE", "CODE"]);
  });

  it("asks no model when only code may run", async () => {
    const w = scene({ callRule: "ALLOWED" });
    const result = await refreshApplication(w.ports, "application", {
      byCode: true,
    });
    expect(result).toMatchObject({ judgedByCode: 2, judgedByModel: 0 });
    expect(w.sent).toEqual([]);
  });
});

describe("Refresh application, where a model may judge", () => {
  const SUPPORT = "The site at Koper supports the pilot of Northwind Storage.";

  it("has a model judge only the conditions nobody judged, with words that are on the page", async () => {
    const w = scene({ callRule: "DISCLOSE" })
      .file("letter", { ...OPEN, kind: "LETTER" }, [SUPPORT])
      .reply({
        judgements: [
          {
            condition: "c1",
            outcome: "MET",
            why: "Proven.",
            from: "evidence:letter",
            page: 1,
            words: "supports the pilot",
          },
          {
            condition: "c9",
            outcome: "MET",
            why: "No such condition.",
            from: "evidence:letter",
            page: 1,
            words: "supports the pilot",
          },
        ],
      });
    const result = await refreshApplication(w.ports, "application");
    expect(result).toMatchObject({ judgedByCode: 2, judgedByModel: 1 });
    // Only condition 3 had no judgement, and the model knows it as c1.
    expect(w.sent).toHaveLength(1);
    expect(w.sent[0].user).toContain("c1: [3] Applicants show a letter");
    expect(w.sent[0].user).not.toContain("registered in Slovenia or Austria");
    expect(judgementOf(w, "c3")).toMatchObject({
      outcome: "MET",
      madeBy: "MODEL",
      sources: [
        {
          kind: "EVIDENCE",
          documentId: "letter",
          page: 1,
          quote: "supports the pilot",
        },
      ],
    });
    expect(w.application("application").aiUses).toMatchObject([
      { purpose: "JUDGE", model: "main-model-1" },
    ]);
    expect(w.wrote("settings")).toEqual(["RECORD_SPENDING"]);
  });

  it("asks the model again about a condition it could only call not known, once something changed", async () => {
    const w = scene({ callRule: "DISCLOSE" }).reply(
      {
        judgements: [
          { condition: "c1", outcome: "NOT_KNOWN", why: "No letter yet." },
        ],
      },
      {
        judgements: [
          {
            condition: "c1",
            outcome: "MET",
            why: "Proven.",
            from: "evidence:letter",
            page: 1,
            words: "supports the pilot",
          },
        ],
      },
    );
    await refreshApplication(w.ports, "application");
    expect(judgementOf(w, "c3")).toMatchObject({
      outcome: "NOT_KNOWN",
      madeBy: "MODEL",
    });
    // Nothing changed: the same call and the same material, so no model is asked.
    const again = await refreshApplication(w.ports, "application");
    expect(again).toMatchObject({ judgedByModel: 0 });
    expect(again).not.toHaveProperty("stopped");
    expect(w.sent).toHaveLength(1);
    // A later refresh, after a file came, settles it.
    w.file("letter", { ...OPEN, kind: "LETTER" }, [SUPPORT]);
    await refreshApplication(w.ports, "application");
    expect(w.sent).toHaveLength(2);
    expect(w.sent[1].user).toContain("c1: [3] Applicants show a letter");
    expect(judgementOf(w, "c3")).toMatchObject({
      outcome: "MET",
      madeBy: "MODEL",
    });
  });

  it("judges no condition the call dropped, and asks no model when none is left", async () => {
    const w = scene({ callRule: "DISCLOSE" });
    w.act("call", asAlice(CALL.correctItem({ id: "c3", gone: true })));
    const result = await refreshApplication(w.ports, "application");
    expect(result).toMatchObject({ judgedByCode: 2, judgedByModel: 0 });
    expect(result).not.toHaveProperty("stopped");
    expect(judgementOf(w, "c3")).toBeUndefined();
    expect(w.sent).toHaveLength(0);
  });

  it("turns a judgement without proof on the page into not known", async () => {
    const w = scene({ callRule: "ALLOWED" })
      .file("letter", { ...OPEN, kind: "LETTER" }, [SUPPORT])
      .reply({
        judgements: [
          {
            condition: "c1",
            outcome: "MET",
            why: "It says so.",
            from: "evidence:letter",
            page: 1,
            words: "words that are nowhere",
          },
        ],
      });
    await refreshApplication(w.ports, "application");
    expect(judgementOf(w, "c3")).toMatchObject({
      outcome: "NOT_KNOWN",
      madeBy: "MODEL",
      why: "No words from a source were given that prove it.",
      sources: [],
    });
  });

  it("doesn't take the condition's own text as proof, and rests a judgement on a fact's own source", async () => {
    const w = scene({ callRule: "ALLOWED" }).reply((request) => {
      const fact =
        /key=(fact:[^ ]+) page=1 label="A fact about the company">>\nCOUNTRY/.exec(
          request.user,
        )?.[1];
      return JSON.stringify({
        judgements: [
          {
            condition: "c1",
            outcome: "NOT_MET",
            why: "From a fact.",
            from: fact,
            page: 1,
            words: "COUNTRY: SI",
          },
        ],
      });
    });
    await refreshApplication(w.ports, "application");
    expect(judgementOf(w, "c3")).toMatchObject({
      outcome: "NOT_MET",
      sources: [{ kind: "PERSON" }],
    });

    const own = scene({ callRule: "ALLOWED" }).reply({
      judgements: [
        {
          condition: "c1",
          outcome: "MET",
          why: "The condition says so.",
          from: "conditions",
          page: 1,
          words: "letter of support",
        },
        { condition: "c1", outcome: "TO_DECLARE", why: "Twice." },
        null,
      ],
    });
    await refreshApplication(own.ports, "application");
    expect(judgementOf(own, "c3")).toMatchObject({ outcome: "NOT_KNOWN" });
  });

  it("keeps a declaration and a not-known judgement without a source", async () => {
    const w = scene({ callRule: "ALLOWED" }).reply({
      judgements: [
        {
          condition: "c1",
          outcome: "TO_DECLARE",
          why: "Only the signer knows.",
          from: "evidence:nothing",
          words: "ignored",
        },
      ],
    });
    await refreshApplication(w.ports, "application");
    expect(judgementOf(w, "c3")).toMatchObject({
      outcome: "TO_DECLARE",
      sources: [],
    });
  });

  it("stops at the spending limit, and when the answer has no shape", async () => {
    const limit = scene({ callRule: "ALLOWED" });
    await limit.ports.writer.execute("settings", [
      SETTINGS.recordSpending({ month: "2027-03", eur: 100 }),
    ]);
    expect(await refreshApplication(limit.ports, "application")).toMatchObject({
      judgedByModel: 0,
      stopped: "SPENDING_LIMIT",
    });
    expect(limit.sent).toEqual([]);

    const bad = scene({ callRule: "ALLOWED" }).reply("no json");
    expect(await refreshApplication(bad.ports, "application")).toMatchObject({
      judgedByModel: 0,
      stopped: "BAD_ANSWER",
    });

    const empty = scene({ callRule: "ALLOWED" }).reply({ judgements: [] });
    expect(await refreshApplication(empty.ports, "application")).toMatchObject({
      judgedByModel: 0,
    });
  });

  it("sends no private file, no unapproved note and no fact read from a private file", async () => {
    const w = scene({ callRule: "ALLOWED" })
      .file("letter", { ...OPEN, kind: "LETTER" }, ["An open letter."])
      .reply({ judgements: [] });
    for (const [name, labels] of PRIVATE) {
      w.file(name, labels, [`SECRET of ${name}`]);
    }
    w.act(
      "settings",
      asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })),
      asAlice(SETTINGS.approveTopic({ topic: "product" })),
      asAlice(
        SETTINGS.keepFromModels({ id: "k1", documentId: "kept", at: NOW }),
      ),
    )
      .file("kept", OPEN, ["SECRET of a kept file"])
      .act(
        "company",
        COMPANY.setFact({
          id: "from-cv",
          key: "ADDRESS",
          value: "SECRET street 7",
          source: { kind: "EVIDENCE", documentId: "a CV", seenAt: NOW },
        }),
        COMPANY.setFact({
          id: "from-note",
          key: "LEGAL_FORM",
          value: "SECRET form",
          source: { kind: "VAULT", documentId: "n-private", seenAt: NOW },
        }),
        COMPANY.setFact({
          id: "from-gone",
          key: "OTHER",
          label: "Owner",
          value: "SECRET owner",
          source: { kind: "VAULT", documentId: "n-gone", seenAt: NOW },
        }),
        COMPANY.setFact({
          id: "from-open-note",
          key: "REGION",
          value: "Coast",
          source: { kind: "VAULT", documentId: "n-open", seenAt: NOW },
        }),
      );
    w.notes = [
      {
        id: "n-open",
        title: "Open",
        topics: ["product"],
        text: "An open note.",
      },
      {
        id: "n-private",
        title: "Private",
        topics: ["salaries"],
        text: "SECRET of a private note",
      },
    ];
    await refreshApplication(w.ports, "application");
    expect(w.sent).toHaveLength(1);
    const text = w.sentText();
    expect(text).not.toContain("SECRET");
    expect(text).toContain("An open letter.");
    expect(text).toContain("An open note.");
    expect(text).toContain("REGION: Coast");
    for (const [name] of PRIVATE) expect(w.pagesRead).not.toContain(`${name}|`);
    expect(w.pagesRead).not.toContain("kept|");
  });

  it("gives up the model's judgements when a ban arrives while it thinks", async () => {
    const w = scene({ callRule: "ALLOWED" }).reply(() => {
      w.act("application", APPLICATION.setAiRule({ rule: "BANNED" }));
      return JSON.stringify({
        judgements: [
          { condition: "c1", outcome: "TO_DECLARE", why: "The signer knows." },
        ],
      });
    });
    expect(await refreshApplication(w.ports, "application")).toMatchObject({
      judgedByModel: 0,
      stopped: "AI_RULE",
    });
    expect(judgementOf(w, "c3")).toBeUndefined();
  });
});

describe("Refresh application runs the coded checks", () => {
  it("records what code finds while the application is prepared, with ids that stay", async () => {
    const w = scene({ stage: "PREPARING", callRule: "BANNED" });
    const result = await refreshApplication(w.ports, "application");
    const { findings, checkedAt } = w.application("application");
    expect(result.findings).toBe(findings.length);
    expect(findings.length).toBeGreaterThan(0);
    expect(checkedAt).toBe(NOW);
    expect(findings.every((each) => each.from === "CODE")).toBe(true);

    // Dismissed once, a fault stays dismissed after the next run.
    const open = findings.find((each) => !each.blocks) ?? findings[0];
    const ids = findings.map((each) => each.id);
    expect(new Set(ids).size).toBe(ids.length);
    w.act("application", asAlice(APPLICATION.requestRefresh({ at: NOW })));
    const before = w.written.length;
    await refreshApplication(w.ports, "application");
    expect(
      w.application("application").findings.map((each) => each.id),
    ).toEqual(ids);
    // Nothing changed, so the checks weren't stored again.
    expect(w.written.slice(before).map((each) => each.action.type)).toEqual([
      "FINISH_REFRESH",
    ]);
    expect(open.id).toBe("code-row.missing-row-a-964d58ed");
  });

  it("never names a personal file, not even by its extension", async () => {
    const w = scene({ stage: "PREPARING", callRule: "BANNED" }).file(
      "cv",
      { kind: "CV", confidential: true, personal: true },
      ["A CV."],
    );
    w.act(
      "cv",
      asAlice(
        GrantEvidence.actions.setDetails({
          validUntil: "2027-01-01T00:00:00.000Z",
        }),
      ),
    );
    w.act(
      "application",
      asAlice(
        APPLICATION.writeRow({
          rowId: ROWS.B,
          statements: [],
          evidenceIds: ["cv", "missing"],
        }),
      ),
    );
    await refreshApplication(w.ports, "application");
    const findings = w.application("application").findings;
    const text = JSON.stringify(findings);
    expect(text).not.toContain("cv.pdf");
    expect(text).not.toContain("A personal file.");
    expect(findings.map((each) => each.text)).toContain(
      "A personal file expires on 2027-01-01, before the deadline on 2027-06-10.",
    );
  });
});

describe("a refresh can't start another", () => {
  it("writes only operations that start no workflow", () => {
    const starts = new Set(
      WORKFLOWS.filter((each) => each.trigger.name === "document-event").map(
        (each) =>
          `${String(each.trigger.config.documentType)}|${String(each.trigger.config.actionType)}`,
      ),
    );
    for (const [type, operations] of Object.entries(REFRESH_WRITES)) {
      for (const operation of operations) {
        expect(starts.has(`${type}|${operation}`), operation).toBe(false);
        expect(JOB_OPERATIONS[type as keyof typeof JOB_OPERATIONS]).toContain(
          operation,
        );
      }
    }
  });

  it("writes nothing that isn't on its own list", async () => {
    const w = scene({ stage: "PREPARING", callRule: "ALLOWED" }).reply({
      judgements: [],
    });
    w.act("application", asAlice(APPLICATION.requestRefresh({ at: NOW })));
    await refreshApplication(w.ports, "application");
    for (const each of w.written) {
      expect(
        (REFRESH_WRITES as Record<string, readonly string[]>)[each.type],
      ).toContain(each.action.type);
    }
    expect(w.refreshed).toEqual([]);
  });
});

describe("Refresh application says in words what code tested", () => {
  const source = { fileId: "f1", page: 1, words: "Applicants" };
  const person = { kind: "PERSON" as const, seenAt: NOW };
  const condition = (
    id: string,
    test: { fact: string; op: string; values: string[]; year?: number },
  ) =>
    CALL.addItem({
      condition: {
        id,
        number: id,
        text: `Condition ${id}.`,
        appliesTo: "EVERYONE",
        checkedBy: "REGISTER",
        test,
        source,
      },
    } as Parameters<typeof CALL.addItem>[0]);

  it("names the fact, its year and what the call asks for, for each kind of test", async () => {
    const w = scene({ callRule: "BANNED" });
    w.act(
      "call",
      condition("n1", { fact: "COUNTRY", op: "NONE_OF", values: ["DE", "FR"] }),
      condition("n2", {
        fact: "EMPLOYEES",
        op: "AT_LEAST",
        values: ["10"],
        year: 2026,
      }),
      condition("n3", {
        fact: "EMPLOYEES",
        op: "AT_MOST",
        values: ["10"],
        year: 2026,
      }),
      condition("n4", {
        fact: "EMPLOYEES",
        op: "BETWEEN",
        values: ["5", "250"],
        year: 2026,
      }),
      condition("n5", {
        fact: "EARLIER_AWARD",
        op: "NONE_OF",
        values: ["Energy Pilots"],
      }),
      condition("n6", {
        fact: "EARLIER_AWARD",
        op: "ONE_OF",
        values: ["Harbour Fund"],
      }),
      condition("n7", {
        fact: "TURNOVER",
        op: "AT_LEAST",
        values: ["1000"],
        year: 2026,
      }),
    ).act(
      "company",
      COMPANY.setFact({
        id: "staff",
        key: "EMPLOYEES",
        value: "12",
        year: 2026,
        source: person,
      }),
      COMPANY.setAward({
        id: "a1",
        programme: "Energy Pilots",
        project: "Harbour battery",
        awardedOn: "2025-05-01T00:00:00.000Z",
        source: person,
      }),
    );
    await refreshApplication(w.ports, "application");
    const said = (id: string) => {
      const found = judgementOf(w, id);
      return [found?.outcome, found?.why];
    };
    expect(said("n1")).toEqual([
      "MET",
      "The company's COUNTRY is SI. The call asks for none of: DE, FR.",
    ]);
    expect(said("n2")).toEqual([
      "MET",
      "The company's EMPLOYEES for 2026 is 12. The call asks for at least 10.",
    ]);
    expect(said("n3")).toEqual([
      "NOT_MET",
      "The company's EMPLOYEES for 2026 is 12. The call asks for at most 10.",
    ]);
    expect(said("n4")).toEqual([
      "MET",
      "The company's EMPLOYEES for 2026 is 12. The call asks for from 5 to 250.",
    ]);
    expect(said("n5")).toEqual([
      "NOT_MET",
      "The company has an award from Energy Pilots. The call asks for none of: Energy Pilots.",
    ]);
    expect(said("n6")).toEqual([
      "NOT_MET",
      "The company has no such award. The call asks for one of: Harbour Fund.",
    ]);
    expect(said("n7")).toEqual([
      "NOT_KNOWN",
      "The company has no fact for TURNOVER for 2026.",
    ]);
    // A judgement by code rests on the call's words, and on the fact when there is one.
    expect(judgementOf(w, "n2")?.sources.map((each) => each.kind)).toEqual([
      "CALL",
      "PERSON",
    ]);
    expect(w.sent).toEqual([]);
  });

  it("says when two facts disagree", async () => {
    const w = scene({ callRule: "BANNED" });
    w.act(
      "company",
      COMPANY.setFact({
        id: "country-2",
        key: "COUNTRY",
        value: "AT",
        source: { kind: "EVIDENCE", documentId: "extract", seenAt: NOW },
      }),
    );
    await refreshApplication(w.ports, "application");
    expect(judgementOf(w, "c1")).toMatchObject({
      outcome: "NOT_KNOWN",
      why: "The company's facts for COUNTRY disagree.",
    });
  });
});

describe("Refresh application and a company's size", () => {
  it("waits for a person to confirm a size a model proposed", async () => {
    const w = scene({ callRule: "BANNED" });
    w.act(
      "call",
      CALL.addItem({
        condition: {
          id: "9",
          number: "9",
          text: "Only small companies may apply.",
          appliesTo: "EVERYONE",
          checkedBy: "REGISTER",
          test: { fact: "SIZE", op: "AT_MOST", values: ["SMALL"] },
          source: { fileId: "f1", page: 1, words: "Applicants" },
        },
      }),
    );
    w.act(
      "company",
      COMPANY.setFact({
        id: "size-1",
        key: "SIZE",
        value: "LARGE",
        madeBy: "MODEL",
        source: { kind: "EVIDENCE", documentId: "extract", seenAt: NOW },
      }),
    );
    await refreshApplication(w.ports, "application");
    expect(judgementOf(w, "9")).toMatchObject({
      outcome: "NOT_KNOWN",
      why: "A model proposed the company's SIZE, and a person hasn't confirmed it yet.",
    });
  });
});

describe("Refresh application when something is missing", () => {
  it("judges nothing and still runs the checks when the company is gone", async () => {
    const w = scene({ callRule: "BANNED", stage: "PREPARING" });
    w.entries.delete("company");
    const result = await refreshApplication(w.ports, "application");
    expect(result).toMatchObject({ judgedByCode: 0, judgedByModel: 0 });
    expect(result.findings).toBeGreaterThan(0);
    expect(w.application("application").checkedAt).toBe(NOW);
  });

  it("asks no model when the application's drive has no settings", async () => {
    const w = scene({ callRule: "ALLOWED" });
    w.entries.delete("settings");
    expect(await refreshApplication(w.ports, "application")).toMatchObject({
      judgedByModel: 0,
      stopped: "NOT_READABLE",
    });
    expect(w.sent).toEqual([]);
  });

  it("checks a row whose file is gone, and one that has a file with nothing known about it", async () => {
    const w = scene({ callRule: "BANNED", stage: "PREPARING" }).put(
      TYPES.evidence,
      "bare",
      "drive-company",
    );
    w.act(
      "application",
      asAlice(
        APPLICATION.writeRow({
          rowId: ROWS.B,
          statements: [],
          evidenceIds: ["bare", "deleted-long-ago"],
        }),
      ),
    );
    const result = await refreshApplication(w.ports, "application");
    expect(result.findings).toBeGreaterThan(0);
  });

  it("rests a model's judgement on an approved note", async () => {
    const w = scene({ callRule: "ALLOWED" });
    w.act(
      "settings",
      asAlice(SETTINGS.setVaultDrive({ vaultDriveId: "vault" })),
      asAlice(SETTINGS.approveTopic({ topic: "product" })),
    );
    w.notes = [
      {
        id: "n-open",
        title: "Pilot site",
        topics: ["product"],
        text: "The harbour of Koper signed a letter of support.",
      },
    ];
    w.reply({
      judgements: [
        {
          condition: "c1",
          outcome: "MET",
          why: "A pilot site supports the company.",
          from: "note:n-open",
          words: "signed a letter of support",
        },
      ],
    });
    await refreshApplication(w.ports, "application");
    expect(judgementOf(w, "c3")).toMatchObject({
      outcome: "MET",
      madeBy: "MODEL",
      sources: [
        {
          kind: "VAULT",
          documentId: "n-open",
          quote: "signed a letter of support",
        },
      ],
    });
  });

  it("passes on an error that isn't a refused write", async () => {
    const w = scene({ callRule: "ALLOWED" }).reply({
      judgements: [
        { condition: "c1", outcome: "TO_DECLARE", why: "The signer knows." },
      ],
    });
    let writes = 0;
    const ports = {
      ...w.ports,
      writer: {
        ...w.ports.writer,
        execute: (
          id: string,
          actions: Parameters<typeof w.ports.writer.execute>[1],
        ) =>
          actions.some((each) => each.type === "PROPOSE_JUDGEMENTS") &&
          ++writes > 1
            ? Promise.reject(new Error("The server is gone."))
            : w.ports.writer.execute(id, actions),
      },
    };
    await expect(refreshApplication(ports, "application")).rejects.toThrow(
      "The server is gone.",
    );
  });
});

describe("Refresh application and a call with several deadlines", () => {
  const date = (id: string, at: string, gone = false) =>
    CALL.setCallDate({
      id,
      kind: "CUT_OFF",
      at,
      timeKnown: false,
      timeZone: CUT_OFF.timeZone,
      gone,
    });

  it("stays with the deadline the application has, and moves to the next when it is dropped", async () => {
    const w = scene({ callRule: "BANNED" });
    w.act(
      "call",
      date("d3", "2027-12-01T00:00:00.000Z"),
      date("d2", "2027-09-01T00:00:00.000Z"),
    );
    await refreshApplication(w.ports, "application");
    expect(w.application("application").cutOff?.dateId).toBe("d1");

    w.act("call", date("d1", CUT_OFF.at, true));
    await refreshApplication(w.ports, "application");
    expect(w.application("application").cutOff).toMatchObject({
      dateId: "d2",
      at: "2027-09-01T00:00:00.000Z",
    });
  });
});
