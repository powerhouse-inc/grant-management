/**
 * The types of the grants subgraph, as `ph` descriptors. Screens and jobs
 * read these, so a field keeps its name once it is here.
 *
 * No type carries a fit score or a chance of winning. A score only orders
 * the list a query returns.
 */
import { hostScalars, ph } from "document-model";

export const GrantsNowKind = ph.enum("GrantsNowKind", {
  description:
    "Why something needs a person. The order of the values is the order of the list.",
  values: [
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
  ],
});

export const GrantsNowItem = ph.object("GrantsNowItem", {
  description: "One thing that needs a person.",
  fields: {
    key: ph.String({
      required: true,
      description:
        "Unique in the list, and the same from one read to the next.",
    }),
    kind: ph.ref(GrantsNowKind, { required: true }),
    what: ph.String({
      description:
        "A finer code. DEADLINE: CUT_OFF or DECIDE_BY. EVIDENCE_EXPIRING: EXPIRED or EXPIRING. SOURCE_FAILED: the source's problem. REQUEST_NOT_FINISHED: MATCH, REFRESH, DRAFT, REVIEW, FILE_READING, FACTS, READING or FETCH. UNDO: RETRACT, UNDO or REDO.",
    }),
    documentId: ph.String({ description: "The document to open." }),
    documentType: ph.String({ description: "Its type id." }),
    applicationId: ph.String(),
    callId: ph.String(),
    companyId: ph.String(),
    title: ph.String({
      description: "The call's, the file's or the source's title.",
    }),
    text: ph.String({
      description:
        "The funder's request, the question, why it was suggested, or the company a proposed result names.",
    }),
    dueAt: ph.DateTime({ description: "The deadline or the due day." }),
    timeKnown: ph.Boolean({
      description: "False when the deadline is a day without a time of day.",
    }),
    timeZone: ph.String(),
    daysLeft: ph.Int({ description: "Negative once the day has passed." }),
    at: ph.DateTime({ description: "When it happened or was asked for." }),
    by: ph.String({ description: "The address that signed an undo." }),
    count: ph.Int({ description: "How many questions wait." }),
  },
});

export const GrantsJobsStudio = ph.object("GrantsJobsStudio", {
  fields: {
    slug: ph.String(),
    name: ph.String({ required: true }),
  },
});

export const GrantsJobsNeed = ph.object("GrantsJobsNeed", {
  description:
    "A connection the grant workflows use whose check hasn't passed.",
  fields: {
    name: ph.String({ required: true }),
    problem: ph.String({
      description:
        "What the check said is wrong, or null when it was never checked.",
    }),
  },
});

export const GrantsJobsRuntime = ph.enum("GrantsJobsRuntime", {
  description:
    "RUNNING: this Switchboard runs workflows. OFF: it runs none, because workflows are switched off here or another process holds them. UNKNOWN: it can't say.",
  values: ["RUNNING", "OFF", "UNKNOWN"],
});

export const GrantsJobsProblemKind = ph.enum("GrantsJobsProblemKind", {
  description:
    "TRIGGER_FAILED: a schedule stopped firing. ACCESS_DENIED: the publisher can't reach the documents. CONNECTION_MISSING: a connection the workflow names was deleted. RUNS_FAILING: its latest runs all failed. DUPLICATE: two switched-on workflows run the same job on the same start. PLAN_OUTDATED: built from an older plan of the package.",
  values: [
    "TRIGGER_FAILED",
    "ACCESS_DENIED",
    "CONNECTION_MISSING",
    "RUNS_FAILING",
    "DUPLICATE",
    "PLAN_OUTDATED",
  ],
});

export const GrantsJobsProblem = ph.object("GrantsJobsProblem", {
  description: "Something that stops or troubles grant workflows.",
  fields: {
    kind: ph.ref(GrantsJobsProblemKind, { required: true }),
    workflows: ph.list(ph.String({ required: true }), {
      required: true,
      description: "The workflows it is about, by name.",
    }),
    detail: ph.String({
      description:
        "What the server said, the missing connection's id, or the jobs two workflows share.",
    }),
  },
});

