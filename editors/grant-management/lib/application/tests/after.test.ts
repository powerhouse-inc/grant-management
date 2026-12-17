import { describe, expect, it } from "vitest";
import type { GrantsLesson } from "../../grants-types.js";
import {
  earlierLessons,
  lessonsForKind,
  openRequests,
  receivedDay,
  requestTimes,
  resultInput,
} from "../after.js";
import type { RequestForm, ResultForm } from "../after.js";
import { aRequest } from "./fixtures.js";

const request = (changes: Partial<RequestForm> = {}): RequestForm => ({
  receivedDay: "2026-11-02",
  dueDay: "2026-11-12",
  dueTime: "17:00",
  timeZone: "Europe/Brussels",
  text: "Send the missing certificate.",
  rowIds: ["a"],
  ...changes,
});

describe("receivedDay", () => {
  it("reads the day back where the funder is, as the form stored it", () => {
    const stored = requestTimes(request());
    if (!stored.ok) throw new Error("the form should be good");
    expect(
      receivedDay({
        receivedAt: stored.value.receivedAt,
        timeZone: "Europe/Brussels",
      }),
    ).toBe("2026-11-02");
  });

  it("falls back to the written day for a time zone it doesn't know", () => {
    expect(
      receivedDay({
        receivedAt: "2026-11-02T08:00:00.000Z",
        timeZone: "Nowhere/Invented",
      }),
    ).toBe("2026-11-02");
  });
});

describe("requestTimes", () => {
  it("reads the days and the time where the funder is", () => {
    expect(requestTimes(request())).toEqual({
      ok: true,
      value: {
        receivedAt: "2026-11-01T23:00:00.000Z",
        dueAt: "2026-11-12T16:00:00.000Z",
      },
    });
  });

  it("holds a day without a time open until that day ends where the funder is", () => {
    const times = requestTimes(request({ dueTime: "" }));
    expect(times).toMatchObject({
      ok: true,
      value: { dueAt: "2026-11-12T22:59:00.000Z" },
    });
  });

  it("says what is missing", () => {
    expect(requestTimes(request({ text: "  " }))).toEqual({
      ok: false,
      problem: "TEXT",
    });
    expect(requestTimes(request({ rowIds: [] }))).toEqual({
      ok: false,
      problem: "ROWS",
    });
    expect(requestTimes(request({ dueDay: "" }))).toEqual({
      ok: false,
      problem: "DAYS",
    });
    expect(requestTimes(request({ receivedDay: "12.11.2026" }))).toEqual({
      ok: false,
      problem: "DAYS",
    });
  });

  it("refuses a time zone or a time it can't read", () => {
    expect(requestTimes(request({ timeZone: "Nowhere/Town" }))).toEqual({
      ok: false,
      problem: "ZONE",
    });
    expect(
      requestTimes(request({ timeZone: "Nowhere/Town", dueTime: "" })),
    ).toEqual({ ok: false, problem: "ZONE" });
    expect(requestTimes(request({ dueTime: "5pm" }))).toEqual({
      ok: false,
      problem: "ZONE",
    });
  });

  it("refuses a request due before it was received", () => {
    expect(
      requestTimes(
        request({ receivedDay: "2026-11-20", dueDay: "2026-11-12" }),
      ),
    ).toEqual({ ok: false, problem: "DUE_BEFORE_RECEIVED" });
  });
});

describe("openRequests", () => {
  it("lists what the funder still waits on, the one due first at the top", () => {
    const open = openRequests({
      requests: [
        aRequest("late", { dueAt: "2026-11-20T16:00:00.000Z" }),
        aRequest("done", { answeredAt: "2026-11-05T10:00:00.000Z" }),
        aRequest("soon", { dueAt: "2026-11-08T16:00:00.000Z" }),
      ],
    });
    expect(open.map((each) => each.id)).toEqual(["soon", "late"]);
  });
});

