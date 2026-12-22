import { toCheckFindings } from "../../../../editors/grant-management/kit/rules/finding-id.js";
/**
 * Refresh application: brings one application up to date with its call and
 * its company. It starts on `SET_CALL` and on `REQUEST_REFRESH`, and the
 * other jobs run it at their end, in their own step.
 *
 * In order: it copies the call's ban on AI, every time and not only when the
 * ban is new, when the funder's words prove it or a person set it. It
 * matches the rows and the deadline to the call. It judges by code every
 * condition that carries a test. It runs the coded checks. It asks no
 * model: the match check judges the rest (ADR 0053).
 *
 * It takes no refresh port, so a refresh can't start another one, and none
 * of the operations it writes starts a workflow.
 */
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { pickCutOff } from "../../../../editors/grant-management/kit/index/call-row.js";
import {
  checkApplication,
  type RuleEvidence,
} from "../../../../editors/grant-management/kit/rules/check-application.js";
import { changedSince } from "../../../../editors/grant-management/kit/rules/changed-since.js";
import { decideByDefault } from "../../../../editors/grant-management/kit/rules/decide-by-default.js";
import { appliesToRole } from "../../../../editors/grant-management/kit/rules/types.js";
import { codedAnswer } from "../coded.js";
import {
  TYPES,
  isOpen,
  read,
  type ApplicationState,
  type CallState,
  type CompanyState,
} from "../documents.js";
import type { Doc, Ports } from "../ports.js";
import { sourceOfFact } from "../readable.js";
import { write } from "../write.js";

/** Everything but the refresh port: a refresh never asks for a refresh. */
export type RefreshPorts = Omit<Ports, "refresh">;

/**
 * Every operation a refresh can write, by document type. A test checks that
 * no workflow starts on one of them, so a refresh can't loop.
 */
export const REFRESH_WRITES = {
  [TYPES.application]: [
    "SET_AI_RULE",
    "SYNC_CALL",
    "PROPOSE_JUDGEMENTS",
    "RECORD_CHECKS",
    "FINISH_REFRESH",
  ],
} as const;

/** The stages in which an application still follows its call and is judged. */
const FOLLOWS_CALL: readonly string[] = ["CONSIDERING", "PREPARING"];
/** The stages in which rows can change, so the coded checks have work to do. */
const CHECKED: readonly string[] = ["PREPARING", "ANSWERING"];

type Condition = CallState["conditions"][number];
type Judgement = ApplicationState["judgements"][number];
type Outcome = Judgement["outcome"];
type Source = ReturnType<typeof sourceOfFact>;
type Proposal = {
  id: string;
  conditionId: string;
  outcome: Outcome;
  why: string;
  sources: Source[];
  byModel: boolean;
};

export type RefreshResult = {
  skipped?: "NO_APPLICATION" | "NO_CALL" | "CLOSED";
  /** The call bans AI in words that prove it, or a person set the ban, so it was copied onto the application. */
  banned: boolean;
  /** The rows or the deadline were matched to the call. */
  synced: boolean;
  judgedByCode: number;
  /** How many faults the coded checks found, or null when they didn't run. */
  findings: number | null;
};

const nothing = (over: Partial<RefreshResult>): RefreshResult => ({
  banned: false,
  synced: false,
  judgedByCode: 0,
  findings: null,
  ...over,
});

const sameInstant = (a: string, b: string) => Date.parse(a) === Date.parse(b);

/** The deadline to aim for: the one already chosen, with its current time, or else the next one. */
function cutOffFor(
  application: ApplicationState,
  call: CallState,
  now: string,
): NonNullable<ApplicationState["cutOff"]> | null {
  const live = call.dates
    .filter((date) => date.kind === "CUT_OFF" && !date.gone)
    .map(({ id, at, timeKnown, timeZone }) => ({ id, at, timeKnown, timeZone }))
    .toSorted((a, b) => a.at.localeCompare(b.at));
  const picked =
    live.find((date) => date.id === application.cutOff?.dateId) ??
    pickCutOff(live, { now })?.cutOff;
  return picked === undefined
    ? null
    : {
        dateId: picked.id,
        at: picked.at,
        timeKnown: picked.timeKnown,
        timeZone: picked.timeZone,
      };
}