export const GrantsJobs = ph.object("GrantsJobs", {
  description: "How the grant workflows stand on this server.",
  fields: {
    known: ph.Boolean({
      required: true,
      description:
        "False when the server couldn't list its workflows; the counts are then unknown.",
    }),
    planned: ph.Int({
      required: true,
      description: "The grant workflows the app needs.",
    }),
    running: ph.Int({
      required: true,
      description: "How many of them have a switched-on copy.",
    }),
    studios: ph.list(ph.ref(GrantsJobsStudio, { required: true }), {
      required: true,
      description: "The Workflow Studio drives on the server.",
    }),
    needs: ph.list(ph.ref(GrantsJobsNeed, { required: true }), {
      required: true,
      description:
        "Connections the grant workflows use that still need something filled in.",
    }),
    runtime: ph.ref(GrantsJobsRuntime, { required: true }),
    problems: ph.list(ph.ref(GrantsJobsProblem, { required: true }), {
      required: true,
      description: "What stops or troubles the grant workflows, worst first.",
    }),
  },
});

export const GrantsNow = ph.object("GrantsNow", {
  fields: {
    jobs: ph.ref(GrantsJobs, { required: true }),
    now: ph.DateTime({
      required: true,
      description: "The time the list was worked out for.",
    }),
    items: ph.list(ph.ref(GrantsNowItem, { required: true }), {
      required: true,
      description: "In order. The first is the one thing to do first.",
    }),
  },
});

export const GrantsCallsShow = ph.enum("GrantsCallsShow", {
  description:
    "OPEN: calls a company can still apply to. RULED_OUT: calls ruled out for a company, over or not. CLOSED: calls closed, cancelled or past their last deadline.",
  values: ["OPEN", "RULED_OUT", "CLOSED"],
});

export const GrantsRuledOutKind = ph.enum("GrantsRuledOutKind", {
  values: ["FAILED_CONDITION", "SAME_GROUP", "PAST_AWARD"],
});

export const GrantsRuledOut = ph.object("GrantsRuledOut", {
  description: "Why a company can't apply to a call.",
  fields: {
    callId: ph.String({ required: true }),
    companyId: ph.String({ required: true }),
    kind: ph.ref(GrantsRuledOutKind, { required: true }),
    conditionId: ph.String({
      description: "The condition the company fails, or the one about awards.",
    }),
    conditionNumber: ph.String(),
    group: ph.String({ description: "The group both calls belong to." }),
    otherCallId: ph.String({
      description: "The call of the same group we already apply to.",
    }),
    otherApplicationId: ph.String(),
    awardIds: ph.list(ph.String({ required: true }), { required: true }),
    factIds: ph.list(ph.String({ required: true }), { required: true }),
  },
});

export const GrantsCallRow = ph.object("GrantsCallRow", {
  description: "A call as the lists show it.",
  fields: {
    id: ph.String({ required: true }),
    title: ph.String(),
    funder: ph.String(),
    programme: ph.String(),
    url: ph.String(),
    summary: ph.String(),
    status: ph.String({ required: true }),
    rolling: ph.Boolean({ required: true }),
    cutOff: ph.DateTime({
      description: "The next deadline, or the last one when all have passed.",
    }),
    timeKnown: ph.Boolean(),
    timeZone: ph.String(),
    daysLeft: ph.Int(),
    aiRule: ph.String({ required: true }),
    reading: ph.String({ required: true }),
    amountMin: ph.Float(),
    amountMax: ph.Float(),
    currency: ph.String(),
    fundingRate: ph.Float(),
    version: ph.Int({ required: true }),
    sourceId: ph.String(),
    ruledOut: ph.list(ph.ref(GrantsRuledOut, { required: true }), {
      required: true,
      description: "For the companies of the drive asked about.",
    }),
    applicationIds: ph.list(ph.String({ required: true }), {
      required: true,
      description: "The drive's applications to this call.",
    }),
  },
});

