import { toCheckFindings } from "../../../../editors/grant-management/kit/rules/finding-id.js";
/**
 * Refresh application: brings one application up to date with its call and
 * its company. It starts on `SET_CALL` and on `REQUEST_REFRESH`, and the
 * other jobs run it at their end, in their own step.
 *
 * In order: it copies the call's ban on AI, every time and not only when the
 * ban is new, when the funder's words prove it or a person set it. It
 * matches the rows and the deadline to the call. It judges by code every
 * condition that carries a test. It runs the coded checks. Last, where AI
 * may judge, a model judges the conditions nobody has judged yet.
 *
 * It takes no refresh port, so a refresh can't start another one, and none
 * of the operations it writes starts a workflow.
 */
import { z } from "zod";
import { GrantApplication } from "../../../../document-models/grant-application/index.js";
import { pickCutOff } from "../../../../editors/grant-management/kit/index/call-row.js";
import {
  checkApplication,
  type RuleEvidence,
} from "../../../../editors/grant-management/kit/rules/check-application.js";
import { decideByDefault } from "../../../../editors/grant-management/kit/rules/decide-by-default.js";
import { testCondition } from "../../../../editors/grant-management/kit/rules/test-condition.js";
import { appliesToRole } from "../../../../editors/grant-management/kit/rules/types.js";
import { askModel, type Material, type StopReason } from "../ask-model.js";
import {
  TYPES,
  isOpen,
  read,
  settingsFor,
  type ApplicationState,
  type CallState,
  type CompanyState,
} from "../documents.js";
import { companyName } from "../facts.js";
import { fingerprint } from "../fingerprint.js";
import type { Doc, Ports, RefreshOptions } from "../ports.js";
import {
  factBlocks,
  factKey,
  readableEvidence,
  readableNotes,
  sendableFacts,
  sourceOfFact,
} from "../readable.js";
import { WriteRejected, write } from "../write.js";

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
    "LOG_AI_USE",
    "FINISH_REFRESH",
  ],
  [TYPES.settings]: ["RECORD_SPENDING"],
} as const;

/** The stages in which an application still follows its call and is judged. */
const FOLLOWS_CALL: readonly string[] = ["CONSIDERING", "PREPARING"];
/** The stages in which rows can change, so the coded checks have work to do. */
const CHECKED: readonly string[] = ["PREPARING", "ANSWERING"];

const MOST_FILES = 8;
const MOST_NOTES = 6;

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
  judgedByModel: number;
  /** Why no model judged, when one had something to judge. */
  stopped?: StopReason;
  /** How many faults the coded checks found, or null when they didn't run. */
  findings: number | null;
};

const nothing = (over: Partial<RefreshResult>): RefreshResult => ({
  banned: false,
  synced: false,
  judgedByCode: 0,
  judgedByModel: 0,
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
      changedIn: each.changedIn,
    })),
    conditions: call.conditions.map((each) => ({
      id: each.id,
      gone: each.gone,
      changedIn: each.changedIn,
    })),
  });
}

