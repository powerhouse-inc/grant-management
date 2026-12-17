/**
 * Shared test fixtures: the people, an application in each stage, and
 * helpers that run actions and check refusals.
 */
import { expect } from "vitest";
import {
  ALICE,
  BOB,
  CAROL,
  SERVER,
  signed,
} from "../../../../tests/support/signed.js";
import { GrantApplicationV1 } from "../../index.js";

export const { actions, reducer, utils } = GrantApplicationV1;
export type Doc = ReturnType<typeof utils.createDocument>;
export type AnyAction = Parameters<typeof reducer>[1];
type Refusal = { is(value: unknown): boolean };

/** Alice decides, Bob is listed without deciding, Carol is not listed. */
export const people = [
  { address: ALICE, name: "Alice", mayDecide: true },
  { address: BOB, name: "Bob", mayDecide: false },
];

export const alice = <T extends AnyAction>(action: T): T =>
  signed(action, ALICE);
export const bob = <T extends AnyAction>(action: T): T => signed(action, BOB);
export const carol = <T extends AnyAction>(action: T): T =>
  signed(action, CAROL);
/** Signed by the server, as every write of a job is. */
export const job = <T extends AnyAction>(action: T): T =>
  signed(action, SERVER);

/** A time on a day of March 2026. */
export const at = (day: number, hour = 12): string =>
  `2026-03-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00.000Z`;

export const cutOff = {
  dateId: "date-1",
  at: at(20),
  timeKnown: true,
  timeZone: "Europe/Ljubljana",
};

export const source = {
  kind: "EVIDENCE" as const,
  documentId: "evidence-1",
  seenAt: at(1),
};

export const statement = (id: string, text = `Statement ${id}.`) => ({
  id,
  text,
  sources: [source],
});

export const requirement = (
  id: string,
  mandatory: boolean,
  changedIn = 1,
  gone = false,
) => ({ id, rowId: `row-${id}`, mandatory, gone, changedIn });

export const condition = (id: string, changedIn = 1, gone = false) => ({
  id,
  gone,
  changedIn,
});

export const file = {
  ref: "attachment://v1:abc" as const,
  name: "package.zip",
  mimeType: "application/zip",
};

export const pack = (
  id: string,
  purpose: "REVIEW" | "SUBMIT" | "ANSWER",
  callVersion = 1,
) => ({
  id,
  purpose,
  file,
  personalFileIds: [],
  builtAt: at(10),
  callVersion,
});

export const brief = {
  name: "Project",
  problem: "The problem.",
  work: "The work.",
  result: "The result.",
};

export const request = (id: string, rowIds: string[]) => ({
  id,
  receivedAt: at(22),
  dueAt: at(27),
  timeZone: "Europe/Ljubljana",
  text: "Please send the missing item.",
  rowIds,
});

export const last = (document: Doc) => document.operations.global.at(-1);

/** Apply the actions in order. Fails when one is refused. */
export function run(document: Doc, ...steps: AnyAction[]): Doc {
  let next = document;
  for (const step of steps) {
    next = reducer(next, step);
    const error = last(next)?.error;
    if (error) throw new Error(`${step.type} was refused: ${error}`);
  }
  return next;
}

/** Check that the action is refused with the error and changes nothing. */
export function refused(document: Doc, action: AnyAction, error: Refusal): Doc {
  const before = structuredClone(document.state.global);
  const next = reducer(document, action);
  const operation = last(next);
  expect(operation?.error, `${action.type} should be refused`).toBeDefined();
  expect(error.is(operation), `${action.type}: ${operation?.error}`).toBe(true);
  expect(next.state.global).toStrictEqual(before);
  return next;
}

export const rowOf = (document: Doc, id: string) => {
  const row = document.state.global.rows.find((each) => each.id === id);
  if (row === undefined) throw new Error(`No row ${id}`);
  return row;
};

/** A new application tied to its call by a job. Nothing else has happened. */
export function started(role: "ALONE" | "LEAD" | "PARTNER" = "ALONE"): Doc {
  return run(
    utils.createDocument(),
    job(
      actions.setCall({
        callId: "call-1",
        companyId: "company-1",
        role,
        people,
        cutOff,
        decideBy: at(1),
      }),
    ),
  );
}

/**
 * Being considered, matched to version 1 of the call: a mandatory row
 * `row-r1`, an optional row `row-r2`, and a review package `pkg-review`.
 */
export function considering(): Doc {
  return run(
    started(),
    job(
      actions.syncCall({
        callVersion: 1,
        requirements: [requirement("r1", true), requirement("r2", false)],
        conditions: [condition("c1"), condition("c2")],
      }),
    ),
    bob(actions.addPackage(pack("pkg-review", "REVIEW"))),
    bob(actions.confirmReading({ callVersion: 1, at: at(2) })),
  );
}

export function noGo(): Doc {
  return run(
    considering(),
    alice(actions.decide({ go: false, reason: "Too early.", at: at(3) })),
  );
}

export function missed(from: Doc = considering()): Doc {
  return run(from, job(actions.markMissed({ at: at(21) })));
}

export function preparing(): Doc {
  return run(
    considering(),
    alice(actions.decide({ go: true, reason: "A good fit.", at: at(3) })),
  );
}

/** Preparing, with AI allowed and a confirmed brief. */
export function drafting(): Doc {
  return run(
    preparing(),
    alice(actions.setAiRule({ rule: "ALLOWED" })),
    bob(actions.setBrief(brief)),
    bob(actions.confirmBrief()),
  );
}

/** Preparing, with every row settled and the checks run. */
export function ready(from: Doc = preparing()): Doc {
  return run(
    from,
    bob(
      actions.writeRow({
        rowId: "row-r1",
        statements: [statement("s-1")],
        evidenceIds: [],
      }),
    ),
    bob(actions.confirmRow({ rowId: "row-r1" })),
    bob(actions.skipRow({ rowId: "row-r2" })),
    job(actions.recordChecks({ findings: [], at: at(9) })),
  );
}

/** Preparing, with the package to submit built: `pkg-submit`. */
export function packed(from: Doc = ready()): Doc {
  return run(from, bob(actions.addPackage(pack("pkg-submit", "SUBMIT"))));
}

export function submitted(from: Doc = ready()): Doc {
  return run(
    packed(from),
    alice(
      actions.markSubmitted({
        packageId: "pkg-submit",
        at: at(11),
        reference: "REF-1",
      }),
    ),
  );
}

/** Answering the request `request-1`, which names `row-r1`. */
export function answering(from: Doc = submitted()): Doc {
  return run(
    from,
    bob(actions.recordRequest(request("request-1", ["row-r1"]))),
  );
}

/** Answering, with the package that answers the funder built: `pkg-answer`. */
export function answerable(from: Doc = answering()): Doc {
  return run(from, bob(actions.addPackage(pack("pkg-answer", "ANSWER"))));
}

export function decided(funded = true): Doc {
  return run(
    submitted(),
    alice(
      actions.recordResult({
        funded,
        reason: funded ? undefined : "BELOW_THRESHOLD",
        decidedOn: at(30),
        points: [],
      }),
    ),
  );
}

export function withdrawn(): Doc {
  return run(preparing(), alice(actions.withdraw({ at: at(4) })));
}
