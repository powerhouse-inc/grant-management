/**
 * Which deadline of a call an application aims for, and when its go or
 * no-go is due by default. The rules themselves live in `kit/rules`; this
 * only feeds them the call's dates.
 */
import { isOver } from "../../kit/index/list-calls.js";
import { pickCutOff } from "../../kit/index/call-row.js";
import { deadline } from "../../kit/rules/deadline.js";
import { decideByDefault } from "../../kit/rules/decide-by-default.js";
import { dayPart } from "../dates.js";
import type { ApplicationState, CallState, CutOff } from "./types.js";

type DatedCall = Pick<CallState, "dates">;

/** The deadlines the call gives now, the earliest first. */
export function cutOffsOf(call: DatedCall): CutOff[] {
  return call.dates
    .filter((date) => date.kind === "CUT_OFF" && !date.gone)
    .map((date) => ({
      dateId: date.id,
      at: date.at,
      timeKnown: date.timeKnown,
      timeZone: date.timeZone,
    }))
    .sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * The deadline to aim for: the one already chosen, with the time the call
 * gives it now, or else the next one. When every deadline has passed it is
 * the last one. Null when the call gives none.
 */
export function aimedCutOff(
  call: DatedCall,
  chosen: Pick<CutOff, "dateId"> | null | undefined,
  now: string,
): CutOff | null {
  const all = cutOffsOf(call);
  const kept = chosen
    ? all.find((cutOff) => cutOff.dateId === chosen.dateId)
    : undefined;
  if (kept) return kept;
  const picked = pickCutOff(
    all.map((cutOff) => ({
      id: cutOff.dateId,
      at: cutOff.at,
      timeKnown: cutOff.timeKnown,
      timeZone: cutOff.timeZone,
    })),
    { now },
  );
  if (picked === null) return null;
  return all.find((cutOff) => cutOff.dateId === picked.cutOff.id) ?? null;
}

/** The deadlines after the one an application missed. Reopening needs one of these. */
export function laterCutOffs(
  call: DatedCall,
  missed: Pick<CutOff, "at"> | null | undefined,
): CutOff[] {
  const all = cutOffsOf(call);
  if (missed == null) return all;
  const missedAt = Date.parse(missed.at);
  return all.filter((cutOff) => Date.parse(cutOff.at) > missedAt);
}

/**
 * The day the go or no-go is due when nobody chose one. Null when the call
 * has no deadline: the screen then asks for a day.
 */
export function defaultDecideBy(
  cutOff: CutOff | null | undefined,
  now: string,
): string | null {
  return decideByDefault(cutOff, { now });
}

/** Whether a deadline has passed, by the rule that also marks an application missed. */
export function hasPassed(
  cutOff: CutOff | null | undefined,
  now: string,
): boolean {
  const due = deadline(cutOff, { now });
  return due.kind === "DATED" && due.passed;
}

/**
 * The decide-by form while a call is considered: whether a person picks the
 * deadline to aim for, and whether saving would change nothing. A person may
 * keep the usual day as their own choice, so the form is unchanged only once
 * a person chose that day for that deadline.
 */
export function decideByForm(
  application: Pick<ApplicationState, "cutOff" | "decideBy" | "decideByChosen">,
  cutOffs: readonly CutOff[],
  picked: { day: string; dateId: string },
): { chooseCutOff: boolean; unchanged: boolean } {
  const sameCutOff = (application.cutOff?.dateId ?? "") === picked.dateId;
  return {
    chooseCutOff:
      cutOffs.length > 1 ||
      (cutOffs.length === 1 && application.cutOff == null),
    unchanged:
      application.decideByChosen === true &&
      application.decideBy != null &&
      dayPart(application.decideBy) === picked.day &&
      sameCutOff,
  };
}

export function displayedStatus(call: CallState, now: string) {
  if (call.status !== "OPEN" && call.status !== "UPCOMING") return call.status;
  return isOver(call, hasPassed(aimedCutOff(call, null, now), now))
    ? "CLOSED"
    : call.status;
}
