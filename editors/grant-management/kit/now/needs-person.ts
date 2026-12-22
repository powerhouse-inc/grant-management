/**
 * What needs a person, in order. The Now screen and the daily reminder both
 * call this one function, so the email and the screen can't disagree.
 *
 * It takes plain state and the time now, and reads no document, no clock and
 * no index itself. It gives codes and values, never sentences: the words
 * belong to the strings file of whoever shows the list.
 *
 * A fit score orders the suggestions and never leaves this file.
 */
import { deadline, OUR_ZONE } from "../rules/deadline.js";
import type { RuleCutOff, RuleStage } from "../rules/types.js";
import { daysBetween, inZone } from "../rules/zones.js";

export const NOW_KINDS = [
  "FUNDER_REQUEST",
  "DECISION_OVERDUE",
  "DEADLINE",
  "PROPOSED_RESULT",
  "MISSED_TO_EXPLAIN",
  "EVIDENCE_EXPIRING",
  "QUESTION",
  "ERASURE_NEEDED",
  "CONTRACT_DATE_NEEDED",
  "REVIEW_STOPPED",
  "DRAFT_STOPPED",
  "READING_FAILED",
  "WRITE_BACK_FAILED",
  "SUGGESTION",
  "SOURCE_FAILED",
  "WATCH_NOT_RUN",
  "AI_LIMIT_REACHED",
  "AI_NOT_WORKING",
  "JOBS_NOT_SET_UP",
  "JOBS_OUT_OF_DATE",
  "REQUEST_NOT_FINISHED",
  "UNDO",
] as const;

export type NowKind = (typeof NOW_KINDS)[number];

/** A cut-off this close shows as a deadline. */
export const DEADLINE_WITHIN_DAYS = 14;
/** A go or no-go due this soon shows as a deadline. */
export const DECIDE_WITHIN_DAYS = 7;
/** Evidence that expires this soon shows as expiring. */
export const EVIDENCE_WITHIN_DAYS = 30;
/** Watch runs daily, so this long without a check means it didn't run. */
export const WATCH_LATE_HOURS = 26;
/** A request this old didn't finish. */
export const REQUEST_LATE_MINUTES = 60;
/** An undo stays on the list this long, because nothing can mark it as seen. */
export const UNDO_SHOWN_DAYS = 30;

export const APPLICATION_TYPE = "grant-management/application";
export const EVIDENCE_TYPE = "grant-management/evidence";
export const SETTINGS_TYPE = "grant-management/settings";
export const SOURCE_TYPE = "grant-management/source";
export const CALL_TYPE = "grant-management/call";
export const COMPANY_TYPE = "grant-management/company";

export type NowItem = {
  key: string;
  kind: NowKind;
  what: string | null;
  documentId: string | null;
  documentType: string | null;
  applicationId: string | null;
  callId: string | null;
  companyId: string | null;
  title: string | null;
  text: string | null;
  dueAt: string | null;
  timeKnown: boolean | null;
  timeZone: string | null;
  daysLeft: number | null;
  at: string | null;
  by: string | null;
  count: number | null;
};

export type NowApplication = {
  id: string;
  callId?: string | null;
  companyId?: string | null;
  stage: RuleStage;
  suggestion?: { on: string; because: string } | null;
  cutOff?: RuleCutOff | null;
  decideBy?: string | null;
  decision?: unknown;
  missedWhy?: string | null;
  /** The application's rule on AI. A review can be asked for only under ALLOWED or DISCLOSE. */
  aiRule?: string | null;
  rows?: {
    id?: string;
    state: string;
    question?: string | null;
    evidenceIds?: string[];
  }[];
  submission?: unknown;
  requests?: {
    id: string;
    dueAt: string;
    timeZone?: string | null;
    text: string;
    answeredAt?: string | null;
    rowIds?: string[];
  }[];
  proposedResult?: {
    company: string;
    foundAt: string;
    rejected: boolean;
  } | null;
  result?: { funded?: boolean } | null;
  keepFilesUntil?: string | null;
  reviewStopped?: { why: string; at: string } | null;
  draftStopped?: { why: string; at: string } | null;
  refreshAskedAt?: string | null;
  draftAskedAt?: string | null;
  matchRequestedAt?: string | null;
  reviewAskedAt?: string | null;
  /** What a person approved to give back to the vault, and how its send went. */
  writeBack?: {
    sentAt?: string | null;
    failed?: { problem: string; at: string } | null;
  } | null;
  writeBackAskedAt?: string | null;
};

