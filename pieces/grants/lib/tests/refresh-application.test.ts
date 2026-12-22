import { GrantEvidence } from "document-models/grant-evidence";
import { describe, expect, it, vi } from "vitest";
import { TYPES } from "../documents.js";
import {
  REFRESH_WRITES,
  refreshApplication,
} from "../jobs/refresh-application.js";
import { WORKFLOWS } from "../workflows.js";
import { JOB_OPERATIONS } from "../write.js";
import { CUT_OFF, ROWS, rowOf, scene } from "./scene.js";
import { APPLICATION, CALL, COMPANY, NOW, asAlice, world } from "./world.js";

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
    const w = scene({ callRule: "NOT_STATED" });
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
    expect(state.changedByCall ?? []).toEqual([]);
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
    // While it reads the company, the person adds a fact and asks again.
    const get = w.ports.documents.get.bind(w.ports.documents);
    vi.spyOn(w.ports.documents, "get").mockImplementationOnce(async (id) => {
      const found = await get(id);
      w.act("application", asAlice(APPLICATION.requestRefresh({ at: later })));
      return found;
    });
    await refreshApplication(w.ports, "application");
    expect(w.application("application").refreshAskedAt).toBe(later);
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
    expect(result).toMatchObject({ banned: true });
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
    expect(result).toMatchObject({ banned: false });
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
});

describe("Refresh application and a judgement a match check made", () => {
  it("asks no model, whatever the rules allow, and leaves the rest to the match check", async () => {
    const w = scene({ callRule: "ALLOWED" });
    expect(await refreshApplication(w.ports, "application")).toMatchObject({
      judgedByCode: 2,
    });
    expect(w.sent).toEqual([]);
    expect(judgementOf(w, "c3")).toBeUndefined();
  });

  it("doesn't put its own not known over the model's answer, but does put a tested one", async () => {
    const w = scene({ country: null, callRule: "ALLOWED" });
    await refreshApplication(w.ports, "application");
    w.act(
      "application",
      APPLICATION.proposeJudgements({
        judgements: [
          {
            id: "by-model",
            conditionId: "c1",
            outcome: "MET",
            why: "A note names the registered office.",
            sources: [{ kind: "VAULT", documentId: "n1", seenAt: NOW }],
            byModel: true,
          },
        ],
      }),
    );
    await refreshApplication(w.ports, "application");
    expect(judgementOf(w, "c1")).toMatchObject({
      id: "by-model",
      madeBy: "MODEL",
    });
    w.act(
      "company",
      COMPANY.setFact({
        id: "company-country",
        key: "COUNTRY",
        value: "DE",
        source: { kind: "PERSON", seenAt: NOW },
      }),
    );
    await refreshApplication(w.ports, "application");
    expect(judgementOf(w, "c1")).toMatchObject({
      outcome: "NOT_MET",
      madeBy: "CODE",
    });
  });

  it("drops the judgement of a condition the call dropped", async () => {
    const w = scene({ callRule: "DISCLOSE" });
    w.act("call", asAlice(CALL.correctItem({ id: "c3", gone: true })));
    await refreshApplication(w.ports, "application");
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
    const w = scene({ stage: "PREPARING", callRule: "ALLOWED" });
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
    expect(result).toMatchObject({ judgedByCode: 0 });
    expect(result.findings).toBeGreaterThan(0);
    expect(w.application("application").checkedAt).toBe(NOW);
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

  it("passes on an error that isn't a refused write", async () => {
    const w = scene({ callRule: "ALLOWED" });
    const ports = {
      ...w.ports,
      writer: {
        ...w.ports.writer,
        execute: (
          id: string,
          actions: Parameters<typeof w.ports.writer.execute>[1],
        ) =>
          actions.some((each) => each.type === "PROPOSE_JUDGEMENTS")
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
