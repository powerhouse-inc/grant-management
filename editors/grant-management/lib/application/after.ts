/**
 * After the submission: turning what a person typed about a funder's
 * request or a result into the inputs the operations take, and choosing the
 * lessons to show.
 */
import { endOfDay, inZone } from "../../kit/rules/zones.js";
import { dayPart, isDayString, toMidnightUtc } from "../dates.js";
import type { GrantsLesson } from "../grants-types.js";
import { momentInZone, parseAmount } from "./text.js";
import type { ApplicationState, FunderRequest } from "./types.js";

export type RequestForm = {
  receivedDay: string;
  dueDay: string;
  /** `HH:MM`, or empty when the funder gave only a day. */
  dueTime: string;
  timeZone: string;
  text: string;
  rowIds: string[];
};

export type RequestProblem =
  "TEXT" | "ROWS" | "DAYS" | "ZONE" | "DUE_BEFORE_RECEIVED";

type RequestTimes = { receivedAt: string; dueAt: string };

/**
 * When a request came and when it is due, as moments. A day without a time
 * is due until that day ends where the funder is, so the last minute of it.
 */
export function requestTimes(
  form: RequestForm,
): { ok: true; value: RequestTimes } | { ok: false; problem: RequestProblem } {
  if (form.text.trim() === "") return { ok: false, problem: "TEXT" };
  if (form.rowIds.length === 0) return { ok: false, problem: "ROWS" };
  if (!isDayString(form.receivedDay) || !isDayString(form.dueDay)) {
    return { ok: false, problem: "DAYS" };
  }
  const receivedAt = momentInZone(form.receivedDay, "00:00", form.timeZone);
  let dueAt: string | null;
  if (form.dueTime.trim() === "") {
    try {
      dueAt = new Date(
        endOfDay(form.dueDay, form.timeZone) - 60_000,
      ).toISOString();
    } catch {
      dueAt = null;
    }
  } else {
    dueAt = momentInZone(form.dueDay, form.dueTime.trim(), form.timeZone);
  }
  if (receivedAt === null || dueAt === null) {
    return { ok: false, problem: "ZONE" };
  }
  if (Date.parse(receivedAt) > Date.parse(dueAt)) {
    return { ok: false, problem: "DUE_BEFORE_RECEIVED" };
  }
  return { ok: true, value: { receivedAt, dueAt } };
}

/**
 * The day a request came, as `YYYY-MM-DD`. The form stores it as midnight
 * where the funder is, so it is read back in the funder's time zone: read
 * as a UTC day it would show the day before for a funder east of Greenwich.
 */
export function receivedDay(
  request: Pick<FunderRequest, "receivedAt" | "timeZone">,
): string {
  try {
    return inZone(request.receivedAt, request.timeZone).day;
  } catch {
    // A time zone the runtime doesn't know: the day as it was written.
    return dayPart(request.receivedAt);
  }
}

/** The requests the funder still waits on, the one due first at the top. */
export function openRequests(
  state: Pick<ApplicationState, "requests">,
): FunderRequest[] {
  return state.requests
    .filter((each) => each.answeredAt == null)
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

export type ResultForm = {
  funded: boolean | null;
  reason: NonNullable<NonNullable<ApplicationState["result"]>["reason"]> | "";
  decidedDay: string;
  amount: string;
  total: string;
  points: { criterionId: string; points: string; comment: string }[];
};

export type ResultProblem =
  "OUTCOME" | "DAY" | "REASON" | "AMOUNT" | "TOTAL" | "POINTS";

type ResultInput = {
  funded: boolean;
  reason?: Exclude<ResultForm["reason"], "">;
  decidedOn: string;
  amount?: number;
  total?: number;
  points: {
    id: string;
    criterionId: string;
    points?: number;
    comment?: string;
  }[];
};

const optionalNumber = (typed: string): number | null | "BAD" => {
  if (typed.trim() === "") return null;
  return parseAmount(typed) ?? "BAD";
};

/**
 * The input of `recordResult`. A rejection needs its reason, and carries no
 * amount, even one left in the form from a proposal or an earlier choice. A
 * criterion with neither points nor a comment is left out.
 */
export function resultInput(
  form: ResultForm,
  newId: () => string,
): { ok: true; value: ResultInput } | { ok: false; problem: ResultProblem } {
  if (form.funded === null) return { ok: false, problem: "OUTCOME" };
  if (!isDayString(form.decidedDay)) return { ok: false, problem: "DAY" };
  if (!form.funded && form.reason === "") {
    return { ok: false, problem: "REASON" };
  }
  const amount = form.funded ? optionalNumber(form.amount) : null;
  if (amount === "BAD") return { ok: false, problem: "AMOUNT" };
  const total = optionalNumber(form.total);
  if (total === "BAD") return { ok: false, problem: "TOTAL" };
  const points: ResultInput["points"] = [];
  for (const each of form.points) {
    const given = optionalNumber(each.points);
    if (given === "BAD") return { ok: false, problem: "POINTS" };
    const comment = each.comment.trim();
    if (given === null && comment === "") continue;
    points.push({
      id: newId(),
      criterionId: each.criterionId,
      ...(given === null ? {} : { points: given }),
      ...(comment === "" ? {} : { comment }),
    });
  }
  return {
    ok: true,
    value: {
      funded: form.funded,
      ...(form.funded || form.reason === "" ? {} : { reason: form.reason }),
      decidedOn: toMidnightUtc(form.decidedDay),
      ...(amount === null ? {} : { amount }),
      ...(total === null ? {} : { total }),
      points,
    },
  };
}

/** Lessons from other applications, for the brief: the newest decision first. */
export function earlierLessons(
  lessons: readonly GrantsLesson[],
  applicationId: string,
): GrantsLesson[] {
  return lessons
    .filter((each) => each.applicationId !== applicationId)
    .sort((a, b) => (b.decidedOn ?? "").localeCompare(a.decidedOn ?? ""));
}

/** The earlier lessons about the same kind of item as a row, to show beside it. */
export function lessonsForKind(
  lessons: readonly GrantsLesson[],
  kind: string | null,
): GrantsLesson[] {
  if (kind === null) return [];
  return lessons.filter((each) => each.requirementKind === kind);
}