export type NowEvidence = {
  id: string;
  title?: string | null;
  personal?: boolean;
  validUntil?: string | null;
  readAskedAt?: string | null;
};

export type NowSettings = {
  id: string;
  pendingErasures?:
    | { documentId: string; deletedAt: string; why: string; name: string }[]
    | null;
  monthlyLimitEur: number;
  spending: { month: string; eur: number }[];
  /** Set when the model service refused a job: the key, the credit or the model name. */
  modelProblem?: { why: string; status: number; at: string } | null;
  /** The knowledge vault the drive reads and gives back to. Without one, nothing is given back. */
  vaultDriveId?: string | null;
};

export type NowSource = {
  id: string;
  title?: string | null;
  active: boolean;
  reader?: string | null;
  /** What the source gives: CALLS, which Watch checks, or WINNERS, which Results reads. */
  gives?: string | null;
  lastCheckAt?: string | null;
  lastGoodAt?: string | null;
  problem?: string | null;
};

export type NowCall = {
  id: string;
  title?: string | null;
  fits?: { companyId: string; score: number }[];
  readAskedAt?: string | null;
  fetchAskedAt?: string | null;
  /** NOT_READ, READ or FAILED. */
  reading?: string | null;
  /** The reading job's code for why the last reading failed, such as BAD_ANSWER. */
  readingProblem?: string | null;
};

export type NowCompany = { id: string; factsAskedAt?: string | null };

export type NowUndo = {
  documentId: string;
  documentType: string;
  /** RETRACT, UNDO or REDO. */
  actionType: string;
  /** The operation's place in its scope. Tells two undos of one document apart. */
  index: number;
  at: string;
  by?: string | null;
};

export type NowInput = {
  now: string;
  ourZone?: string;
  applications: NowApplication[];
  evidence: NowEvidence[];
  settings: NowSettings[];
  sources: NowSource[];
  calls: NowCall[];
  companies?: NowCompany[];
  undos?: NowUndo[];
  /** The names of the planned workflows the server has no switched-on copy of. */
  missingJobs?: string[];
  /** Switched-on workflows that run another version of the grants piece than the server's. */
  outdatedJobs?: { version: string; names: string[]; pinned: string[] } | null;
};

/** The rules on AI under which a review can be asked for. */
const REVIEW_RULES: readonly string[] = ["ALLOWED", "DISCLOSE"];

/**
 * The rows whose question a person can answer on the Application screen now:
 * every row while preparing, and the rows of an open request while answering.
 */
function answerableRows(application: NowApplication) {
  const rows = application.rows ?? [];
  if (application.stage === "PREPARING") return rows;
  if (application.stage !== "ANSWERING") return [];
  const open = new Set(
    (application.requests ?? [])
      .filter((request) => request.answeredAt == null)
      .flatMap((request) => request.rowIds ?? []),
  );
  return rows.filter((row) => row.id !== undefined && open.has(row.id));
}

/** The stages in which an application is still worked on. */
const OPEN_STAGES: readonly RuleStage[] = [
  "CONSIDERING",
  "PREPARING",
  "SUBMITTED",
  "ANSWERING",
];

type Sorted = { item: NowItem; order: (string | number)[] };

const EMPTY: Omit<NowItem, "key" | "kind"> = {
  what: null,
  documentId: null,
  documentType: null,
  applicationId: null,
  callId: null,
  companyId: null,
  title: null,
  text: null,
  dueAt: null,
  timeKnown: null,
  timeZone: null,
  daysLeft: null,
  at: null,
  by: null,
  count: null,
};

/** Compares two lists of sort values, left to right. */
function byOrder(left: Sorted, right: Sorted): number {
  for (let at = 0; at < left.order.length; at += 1) {
    const a = left.order[at];
    const b = right.order[at];
    if (a === b) continue;
    return a < b ? -1 : 1;
  }
  return 0;
}

/** A missing time sorts after every real one. */
const LAST = "9999";