/** What a test asks for, in words. */
function wanted(test: NonNullable<Condition["test"]>): string {
  const [first, second] = test.values;
  switch (test.op) {
    case "ONE_OF":
      return `one of: ${test.values.join(", ")}`;
    case "NONE_OF":
      return `none of: ${test.values.join(", ")}`;
    case "AT_LEAST":
      return `at least ${first}`;
    case "AT_MOST":
      return `at most ${first}`;
    case "BETWEEN":
      return `from ${first} to ${second}`;
  }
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
 * by a declaration. A condition a person judged is left alone.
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

    const test = condition.test ?? null;
    const result = testCondition(condition, company);
    if (test !== null && result !== null) {
      const name = `${test.fact}${test.year == null ? "" : ` for ${test.year}`}`;
      if (result.outcome === "NOT_KNOWN") {
        const maybe = company.awards.filter((award) =>
          (result.awardIds ?? []).includes(award.id),
        );
        const why = {
          MISSING: `The company has no fact for ${name}.`,
          CONFLICTING: `The company's facts for ${name} disagree.`,
          BAD_TEST: `The condition's test can't be run on ${name}.`,
          UNCONFIRMED: `A model proposed the company's ${name}, and a person hasn't confirmed it yet.`,
          UNSURE_MATCH: `The company has an award from ${maybe.map((award) => award.programme).join(", ")}, and code can't tell whether it is the programme the call means.`,
        }[result.why];
        judged = {
          outcome: "NOT_KNOWN",
          why,
          sources: [fromCall, ...maybe.map(sourceOfFact)],
        };
      } else {
        const facts = company.facts.filter((fact) =>
          result.factIds.includes(fact.id),
        );
        const awards = company.awards.filter((award) =>
          result.awardIds.includes(award.id),
        );
        const have =
          test.fact !== "EARLIER_AWARD"
            ? `The company's ${name} is ${facts[0]?.value}.`
            : awards.length > 0
              ? `The company has an award from ${awards.map((award) => award.programme).join(", ")}.`
              : "The company has no such award.";
        judged = {
          outcome: result.outcome,
          why: `${have} The call asks for ${wanted(test)}.`,
          sources: [
            fromCall,
            ...facts.map(sourceOfFact),
            ...awards.map(sourceOfFact),
          ],
        };
      }
    } else if (condition.checkedBy === "DECLARATION" && held === undefined) {
      judged = {
        outcome: "TO_DECLARE",
        why: "The funder checks this by a declaration, so the signer declares it.",
        sources: [fromCall],
      };
    }
    if (judged === null) continue;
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

const OUTCOMES = ["MET", "NOT_MET", "NOT_KNOWN", "TO_DECLARE"] as const;

const Judged = z.object({
  judgements: z.array(
    z
      .object({
        /** The key of the condition, from the block "conditions". */
        condition: z.string(),
        outcome: z.enum(OUTCOMES),
        why: z.string().min(1),
        from: z.string().nullish(),
        page: z.number().int().nullish(),
        words: z.string().nullish(),
      })
      .nullable()
      .catch(null),
  ),
});

const UNPROVEN = "No words from a source were given that prove it.";

/** A block a judgement can rest on. The condition's own text proves nothing. */
const isSource = (key: string) =>
  key.startsWith("fact:") ||
  key.startsWith("evidence:") ||
  key.startsWith("note:");

/**
 * The id of a model's judgement. It names the condition and what the model
 * was asked on: the call's version and the facts, files and notes it was
 * sent. So a refresh can tell that a model already called a condition not
 * known on the same material, and doesn't pay to ask again.
 */
const modelJudgementId = (conditionId: string, basis: string) =>
  `judge-${conditionId}-${basis}`;

/**
 * Has a model judge the conditions nobody has judged yet, and again those a
 * model could only call not known: a refresh follows a change, such as a new
 * fact, that may settle them. A condition already called not known on the
 * same call version and the same material is not asked again. A judgement
 * of met or not met is kept only with words that are on the page it names.
 */
async function judgeByModel(
  ports: RefreshPorts,
  application: Doc<ApplicationState>,
  call: Doc<CallState>,
  company: Doc<CompanyState>,
): Promise<{ judged: number; stopped?: StopReason }> {
  const unsettled = call.state.conditions.filter(
    (condition) =>
      !condition.gone &&
      appliesToRole(condition.appliesTo, application.state.role) &&
      !application.state.judgements.some(
        (each) =>
          each.conditionId === condition.id &&
          !(each.madeBy === "MODEL" && each.outcome === "NOT_KNOWN"),
      ),
  );
  if (unsettled.length === 0) return { judged: 0 };
  // Until the call is read, nobody knows whether its funder bans AI.
  if (call.state.aiRule == null) return { judged: 0, stopped: "AI_RULE" };

  const drive = await settingsFor(ports, application.id);
  const driveId = await ports.documents.driveOf(application.id);
  if (drive === null || driveId === null) {
    return { judged: 0, stopped: "NOT_READABLE" };
  }
  const settings = drive.settings.state;
  const facts = await sendableFacts(ports, company, driveId, settings);
  const evidence = await readableEvidence(ports, driveId, settings, MOST_FILES);
  const notes = await readableNotes(
    ports,
    settings,
    companyName(company),
    MOST_NOTES,
  );
  const basis = fingerprint(
    JSON.stringify([
      call.state.version,
      facts.map((each) => [each.id, each.key, each.year ?? null, each.value]),
      evidence.map((each) => [
        each.id,
        each.state.file?.ref ?? null,
        each.state.pages ?? null,
      ]),
      notes,
    ]),
  );
  const open = unsettled.filter(
    (condition) =>
      !application.state.judgements.some(
        (each) => each.id === modelJudgementId(condition.id, basis),
      ),
  );
  if (open.length === 0) return { judged: 0 };
  const keys = new Map(open.map((each, index) => [`c${index + 1}`, each]));
  const material: Material[] = [
    {
      kind: "OURS",
      key: "conditions",
      label: "The conditions to judge",
      text: [...keys]
        .map(([key, each]) => `${key}: [${each.number}] ${each.text}`)
        .join("\n"),
    },
    {
      kind: "OURS",
      key: "company",
      label: "The company that would apply",
      text: companyName(company),
    },
    ...factBlocks(facts),
    ...evidence.map((each): Material => ({
      kind: "EVIDENCE",
      documentId: each.id,
    })),
    ...notes.map((noteId): Material => ({ kind: "NOTE", noteId })),
  ];

  const asked = await askModel(ports, {
    purpose: "JUDGE",
    about: application.id,
    instructions: [
      `The block with the key "conditions" lists conditions of a funder's call, one per line, as key: [number] text. Say for each whether the company in the block "company" meets it. Use only the material.`,
      `Answer {"judgements": [{"condition", "outcome", "why", "from", "page", "words"}]}, one for each condition. "condition" is the condition's key.`,
      `"outcome" is MET or NOT_MET only when the material proves it. Then "from" is the key of the block that proves it, "page" its page, and "words" the exact words, copied as they are. A condition's own text is no proof.`,
      `Otherwise "outcome" is NOT_KNOWN, or TO_DECLARE when only the company's signer can declare it. "from", "page" and "words" are then null.`,
      `"why" is one short sentence in English.`,
    ].join("\n"),
    material,
    shape: Judged,
    checkQuotes: (answer, onPage) => ({
      judgements: answer.judgements.map((each) => {
        if (each === null) return null;
        if (each.outcome !== "MET" && each.outcome !== "NOT_MET") {
          return { ...each, from: null, page: null, words: null };
        }
        const proven =
          each.from != null &&
          each.words != null &&
          isSource(each.from) &&
          onPage({ key: each.from, page: each.page, words: each.words });
        return proven
          ? each
          : {
              ...each,
              outcome: "NOT_KNOWN" as const,
              why: UNPROVEN,
              from: null,
              page: null,
              words: null,
            };
      }),
    }),
  });
  if (!asked.ok) return { judged: 0, stopped: asked.stopped };

  const now = ports.clock.now();
  const sourceOf = (
    key: string,
    page: number | null,
    words: string,
  ): Source => {
    const fact = facts.find((each) => factKey(each.id) === key);
    if (fact !== undefined) return sourceOfFact(fact);
    const [kind, documentId] = key.startsWith("evidence:")
      ? (["EVIDENCE", key.slice("evidence:".length)] as const)
      : (["VAULT", key.slice("note:".length)] as const);
    return {
      kind,
      documentId,
      fileId: undefined,
      url: undefined,
      page: page ?? undefined,
      quote: words,
      seenAt: now,
    };
  };
  const proposals: Proposal[] = [];
  for (const each of asked.answer.judgements) {
    const condition = each === null ? undefined : keys.get(each.condition);
    if (each === null || condition === undefined) continue;
    if (proposals.some((made) => made.conditionId === condition.id)) continue;
    proposals.push({
      id: modelJudgementId(condition.id, basis),
      conditionId: condition.id,
      outcome: each.outcome,
      why: each.why,
      sources:
        each.from != null && each.words != null
          ? [sourceOf(each.from, each.page ?? null, each.words)]
          : [],
      byModel: true,
    });
  }
  if (proposals.length === 0) return { judged: 0 };
  try {
    await write(ports, {
      do: "RUN",
      on: application,
      actions: [
        GrantApplication.actions.proposeJudgements({ judgements: proposals }),
      ],
    });
  } catch (error) {
    // A ban or a person's judgement arrived while the model was thinking.
    if (!(error instanceof WriteRejected)) throw error;
    return { judged: 0, stopped: "AI_RULE" };
  }
  return { judged: proposals.length };
}

export async function refreshApplication(
  ports: RefreshPorts,
  applicationId: string,
  options: RefreshOptions = {},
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

  let judged: { judged: number; stopped?: StopReason } = { judged: 0 };
  if (
    options.byCode !== true &&
    !callBans &&
    FOLLOWS_CALL.includes(stage) &&
    company !== null
  ) {
    const application = await current();
    if (application.state.aiRule !== "BANNED") {
      judged = await judgeByModel(ports, application, call, company);
    }
  }

  return finish({
    banned,
    synced,
    judgedByCode,
    judgedByModel: judged.judged,
    ...(judged.stopped === undefined ? {} : { stopped: judged.stopped }),
    findings,
  });
}