export const GrantsFit = ph.object("GrantsFit", {
  description: "Whether a call suits a company, without the score.",
  fields: {
    companyId: ph.String({ required: true }),
    fits: ph.Boolean({ required: true }),
    because: ph.String({ required: true }),
    callVersion: ph.Int({ required: true }),
  },
});

export const GrantsPastAward = ph.object("GrantsPastAward", {
  fields: {
    id: ph.String({ required: true }),
    company: ph.String({ required: true }),
    project: ph.String(),
    amount: ph.Float(),
    year: ph.Int(),
    url: ph.String({ required: true }),
    page: ph.Int(),
  },
});

export const GrantsEarlierDecision = ph.object("GrantsEarlierDecision", {
  description:
    "What we decided, and what the funder decided, on a call of the same programme.",
  fields: {
    applicationId: ph.String({ required: true }),
    callId: ph.String(),
    callTitle: ph.String(),
    companyId: ph.String(),
    stage: ph.String({ required: true }),
    go: ph.Boolean(),
    reason: ph.String(),
    decidedAt: ph.DateTime(),
    missedWhy: ph.String(),
    submittedAt: ph.DateTime(),
    funded: ph.Boolean(),
    resultReason: ph.String(),
    resultOn: ph.DateTime(),
  },
});

export const GrantsCall = ph.object("GrantsCall", {
  fields: {
    id: ph.String({ required: true }),
    row: ph.ref(GrantsCallRow, { required: true }),
    state: hostScalars.JSONObject({
      required: true,
      description:
        "The call's whole state, as the document holds it, with the score taken out of every fit.",
    }),
    fits: ph.list(ph.ref(GrantsFit, { required: true }), {
      required: true,
      description: "For the companies of the drive asked about.",
    }),
    pastAwards: ph.list(ph.ref(GrantsPastAward, { required: true }), {
      required: true,
    }),
    earlierDecisions: ph.list(
      ph.ref(GrantsEarlierDecision, { required: true }),
      { required: true },
    ),
    powerBdUrl: ph.String({
      description: "The Power BD record this lead came from, when migrated.",
    }),
  },
});

export const GrantsPage = ph.object("GrantsPage", {
  description: "The text of one page of a file.",
  fields: {
    documentId: ph.String({ required: true }),
    fileId: ph.String({ required: true }),
    page: ph.Int({ required: true, description: "Counted from 1." }),
    pages: ph.Int({
      required: true,
      description: "How many pages of the file have text.",
    }),
    text: ph.String({ required: true }),
  },
});

export const GrantsLesson = ph.object("GrantsLesson", {
  description: "What we learned from an earlier result.",
  fields: {
    id: ph.String({ required: true }),
    text: ph.String({ required: true }),
    applicationId: ph.String({ required: true }),
    callId: ph.String(),
    callTitle: ph.String(),
    funder: ph.String(),
    programme: ph.String(),
    requirementId: ph.String(),
    requirementNumber: ph.String(),
    requirementText: ph.String(),
    requirementKind: ph.String(),
    criterionId: ph.String(),
    criterionNumber: ph.String(),
    criterionName: ph.String(),
    funded: ph.Boolean(),
    decidedOn: ph.DateTime(),
  },
});

export const GrantsSource = ph.object("GrantsSource", {
  description: "A place we watch, with the result of its last check.",
  fields: {
    id: ph.String({ required: true }),
    title: ph.String(),
    url: ph.String(),
    reader: ph.String(),
    gives: ph.String({ required: true }),
    active: ph.Boolean({ required: true }),
    lastCheckAt: ph.DateTime(),
    lastGoodAt: ph.DateTime(),
    lastGoodCount: ph.Int(),
    problem: ph.String({
      description:
        "Empty when all is well. EMPTY means the last check found nothing.",
    }),
    failed: ph.Boolean({
      required: true,
      description: "True while an active source has a problem.",
    }),
  },
});