/** The `syncCall` to send, or null when the application already matches its call. */
function syncFor(
  ports: Pick<Ports, "ids">,
  application: ApplicationState,
  call: CallState,
  now: string,
) {
  const cutOff = cutOffFor(application, call, now);
  const held = application.cutOff ?? null;
  const moved =
    cutOff !== null &&
    (held === null ||
      held.dateId !== cutOff.dateId ||
      !sameInstant(held.at, cutOff.at) ||
      held.timeKnown !== cutOff.timeKnown ||
      held.timeZone !== cutOff.timeZone);
  // The default moves only with the deadline. Sent every day, "two days from
  // today" would slide along and the decision would never be overdue.
  const decideBy =
    cutOff !== null &&
    !application.decideByChosen &&
    (application.decideBy == null || moved)
      ? (decideByDefault(cutOff, { now }) ?? undefined)
      : undefined;
  const rowOf = (requirementId: string) =>
    application.rows.find((row) => row.askedById === requirementId);
  const lacksRow =
    application.role !== "PARTNER" &&
    call.requirements.some(
      (each) => !each.gone && rowOf(each.id) === undefined,
    );
  if (
    call.version <= application.callVersion &&
    !moved &&
    decideBy === undefined &&
    !lacksRow
  ) {
    return null;
  }
  return GrantApplication.actions.syncCall({
    callVersion: call.version,
    cutOff: cutOff ?? undefined,
    decideBy,
    requirements: call.requirements.map((each) => ({
      id: each.id,
      rowId: rowOf(each.id)?.id ?? ports.ids.next(),
      mandatory: each.mandatory,
      gone: each.gone,
      changedIn: changedSince(application, each.changedIn),
    })),
    conditions: call.conditions.map((each) => ({
      id: each.id,
      gone: each.gone,
      changedIn: changedSince(application, each.changedIn),
    })),
  });
}

/** A condition's own words, as the first source of every judgement code makes. */
const callSource = (
  callId: string,
  condition: Condition,
  now: string,
): Source => ({
  kind: "CALL",
  documentId: callId,
  fileId: condition.source.fileId,
  url: undefined,
  page: condition.source.page ?? undefined,
  quote: condition.source.words,
  seenAt: now,
});

/**
 * What code can say about each condition: met, not met or not known where
 * the condition carries a test, and "to declare" where the funder checks it
 * by a declaration. A condition a person judged is left alone, and so is
 * one the match check answered where code can't tell.
 */
function codedJudgements(
  ports: Pick<Ports, "ids">,
  application: ApplicationState,
  call: Doc<CallState>,
  company: CompanyState,
  now: string,
): Proposal[] {
  const proposals: Proposal[] = [];
  for (const condition of call.state.conditions) {
    if (
      condition.gone ||
      !appliesToRole(condition.appliesTo, application.role)
    ) {
      continue;
    }
    const held = application.judgements.find(
      (each) => each.conditionId === condition.id,
    );
    if (held?.madeBy === "PERSON") continue;
    const fromCall = callSource(call.id, condition, now);
    let judged: Pick<Proposal, "outcome" | "why" | "sources"> | null = null;

    const coded = codedAnswer(condition, company);
    if (coded !== null) {
      judged = {
        outcome: coded.outcome,
        why: coded.why,
        sources: [fromCall, ...coded.rests.map(sourceOfFact)],
      };
    } else if (condition.checkedBy === "DECLARATION" && held === undefined) {
      judged = {
        outcome: "TO_DECLARE",
        why: "The funder checks this by a declaration, so the signer declares it.",
        sources: [fromCall],
      };
    }
    if (judged === null) continue;
    if (judged.outcome === "NOT_KNOWN" && held?.madeBy === "MODEL") continue;
    const byCode = held?.madeBy === "CODE" ? held : undefined;
    // The same judgement again would only add an operation to the history.
    if (byCode?.outcome === judged.outcome && byCode.why === judged.why) {
      continue;
    }
    proposals.push({
      id: byCode?.id ?? ports.ids.next(),
      conditionId: condition.id,
      ...judged,
      byModel: false,
    });
  }
  return proposals;
}

type CheckFinding = {
  id: string;
  check: string;
  blocks: boolean;
  rowId?: string;
  text: string;
};

/** Runs the coded checks. A fault keeps its id from one run to the next, so a dismissal stays. */
async function codedChecks(
  ports: Pick<Ports, "documents">,
  application: ApplicationState,
  call: CallState,
  company: CompanyState | null,
  now: string,
): Promise<CheckFinding[]> {
  const evidence: Record<string, RuleEvidence> = {};
  const ids = new Set(application.rows.flatMap((row) => row.evidenceIds));
  for (const id of ids) {
    const file = await read(ports, TYPES.evidence, id);
    if (file === null) continue;
    const { state } = file;
    evidence[id] = {
      kind: state.kind ?? null,
      // Read for the format check. A finding's text stays in the application
      // after the file is deleted, so the checks never name a personal file.
      fileName: state.file?.name ?? null,
      personal: state.personal,
      issuer: state.issuer ?? null,
      issuedOn: state.issuedOn ?? null,
      validUntil: state.validUntil ?? null,
      signedBy: state.signedBy ?? null,
      pages: state.pages ?? null,
    };
  }
  const found = checkApplication({
    application: {
      rows: application.rows,
      extraItems: application.extraItems,
      budget: application.budget,
      requested: application.requested ?? null,
      judgements: application.judgements,
      cutOff: application.cutOff ?? null,
      brief: application.brief ?? null,
    },
    call: {
      aiRule: call.aiRule ?? null,
      requirements: call.requirements,
      amountMin: call.amountMin,
      amountMax: call.amountMax,
      fundingRate: call.fundingRate,
    },
    evidence,
    company: company ?? { signers: [], awards: [] },
    now,
  });
  return toCheckFindings(found).map((finding) => ({
    ...finding,
    rowId: finding.rowId ?? undefined,
  }));
}

