/**
 * What the Call screen's tests share: an invented call, its items and the
 * time "now". Nothing here is a real funder, company or person.
 */
import { readCallState } from "../read-call.js";
import type {
  CallDate,
  CallState,
  Condition,
  Criterion,
  Requirement,
} from "../types.js";

export const NOW = "2027-03-01T09:00:00.000Z";
export const GUIDE = "file-guide";

export const quote = (words: string, page = 4) => ({
  fileId: GUIDE,
  page,
  words,
});

export function condition(
  number: string,
  changes: Partial<Condition> = {},
): Condition {
  return {
    id: `condition-${number}`,
    number,
    text: `Condition ${number}`,
    appliesTo: "EVERYONE",
    test: null,
    checkedBy: "REGISTER",
    group: null,
    source: quote(`Condition ${number}`),
    corrected: false,
    gone: false,
    changedIn: 1,
    ...changes,
  };
}

export function requirement(
  number: string,
  changes: Partial<Requirement> = {},
): Requirement {
  return {
    id: `requirement-${number}`,
    number,
    text: `Required item ${number}`,
    kind: "ANSWER",
    mandatory: true,
    formFileId: null,
    limit: null,
    limitUnit: null,
    copies: null,
    maxAgeDays: null,
    formats: [],
    source: quote(`Required item ${number}`),
    corrected: false,
    gone: false,
    changedIn: 1,
    ...changes,
  };
}

export function criterion(
  number: string,
  changes: Partial<Criterion> = {},
): Criterion {
  return {
    id: `criterion-${number}`,
    number,
    name: `Criterion ${number}`,
    maxPoints: 10,
    threshold: null,
    source: quote(`Criterion ${number}`),
    corrected: false,
    gone: false,
    changedIn: 1,
    ...changes,
  };
}

export function date(id: string, changes: Partial<CallDate> = {}): CallDate {
  return {
    id,
    kind: "CUT_OFF",
    at: "2027-05-14T15:00:00.000Z",
    timeKnown: true,
    timeZone: "Europe/Vienna",
    source: null,
    corrected: false,
    gone: false,
    ...changes,
  };
}

/** An invented call at version 1, with whatever the test changes. */
export function aCall(changes: Partial<CallState> = {}): CallState {
  const call = readCallState({
    title: "Open Tools Round 3",
    funder: "Northwind Fund",
    programme: "Open Tools",
    status: "OPEN",
    currency: "EUR",
    amountMin: 20000,
    amountMax: 70000,
    fundingRate: 70,
    reading: "READ",
    version: 1,
    files: [{ id: GUIDE, name: "Guide for applicants", pages: 12 }],
  });
  if (call === null) throw new Error("The fixture is not a call");
  return { ...call, ...changes };
}