const result = (changes: Partial<ResultForm> = {}): ResultForm => ({
  funded: true,
  reason: "",
  decidedDay: "2026-12-01",
  amount: "40 000",
  total: "78,5",
  points: [
    { criterionId: "c1", points: "30", comment: " Strong team. " },
    { criterionId: "c2", points: "", comment: "" },
    { criterionId: "c3", points: "", comment: "No market study." },
  ],
  ...changes,
});

describe("resultInput", () => {
  let next = 0;
  const newId = () => `id-${++next}`;

  it("turns the form into the input of recordResult", () => {
    next = 0;
    expect(resultInput(result(), newId)).toEqual({
      ok: true,
      value: {
        funded: true,
        decidedOn: "2026-12-01T00:00:00.000Z",
        amount: 40000,
        total: 78.5,
        points: [
          {
            id: "id-1",
            criterionId: "c1",
            points: 30,
            comment: "Strong team.",
          },
          { id: "id-2", criterionId: "c3", comment: "No market study." },
        ],
      },
    });
  });

  it("keeps the reason of a rejection and drops the reason of a win", () => {
    const lost = resultInput(
      result({ funded: false, reason: "BELOW_THRESHOLD", amount: "" }),
      newId,
    );
    expect(lost).toMatchObject({
      ok: true,
      value: { funded: false, reason: "BELOW_THRESHOLD" },
    });
    expect(lost.ok && "amount" in lost.value).toBe(false);
    const won = resultInput(result({ reason: "OTHER" }), newId);
    expect(won.ok && "reason" in won.value).toBe(false);
  });

  it("never sends an amount for a result that isn't funded", () => {
    // The amount a proposal filled in, or one typed before choosing "not funded".
    for (const amount of ["48000", "a lot"]) {
      const lost = resultInput(
        result({ funded: false, reason: "OUT_OF_MONEY", amount }),
        newId,
      );
      expect(lost.ok).toBe(true);
      expect(lost.ok && "amount" in lost.value).toBe(false);
    }
  });

  it("says what is missing or can't be read", () => {
    const problem = (changes: Partial<ResultForm>) => {
      const answer = resultInput(result(changes), newId);
      return answer.ok ? null : answer.problem;
    };
    expect(problem({ funded: null })).toBe("OUTCOME");
    expect(problem({ decidedDay: "" })).toBe("DAY");
    expect(problem({ funded: false })).toBe("REASON");
    expect(problem({ amount: "a lot" })).toBe("AMOUNT");
    expect(problem({ total: "high" })).toBe("TOTAL");
    expect(
      problem({ points: [{ criterionId: "c1", points: "x", comment: "" }] }),
    ).toBe("POINTS");
  });
});

const lesson = (id: string, changes: Partial<GrantsLesson>): GrantsLesson => ({
  id,
  text: `Lesson ${id}`,
  applicationId: "app-old",
  callId: "call-old",
  callTitle: "An earlier call",
  funder: "Harbour Innovation Fund",
  programme: null,
  requirementId: null,
  requirementNumber: null,
  requirementText: null,
  requirementKind: null,
  criterionId: null,
  criterionNumber: null,
  criterionName: null,
  funded: false,
  decidedOn: null,
  ...changes,
});

describe("lessons", () => {
  const lessons = [
    lesson("old", { decidedOn: "2024-05-01T00:00:00.000Z" }),
    lesson("mine", {
      applicationId: "app-1",
      decidedOn: "2026-12-01T00:00:00.000Z",
    }),
    lesson("new", {
      decidedOn: "2025-06-01T00:00:00.000Z",
      requirementKind: "BUDGET",
    }),
    lesson("undated", { requirementKind: "ANSWER" }),
  ];

  it("shows the lessons of other applications, the newest decision first", () => {
    expect(earlierLessons(lessons, "app-1").map((each) => each.id)).toEqual([
      "new",
      "old",
      "undated",
    ]);
  });

  it("picks the lessons about the same kind of item", () => {
    expect(lessonsForKind(lessons, "BUDGET").map((each) => each.id)).toEqual([
      "new",
    ]);
    expect(lessonsForKind(lessons, "DOCUMENT")).toEqual([]);
    expect(lessonsForKind(lessons, null)).toEqual([]);
  });
});