export function needsPerson(input: NowInput): NowItem[] {
  const ourZone = input.ourZone ?? OUR_ZONE;
  const nowMs = Date.parse(input.now);
  const today = inZone(nowMs, ourZone).day;
  const calls = new Map(input.calls.map((call) => [call.id, call]));
  const found: Sorted[] = [];

  const add = (
    kind: NowKind,
    key: string,
    order: (string | number)[],
    values: Partial<Omit<NowItem, "key" | "kind">>,
  ) => {
    found.push({
      item: { ...EMPTY, ...values, key: `${kind}:${key}`, kind },
      order: [NOW_KINDS.indexOf(kind), ...order, key],
    });
  };

  const ofApplication = (application: NowApplication) => ({
    documentId: application.id,
    documentType: APPLICATION_TYPE,
    applicationId: application.id,
    callId: application.callId ?? null,
    companyId: application.companyId ?? null,
    title: calls.get(application.callId ?? "")?.title ?? null,
  });

  function addLate(
    what: string,
    at: string | null | undefined,
    id: string,
    values: Partial<Omit<NowItem, "key" | "kind">>,
  ) {
    if (at == null) return;
    if (nowMs - Date.parse(at) <= REQUEST_LATE_MINUTES * 60_000) return;
    add("REQUEST_NOT_FINISHED", `${id}:${what}`, [at], { ...values, what, at });
  }

  const usedByOpen = new Set<string>();
  // A drive without a vault gives nothing back, so no write-back waits there.
  const hasVault = input.settings.some((each) => each.vaultDriveId != null);

  for (const application of input.applications) {
    const about = ofApplication(application);
    const open = OPEN_STAGES.includes(application.stage);
    const cutOff = application.cutOff ?? null;
    const due = deadline(cutOff, { now: input.now, ourZone });
    const cutOffValues =
      cutOff === null || due.kind === "NONE"
        ? {}
        : {
            dueAt: cutOff.at,
            timeKnown: due.timeGiven,
            timeZone: due.funder.zone,
            daysLeft: due.daysLeft,
          };

    for (const request of application.requests ?? []) {
      if (request.answeredAt != null) continue;
      add(
        "FUNDER_REQUEST",
        `${application.id}:${request.id}`,
        [request.dueAt],
        {
          ...about,
          text: request.text,
          dueAt: request.dueAt,
          timeKnown: true,
          timeZone: request.timeZone ?? null,
          daysLeft: daysBetween(today, inZone(request.dueAt, ourZone).day),
        },
      );
    }

    // A considering application has no standing decision: reopening a missed one empties it.
    const undecided = application.stage === "CONSIDERING";
    const decideBy = application.decideBy ?? null;
    const decideIn = decideBy === null ? null : daysBetween(today, decideBy);
    const overdue = undecided && decideIn !== null && decideIn < 0;

    if (overdue) {
      add("DECISION_OVERDUE", application.id, [decideBy as string], {
        ...about,
        // Why it was suggested stays with it once the decision is late.
        text: application.suggestion?.because ?? null,
        dueAt: decideBy,
        timeKnown: false,
        daysLeft: decideIn,
      });
    } else if (undecided && application.suggestion != null) {
      const score =
        calls
          .get(application.callId ?? "")
          ?.fits?.find((fit) => fit.companyId === application.companyId)
          ?.score ?? 0;
      add(
        "SUGGESTION",
        application.id,
        // The best fit first. The score stops here.
        [-score, application.suggestion.on],
        {
          ...about,
          text: application.suggestion.because,
          dueAt: decideBy,
          timeKnown: decideBy === null ? null : false,
          daysLeft: decideIn,
          at: application.suggestion.on,
        },
      );
    } else if (
      undecided &&
      decideIn !== null &&
      decideIn <= DECIDE_WITHIN_DAYS
    ) {
      add("DEADLINE", `${application.id}:decide`, [decideBy as string], {
        ...about,
        what: "DECIDE_BY",
        dueAt: decideBy,
        timeKnown: false,
        daysLeft: decideIn,
      });
    }

    if (
      application.stage === "PREPARING" &&
      application.submission == null &&
      due.kind === "DATED" &&
      due.daysLeft <= DEADLINE_WITHIN_DAYS
    ) {
      add(
        "DEADLINE",
        `${application.id}:cut-off`,
        [(cutOff as RuleCutOff).at],
        {
          ...about,
          what: "CUT_OFF",
          ...cutOffValues,
        },
      );
    }

    const proposed = application.proposedResult ?? null;
    if (proposed !== null && !proposed.rejected && application.result == null) {
      add("PROPOSED_RESULT", application.id, [proposed.foundAt], {
        ...about,
        text: proposed.company,
        at: proposed.foundAt,
      });
    }

    if (application.stage === "MISSED" && application.missedWhy == null) {
      add("MISSED_TO_EXPLAIN", application.id, [cutOff?.at ?? LAST], {
        ...about,
        ...cutOffValues,
      });
    }

    const rows = application.rows ?? [];
    if (open) {
      for (const row of rows) {
        for (const id of row.evidenceIds ?? []) usedByOpen.add(id);
      }
      // Only questions the screen lets a person answer now.
      const asked = answerableRows(application).filter(
        (row) => row.state === "ASKED" && row.question != null,
      );
      if (asked.length > 0) {
        add("QUESTION", application.id, [cutOff?.at ?? LAST], {
          ...about,
          text: asked[0].question,
          count: asked.length,
          ...cutOffValues,
        });
      }
    }

    if (application.result?.funded && !application.keepFilesUntil) {
      add("CONTRACT_DATE_NEEDED", application.id, [], about);
    }
    // A stopped review matters only while a new one could still be asked for.
    if (
      open &&
      application.reviewStopped &&
      REVIEW_RULES.includes(application.aiRule ?? "")
    ) {
      add("REVIEW_STOPPED", application.id, [], {
        ...about,
        text: application.reviewStopped.why,
        at: application.reviewStopped.at,
      });
    }
    // The same for a draft, while items can still be drafted.
    if (
      application.draftStopped &&
      ["PREPARING", "ANSWERING"].includes(application.stage) &&
      REVIEW_RULES.includes(application.aiRule ?? "")
    ) {
      add("DRAFT_STOPPED", application.id, [], {
        ...about,
        text: application.draftStopped.why,
        at: application.draftStopped.at,
      });
    }
    // No job answers a closed application, and no person can ask again to
    // end its request, so a request left open there would be mailed daily.
    const waits: [string, string | null | undefined][] = open
      ? [
          ["REFRESH", application.refreshAskedAt],
          ["DRAFT", application.draftAskedAt],
          ["MATCH", application.matchRequestedAt],
          ["REVIEW", application.reviewAskedAt],
        ]
      : [];
    for (const [what, at] of waits) {
      addLate(what, at, application.id, about);
    }
    // A write-back is sent after the application closed, by its own job.
    const writeBack = application.writeBack ?? null;
    if (hasVault && writeBack !== null && writeBack.sentAt == null) {
      addLate(
        "WRITE_BACK",
        application.writeBackAskedAt,
        application.id,
        about,
      );
      const failed = writeBack.failed ?? null;
      if (failed !== null && application.writeBackAskedAt == null) {
        add("WRITE_BACK_FAILED", application.id, [failed.at], {
          ...about,
          text: failed.problem,
          at: failed.at,
        });
      }
    }
  }

  for (const file of input.evidence) {
    const about = {
      documentId: file.id,
      documentType: EVIDENCE_TYPE,
      // A personal file's title can name a person, and the list goes out by email.
      title: file.personal === true ? null : (file.title ?? null),
    };
    addLate("FILE_READING", file.readAskedAt, file.id, about);
    const validUntil = file.validUntil ?? null;
    if (validUntil === null) continue;
    const left = daysBetween(today, validUntil);
    // Once it has expired, it matters only while an open application uses it.
    if (left > EVIDENCE_WITHIN_DAYS || (left < 0 && !usedByOpen.has(file.id)))
      continue;
    add("EVIDENCE_EXPIRING", file.id, [validUntil], {
      ...about,
      what: left < 0 ? "EXPIRED" : "EXPIRING",
      dueAt: validUntil,
      timeKnown: false,
      daysLeft: left,
    });
  }

  // A failed reading matters while an application still works on the call.
  const callsInUse = new Set(
    input.applications
      .filter((application) => OPEN_STAGES.includes(application.stage))
      .flatMap((application) =>
        application.callId == null ? [] : [application.callId],
      ),
  );
  for (const call of input.calls) {
    const about = {
      documentId: call.id,
      documentType: CALL_TYPE,
      callId: call.id,
      title: call.title ?? null,
    };
    // Once a new reading is asked for, a late one shows as not finished instead.
    if (
      call.reading === "FAILED" &&
      call.readAskedAt == null &&
      callsInUse.has(call.id)
    ) {
      add("READING_FAILED", call.id, [], {
        ...about,
        what: call.readingProblem ?? null,
      });
    }
    addLate("READING", call.readAskedAt, call.id, about);
    addLate("FETCH", call.fetchAskedAt, call.id, about);
  }

  for (const company of input.companies ?? []) {
    addLate("FACTS", company.factsAskedAt, company.id, {
      documentId: company.id,
      documentType: COMPANY_TYPE,
      companyId: company.id,
    });
  }

  // Watch checks only the sources that give calls. Results reads the winners' sources.
  const watched = input.sources.filter(
    (source) =>
      source.active && source.reader != null && source.gives === "CALLS",
  );
  for (const source of input.sources) {
    if (!source.active || source.problem == null) continue;
    add("SOURCE_FAILED", source.id, [source.lastGoodAt ?? ""], {
      what: source.problem,
      documentId: source.id,
      documentType: SOURCE_TYPE,
      title: source.title ?? null,
      at: source.lastGoodAt ?? null,
    });
  }
  if (watched.length > 0) {
    const last = watched.reduce<string | null>((latest, source) => {
      const at = source.lastCheckAt ?? null;
      return at !== null && (latest === null || at > latest) ? at : latest;
    }, null);
    if (
      last === null ||
      nowMs - Date.parse(last) > WATCH_LATE_HOURS * 3_600_000
    ) {
      add("WATCH_NOT_RUN", "watch", [], { at: last });
    }
  }

  const month = new Date(nowMs).toISOString().slice(0, 7);
  for (const settings of input.settings) {
    for (const entry of settings.pendingErasures ?? []) {
      add("ERASURE_NEEDED", entry.documentId, [entry.deletedAt], {
        documentType: SETTINGS_TYPE,
        documentId: settings.id,
        at: entry.deletedAt,
        text: entry.why,
        title: entry.name,
      });
    }
    if (settings.modelProblem != null) {
      add("AI_NOT_WORKING", settings.id, [], {
        what: settings.modelProblem.why,
        at: settings.modelProblem.at,
        documentId: settings.id,
        documentType: SETTINGS_TYPE,
      });
    }
    const spent =
      settings.spending.find((each) => each.month === month)?.eur ?? 0;
    if (spent < settings.monthlyLimitEur) continue;
    add("AI_LIMIT_REACHED", settings.id, [], {
      what: month,
      documentId: settings.id,
      documentType: SETTINGS_TYPE,
    });
  }

  // Without the workflows no job runs at all: no reading, draft or reminder.
  const missingJobs = input.missingJobs ?? [];
  if (missingJobs.length > 0) {
    add("JOBS_NOT_SET_UP", "jobs", [], {
      count: missingJobs.length,
      text: missingJobs.join("\n"),
    });
  }

  // Jobs pinned to another version run that version's code, not this server's.
  const outdated = input.outdatedJobs;
  if (outdated && outdated.names.length > 0) {
    add("JOBS_OUT_OF_DATE", "jobs-version", [], {
      count: outdated.names.length,
      what: outdated.version,
      text: [outdated.pinned.join(", "), ...outdated.names].join("\n"),
    });
  }

  for (const undo of input.undos ?? []) {
    const age = nowMs - Date.parse(undo.at);
    if (age > UNDO_SHOWN_DAYS * 86_400_000) continue;
    const application =
      undo.documentType === APPLICATION_TYPE
        ? input.applications.find((each) => each.id === undo.documentId)
        : undefined;
    add(
      "UNDO",
      `${undo.documentId}:${undo.index}`,
      // The newest first.
      [-Date.parse(undo.at)],
      {
        ...(application === undefined ? {} : ofApplication(application)),
        what: undo.actionType,
        documentId: undo.documentId,
        documentType: undo.documentType,
        at: undo.at,
        by: undo.by ?? null,
      },
    );
  }

  return found.sort(byOrder).map((each) => each.item);
}