/** Whether the checks would store what is stored already. */
function sameFindings(
  application: ApplicationState,
  findings: CheckFinding[],
): boolean {
  const line = (each: {
    id: string;
    blocks: boolean;
    rowId?: string | null;
    text: string;
  }) => `${each.id}|${each.blocks}|${each.rowId ?? ""}|${each.text}`;
  const held = application.findings
    .filter((each) => each.from === "CODE")
    .map(line)
    .toSorted();
  return (
    application.checkedAt != null &&
    held.join("\n") === findings.map(line).toSorted().join("\n")
  );
}

export async function refreshApplication(
  ports: RefreshPorts,
  applicationId: string,
): Promise<RefreshResult> {
  const first = await read(ports, TYPES.application, applicationId);
  if (first === null) return nothing({ skipped: "NO_APPLICATION" });
  const on = { id: first.id, type: TYPES.application };
  const run = (
    ...actions: ReturnType<
      (typeof GrantApplication.actions)[keyof typeof GrantApplication.actions]
    >[]
  ) => write(ports, { do: "RUN", on, actions });
  /** Closes the request a person made, when one is open. One made while it ran stays open. */
  const finish = async (result: RefreshResult): Promise<RefreshResult> => {
    const askedAt = first.state.refreshAskedAt;
    if (askedAt != null) {
      await run(GrantApplication.actions.finishRefresh({ askedAt }));
    }
    return result;
  };
  const current = async () =>
    (await read(ports, TYPES.application, applicationId)) ?? first;

  const { callId, companyId, stage } = first.state;
  const call = callId == null ? null : await read(ports, TYPES.call, callId);
  if (call === null) return finish(nothing({ skipped: "NO_CALL" }));
  if (!isOpen(first.state)) return finish(nothing({ skipped: "CLOSED" }));
  const now = ports.clock.now();

  // The ban goes first, and is looked at on every refresh, not only when
  // the call's rule is new: a decider's "allowed", or a ban that was taken
  // back, can't open what the funder closed. An application that holds the
  // ban already is left alone, so a daily refresh adds nothing to its history.
  // Only a ban the funder's words prove, or one a person set, is copied: a
  // reading keeps a ban even when its quote isn't found, and a model's guess
  // must not take a model's text out of every open application of the call.
  // A guessed ban still stops every model, because `askModel` reads the
  // call's own rule, and the coded check blocks the final package while AI
  // text is left.
  const callRule = call.state.aiRule ?? null;
  const callBans = callRule?.rule === "BANNED";
  const banned =
    callBans &&
    (callRule.source != null || call.state.setByPerson.includes("aiRule"));
  if (banned && first.state.aiRule !== "BANNED") {
    await run(GrantApplication.actions.setAiRule({ rule: "BANNED" }));
  }

  let synced = false;
  if (FOLLOWS_CALL.includes(stage)) {
    const sync = syncFor(ports, first.state, call.state, now);
    if (sync !== null) {
      await run(sync);
      synced = true;
    }
  }

  const company =
    companyId == null ? null : await read(ports, TYPES.company, companyId);
  let judgedByCode = 0;
  if (FOLLOWS_CALL.includes(stage) && company !== null) {
    const proposals = codedJudgements(
      ports,
      (await current()).state,
      call,
      company.state,
      now,
    );
    if (proposals.length > 0) {
      await run(
        GrantApplication.actions.proposeJudgements({ judgements: proposals }),
      );
      judgedByCode = proposals.length;
    }
  }

  let findings: number | null = null;
  if (CHECKED.includes(stage)) {
    const application = (await current()).state;
    const found = await codedChecks(
      ports,
      application,
      call.state,
      company?.state ?? null,
      now,
    );
    findings = found.length;
    if (!sameFindings(application, found)) {
      await run(
        GrantApplication.actions.recordChecks({ findings: found, at: now }),
      );
    }
  }

  return finish({ banned, synced, judgedByCode, findings });
}
