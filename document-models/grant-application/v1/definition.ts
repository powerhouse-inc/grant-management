/**
 * Version 1 of the Grant Application document model: its metadata, state types
 * and initial state. One per call a company considers.
 */
import { defineDocumentModel, ph } from "document-model";

export const Role = ph.enum("Role", {
  description: "How we apply.",
  values: ["ALONE", "LEAD", "PARTNER"],
});

export const Stage = ph.enum("Stage", {
  values: [
    "CONSIDERING",
    "NO_GO",
    "MISSED",
    "PREPARING",
    "SUBMITTED",
    "ANSWERING",
    "DECIDED",
    "WITHDRAWN",
  ],
});

export const AiRuleKind = ph.enum("AiRuleKind", {
  description:
    "What may be done with AI on this application. Nothing is drafted or reviewed under NOT_STATED or BANNED.",
  values: ["NOT_STATED", "ALLOWED", "DISCLOSE", "BANNED"],
});

export const Outcome = ph.enum("Outcome", {
  values: [
    "MET",
    "NOT_MET",
    "NOT_KNOWN",
    "TO_DECLARE",
    {
      name: "TO_DO",
      description:
        "A step or a promise any applicant can still make, not a test of who it is.",
    },
  ],
});

export const Maker = ph.enum("Maker", {
  description: "Who made something: code, an AI model or a person.",
  values: ["CODE", "MODEL", "PERSON"],
});

export const SourceKind = ph.enum("SourceKind", {
  values: ["EVIDENCE", "VAULT", "CALL", "WEB", "PERSON"],
});

export const AskedBy = ph.enum("AskedBy", {
  values: ["LEAD", "FUNDER"],
});

export const RequirementKind = ph.enum("RequirementKind", {
  values: ["ANSWER", "DOCUMENT", "DECLARATION", "BUDGET"],
});

export const LimitUnit = ph.enum("LimitUnit", {
  values: ["CHARACTERS", "WORDS", "PAGES"],
});

export const RowState = ph.enum("RowState", {
  values: ["OPEN", "ASKED", "DRAFTED", "CONFIRMED", "NOT_NEEDED"],
});

export const FindingState = ph.enum("FindingState", {
  values: ["OPEN", "FIXED", "DISMISSED"],
});

export const AiPurpose = ph.enum("AiPurpose", {
  values: ["JUDGE", "DRAFT", "REVIEW"],
});

export const PackagePurpose = ph.enum("PackagePurpose", {
  values: ["REVIEW", "SUBMIT", "ANSWER"],
});

export const ResultReason = ph.enum("ResultReason", {
  values: [
    "INCOMPLETE",
    "NOT_ELIGIBLE",
    "BELOW_THRESHOLD",
    "OUT_OF_MONEY",
    "OTHER",
  ],
});

export const CutOff = ph.object("CutOff", {
  description: "The deadline of the call that we aim for.",
  fields: {
    dateId: ph.OID({ required: true }),
    at: ph.DateTime({ required: true }),
    timeKnown: ph.Boolean({ required: true }),
    timeZone: ph.String({ required: true }),
  },
});

export const AllowedPerson = ph.object("AllowedPerson", {
  description: "A person who may act on this application.",
  fields: {
    address: ph.EthereumAddress({ required: true }),
    name: ph.String({ required: true }),
    mayDecide: ph.Boolean({ required: true }),
  },
});

export const Suggestion = ph.object("Suggestion", {
  fields: {
    on: ph.Date({ required: true }),
    because: ph.String({ required: true }),
  },
});

export const SourceRef = ph.object("SourceRef", {
  description: "Where a statement or a judgement comes from.",
  fields: {
    kind: ph.ref(SourceKind, { required: true }),
    documentId: ph.PHID(),
    fileId: ph.OID(),
    url: ph.URL(),
    page: ph.Int(),
    quote: ph.String(),
    seenAt: ph.DateTime({ required: true }),
  },
});

export const Judgement = ph.object("Judgement", {
  description:
    "Whether the company we apply as meets one condition of the call.",
  fields: {
    id: ph.OID({ required: true }),
    conditionId: ph.OID({ required: true }),
    outcome: ph.ref(Outcome, { required: true }),
    madeBy: ph.ref(Maker, { required: true }),
    why: ph.String({ required: true }),
    sources: ph.list(ph.ref(SourceRef, { required: true }), {
      required: true,
    }),
  },
});

export const ReadingCheck = ph.object("ReadingCheck", {
  fields: {
    callVersion: ph.Int({ required: true }),
    by: ph.EthereumAddress({ required: true }),
    at: ph.DateTime({ required: true }),
  },
});

export const GoNoGo = ph.object("GoNoGo", {
  fields: {
    go: ph.Boolean({ required: true }),
    reason: ph.String({ required: true }),
    by: ph.EthereumAddress({ required: true }),
    at: ph.DateTime({ required: true }),
  },
});

export const Brief = ph.object("Brief", {
  description: "The short project brief that drafting starts from.",
  fields: {
    name: ph.String({ required: true }),
    problem: ph.String({ required: true }),
    work: ph.String({ required: true }),
    result: ph.String({ required: true }),
    months: ph.Int(),
    cost: ph.Money(),
    copiedFrom: ph.PHID({ description: "An earlier application." }),
    confirmedBy: ph.EthereumAddress({
      description: "Empty until a person confirms the brief.",
    }),
  },
});

export const ExtraItem = ph.object("ExtraItem", {
  description:
    "Something the lead or the funder asks for that the call does not list.",
  fields: {
    id: ph.OID({ required: true }),
    from: ph.ref(AskedBy, { required: true }),
    text: ph.String({ required: true }),
    kind: ph.ref(RequirementKind, { required: true }),
    mandatory: ph.Boolean({ required: true }),
    limit: ph.Int(),
    limitUnit: ph.ref(LimitUnit),
    dueAt: ph.DateTime(),
  },
});

export const Statement = ph.object("Statement", {
  description: "One claim of an answer.",
  fields: {
    id: ph.OID({ required: true }),
    text: ph.String({ required: true }),
    madeBy: ph.ref(Maker, { required: true }),
    edited: ph.Boolean({
      required: true,
      description:
        "A person changed a statement that AI wrote. It stays marked MODEL.",
    }),
    sources: ph.list(ph.ref(SourceRef, { required: true }), {
      required: true,
    }),
  },
});

export const Row = ph.object("Row", {
  description: "One thing we must send.",
  fields: {
    id: ph.OID({ required: true }),
    askedById: ph.OID({
      required: true,
      description: "A requirement of the call, or an extra item.",
    }),
    mandatory: ph.Boolean({
      required: true,
      description: "Copied from what asked for the row.",
    }),
    ownerId: ph.OID({ description: "A person from the settings." }),
    state: ph.ref(RowState, { required: true }),
    statements: ph.list(ph.ref(Statement, { required: true }), {
      required: true,
      description: "The answer, one claim at a time, in order.",
    }),
    evidenceIds: ph.list(ph.PHID({ required: true }), { required: true }),
    question: ph.String({
      description: "What a draft needs a person to answer.",
    }),
    answer: ph.String({
      description: "What a person replied. A draft can cite it.",
    }),
  },
});

export const BudgetLine = ph.object("BudgetLine", {
  fields: {
    id: ph.OID({ required: true }),
    category: ph.String({ required: true }),
    description: ph.String({ required: true }),
    amount: ph.Money({ required: true }),
    eligible: ph.Boolean({ required: true }),
  },
});

export const Finding = ph.object("Finding", {
  description: "A fault found by a coded check or by the reviewing model.",
  fields: {
    id: ph.OID({ required: true }),
    from: ph.ref(Maker, { required: true }),
    check: ph.String({ required: true }),
    blocks: ph.Boolean({
      required: true,
      description: "An open blocking finding stops the final package.",
    }),
    rowId: ph.OID(),
    quote: ph.String(),
    text: ph.String({ required: true }),
    state: ph.ref(FindingState, { required: true }),
    because: ph.String({ description: "Why a person dismissed it." }),
    fix: ph.String({
      description:
        "What to write or attach instead. Empty on a coded check, and on a review from before this was kept.",
    }),
    serious: ph.Boolean({
      description: "Whether the reviewer says it could sink the application.",
    }),
    criterionId: ph.OID({
      description: "The award criterion of the call it costs points on.",
    }),
  },
});

export const Standing = ph.enum("Standing", {
  description:
    "How the package stands on one thing the funder decides by: it proves it, it only claims it or leaves a gap, or it says nothing.",
  values: ["STRONG", "WEAK", "MISSING"],
});

const criterionReviewFields = {
  criterionId: ph.OID({
    description:
      "The call's award criterion. Empty when the call lists none and the reviewer judged by what the call says it wants.",
  }),
  name: ph.String({ required: true }),
  standing: ph.ref(Standing, { required: true }),
  because: ph.String({ required: true }),
  rowId: ph.OID({ description: "The row it rests on, when it is one row." }),
  quote: ph.String({ description: "Our words it rests on." }),
};
export const CriterionReview = ph.object("CriterionReview", {
  description:
    "How the reviewing model says the package stands on one criterion. Never a score.",
  fields: criterionReviewFields,
});
export const CriterionReviewInput = ph.input("CriterionReviewInput", {
  fields: criterionReviewFields,
});

export const ReviewStopped = ph.object("ReviewStopped", {
  description: "A review that ended without findings, and why.",
  fields: {
    at: ph.DateTime({ required: true }),
    why: ph.String({
      required: true,
      description: "In plain words, written by the job. Never a model's text.",
    }),
  },
});

export const DraftStopped = ph.object("DraftStopped", {
  description: "A draft that ended before every item had one, and why.",
  fields: {
    at: ph.DateTime({ required: true }),
    why: ph.String({
      required: true,
      description: "In plain words, written by the job. Never a model's text.",
    }),
  },
});

export const AiUse = ph.object("AiUse", {
  description: "One use of an AI model on this application.",
  fields: {
    id: ph.OID({ required: true }),
    at: ph.DateTime({ required: true }),
    model: ph.String({ required: true }),
    purpose: ph.ref(AiPurpose, { required: true }),
    rowId: ph.OID(),
  },
});

export const FileRef = ph.object("FileRef", {
  fields: {
    ref: ph.AttachmentRef({ required: true }),
    name: ph.String({ required: true }),
    mimeType: ph.String({ required: true }),
  },
});

export const Package = ph.object("Package", {
  fields: {
    id: ph.OID({ required: true }),
    purpose: ph.ref(PackagePurpose, { required: true }),
    file: ph.ref(FileRef, {
      required: true,
      description: "Never contains a personal file.",
    }),
    personalFileIds: ph.list(ph.PHID({ required: true }), {
      required: true,
      description: "Listed only. The browser adds them on download.",
    }),
    builtAt: ph.DateTime({ required: true }),
    callVersion: ph.Int({ required: true }),
    outdated: ph.Boolean({ required: true }),
  },
});

export const Submission = ph.object("Submission", {
  fields: {
    packageId: ph.OID({ required: true }),
    at: ph.DateTime({ required: true }),
    by: ph.EthereumAddress({ required: true }),
    reference: ph.String(),
  },
});

export const FunderRequest = ph.object("FunderRequest", {
  description: "The funder's request for missing items.",
  fields: {
    id: ph.OID({ required: true }),
    receivedAt: ph.DateTime({ required: true }),
    dueAt: ph.DateTime({ required: true }),
    timeZone: ph.String({ required: true }),
    text: ph.String({ required: true }),
    rowIds: ph.list(ph.OID({ required: true }), { required: true }),
    letterId: ph.PHID(),
    answeredAt: ph.DateTime(),
    packageId: ph.OID(),
  },
});

export const ProposedResult = ph.object("ProposedResult", {
  description: "A result found on a winners list, not yet confirmed.",
  fields: {
    company: ph.String({ required: true }),
    amount: ph.Money(),
    url: ph.URL({ required: true }),
    page: ph.Int(),
    foundAt: ph.DateTime({ required: true }),
    rejected: ph.Boolean({ required: true }),
  },
});

export const Points = ph.object("Points", {
  fields: {
    id: ph.OID({ required: true }),
    criterionId: ph.OID({ required: true }),
    points: ph.Float(),
    comment: ph.String(),
  },
});

export const Result = ph.object("Result", {
  description: "The funder's decision.",
  fields: {
    funded: ph.Boolean({ required: true }),
    reason: ph.ref(ResultReason),
    decidedOn: ph.Date({ required: true }),
    amount: ph.Money(),
    total: ph.Float(),
    points: ph.list(ph.ref(Points, { required: true }), { required: true }),
    letterId: ph.PHID(),
    by: ph.EthereumAddress({ required: true }),
  },
});

export const Lesson = ph.object("Lesson", {
  fields: {
    id: ph.OID({ required: true }),
    text: ph.String({ required: true }),
    requirementId: ph.OID(),
    criterionId: ph.OID(),
  },
});

export const WriteBackPartKind = ph.enum("WriteBackPartKind", {
  description:
    "What a part of a write-back holds: the confirmed brief, a confirmed row's answer, the funder's decision, or a lesson.",
  values: ["BRIEF", "ROW", "DECISION", "LESSON"],
});

export const WriteBackPart = ph.object("WriteBackPart", {
  description:
    "One part of what goes back to the knowledge vault, exactly as a person approved it.",
  fields: {
    kind: ph.ref(WriteBackPartKind, { required: true }),
    fromId: ph.OID({
      description:
        "The row or the lesson it came from. Empty for the brief and the decision.",
    }),
    heading: ph.String({ required: true }),
    text: ph.String({ required: true }),
    byAi: ph.Boolean({
      required: true,
      description:
        "An AI model wrote some of it. Set by the operation from the row's statements, never from the input.",
    }),
  },
});

export const WriteBackFailure = ph.object("WriteBackFailure", {
  description: "Why the last send to the vault failed, in the job's words.",
  fields: {
    problem: ph.String({ required: true }),
    at: ph.DateTime({ required: true }),
  },
});

export const WriteBack = ph.object("WriteBack", {
  description:
    "What a person approved to give back to the knowledge vault after the result, and what became of it.",
  fields: {
    title: ph.String({
      required: true,
      description:
        "The vault source's title. It says how the application fared.",
    }),
    header: ph.String({
      required: true,
      description:
        "The first lines of the source: the call, the funder, the company, the outcome and the decision day.",
    }),
    parts: ph.list(ph.ref(WriteBackPart, { required: true }), {
      required: true,
    }),
    approvedBy: ph.EthereumAddress({ required: true }),
    approvedAt: ph.DateTime({ required: true }),
    sourceId: ph.String({
      description: "The id of the source the vault made of it. Set once sent.",
    }),
    sentAt: ph.DateTime({
      description: "When the vault took it. Once set, nothing here changes.",
    }),
    failed: ph.ref(WriteBackFailure, {
      description: "The last send that failed. Emptied when approved again.",
    }),
  },
});

export const ChangedByCall = ph.object("ChangedByCall", {
  description:
    "An item of the call that a newer version added or changed after we had matched an earlier one.",
  fields: {
    itemId: ph.OID({
      required: true,
      description: "A requirement or a condition of the call.",
    }),
    changedIn: ph.Int({
      required: true,
      description: "The call version that changed it.",
    }),
  },
});

export const MatchSource = ph.object("MatchSource", {
  fields: {
    kind: ph.ref(
      ph.enum("MatchSourceKind", {
        values: ["VAULT", "CALL", "FACT", "EVIDENCE", "WEB"],
      }),
      { required: true },
    ),
    documentId: ph.PHID({ required: true }),
    title: ph.String({ required: true }),
    words: ph.String({ required: true }),
    page: ph.Int({ description: "The page of an evidence file." }),
    url: ph.URL({ description: "The address of a web source." }),
    // A cited fact can later become private through its underlying note or file.
    factSourceKind: ph.ref(SourceKind),
    factSourceId: ph.PHID(),
  },
});
export const MatchReason = ph.object("MatchReason", {
  fields: {
    id: ph.OID({ required: true }),
    itemId: ph.OID({ required: true }),
    about: ph.ref(
      ph.enum("MatchAbout", {
        values: [
          "CONDITION",
          "REQUIREMENT",
          "CRITERION",
          // Only on a check made before 0.0.11. FIT and the two gains replace it.
          "PURPOSE",
          "FIT",
          "FUNDER_GAIN",
          "COMPANY_GAIN",
        ],
      }),
      { required: true },
    ),
    text: ph.String({ required: true }),
    outcome: ph.ref(
      // TO_DO marks a condition that is a step or a promise, not a test of
      // the applicant.
      ph.enum("MatchOutcome", {
        values: ["MET", "NOT_MET", "UNCLEAR", "TO_DO"],
      }),
      { required: true },
    ),
    why: ph.String({ required: true }),
    sources: ph.list(ph.ref(MatchSource, { required: true }), {
      required: true,
    }),
    proof: ph.ref(
      ph.enum("MatchProof", {
        values: [
          { name: "DIRECT", description: "The sources say it." },
          { name: "INDIRECT", description: "It follows from the sources." },
          { name: "PLAN", description: "The sources only plan it." },
        ],
      }),
      { description: "How strongly the sources carry the answer." },
    ),
    settledBy: ph.ref(Maker, {
      description:
        "PERSON or CODE when the answer was theirs already and no model judged it.",
    }),
    advances: ph.String({
      description:
        "For the company's gain: the product or planned work it moves forward, in the words of its source.",
    }),
    nextStep: ph.String({
      description: "What would settle or prepare it, as one action.",
    }),
    objection: ph.String({
      description: "The strongest argument the second check found against it.",
    }),
  },
});
export const MatchPart = ph.object("MatchPart", {
  description: "A part of the company's technology and its work on the grant.",
  fields: {
    name: ph.String({ required: true }),
    does: ph.String({ required: true }),
  },
});
export const Match = ph.object("Match", {
  fields: {
    role: ph.ref(Role, { required: true }),
    verdict: ph.ref(
      ph.enum("MatchVerdict", {
        values: [
          "MATCH",
          "NO_MATCH",
          {
            name: "UNSURE",
            description:
              "Nothing speaks against it, and something is still unproven.",
          },
        ],
      }),
      { required: true },
    ),
    summary: ph.String({ required: true }),
    reasons: ph.list(ph.ref(MatchReason, { required: true }), {
      required: true,
    }),
    toMatch: ph.list(ph.String({ required: true }), { required: true }),
    model: ph.String({ required: true }),
    madeAt: ph.DateTime({ required: true }),
    callVersion: ph.Int({ required: true }),
    parts: ph.list(ph.ref(MatchPart, { required: true })),
    toBuild: ph.list(ph.String({ required: true })),
    secondCheck: ph.Boolean({
      description:
        "Whether a second ask tried to disprove every main answer. Empty on a check from before there was one.",
    }),
  },
});
export const MatchProblem = ph.object("MatchProblem", {
  fields: {
    code: ph.ref(
      ph.enum("MatchProblemCode", {
        values: [
          "NO_VAULT",
          "NO_CALL",
          "NOT_READ",
          "WRONG_DRIVE",
          "AI_RULE",
          "NOT_READABLE",
          "KEPT_TEXT",
          "SPENDING_LIMIT",
          "BAD_ANSWER",
          "MODEL_REFUSED",
          "MODEL_FAILED",
          "CHECK_FAILED",
        ],
      }),
      { required: true },
    ),
    at: ph.DateTime({ required: true }),
  },
});

export const GrantApplicationStateRoot = ph.object("GrantApplicationState", {
  fields: {
    callId: ph.PHID(),
    callVersion: ph.Int({
      required: true,
      description: "The call version we last matched.",
    }),
    changedByCall: ph.list(ph.ref(ChangedByCall, { required: true }), {
      description:
        "The items a newer call version added or changed, so the screens can mark them. One goes when a person acts on it: writes, confirms or skips its row, or judges the condition. Null on an application no call change reached since this was kept.",
    }),
    companyId: ph.PHID({ description: "Who we apply as." }),
    role: ph.ref(Role, { required: true }),
    leadName: ph.String({ description: "Set when we are a partner." }),
    stage: ph.ref(Stage, { required: true }),
    people: ph.list(ph.ref(AllowedPerson, { required: true }), {
      required: true,
      description:
        "Who may act here. Operations for people check the action's signer against this list.",
    }),
    suggestion: ph.ref(Suggestion, {
      description: "Empty when a person added the call.",
    }),
    aiRule: ph.ref(AiRuleKind, { required: true }),
    cutOff: ph.ref(CutOff, {
      description: "Which of the call's deadlines we aim for.",
    }),
    decideBy: ph.Date({ description: "When the go or no-go is due." }),
    decideByChosen: ph.Boolean({
      required: true,
      description: "A person chose the date, so jobs leave it alone.",
    }),
    judgements: ph.list(ph.ref(Judgement, { required: true }), {
      required: true,
    }),
    readingCheck: ph.ref(ReadingCheck, {
      description: "A person checked our reading of the call.",
    }),
    decision: ph.ref(GoNoGo),
    missedWhy: ph.String(),
    brief: ph.ref(Brief),
    extraItems: ph.list(ph.ref(ExtraItem, { required: true }), {
      required: true,
      description: "Asked by the lead or the funder, not in the call.",
    }),
    rows: ph.list(ph.ref(Row, { required: true }), { required: true }),
    budget: ph.list(ph.ref(BudgetLine, { required: true }), {
      required: true,
      description: "Our share only, when we are a partner.",
    }),
    requested: ph.Money(),
    checkedAt: ph.DateTime({
      description:
        "When the coded checks last ran. Emptied when a row or the budget changes.",
    }),
    findings: ph.list(ph.ref(Finding, { required: true }), { required: true }),
    notReviewed: ph.list(ph.PHID({ required: true }), {
      required: true,
      description: "Evidence the reviewer was not shown.",
    }),
    criteriaReviewed: ph.list(ph.ref(CriterionReview, { required: true }), {
      description:
        "How the package stood on each criterion at the last review. Null before a review that looked.",
    }),
    aiUses: ph.list(ph.ref(AiUse, { required: true }), { required: true }),
    packages: ph.list(ph.ref(Package, { required: true }), { required: true }),
    submission: ph.ref(Submission),
    requests: ph.list(ph.ref(FunderRequest, { required: true }), {
      required: true,
    }),
    proposedResult: ph.ref(ProposedResult),
    result: ph.ref(Result),
    closedOn: ph.Date({
      description: "Starts the period personal files are kept for.",
    }),
    keepFilesUntil: ph.Date({
      description: "From the grant contract, after a win.",
    }),
    lessons: ph.list(ph.ref(Lesson, { required: true }), { required: true }),
    matchClaim: ph.ref(
      ph.object("MatchClaim", {
        fields: {
          id: ph.OID({ required: true }),
          at: ph.DateTime({ required: true }),
        },
      }),
    ),
    match: ph.ref(Match),
    matchRequestedAt: ph.DateTime(),
    matchProblem: ph.ref(MatchProblem),
    refreshAskedAt: ph.DateTime({
      description: "Shows that a refresh is running. Emptied when done.",
    }),
    draftAskedAt: ph.DateTime({
      description: "Shows that a draft is running. Emptied when done.",
    }),
    draftStopped: ph.ref(DraftStopped, {
      description:
        "Why the last draft ended early. Emptied when a draft is asked for again, and when one reaches every item.",
    }),
    reviewAskedAt: ph.DateTime({
      description:
        "Shows that a review is running. Emptied when a review is stored, and when one ends without findings.",
    }),
    reviewStopped: ph.ref(ReviewStopped, {
      description:
        "Why the last review ended without findings. Emptied when a review is asked for again, and when one is stored.",
    }),
    writeBack: ph.ref(WriteBack, {
      description:
        "What goes back to the knowledge vault once a person approves it. Null until then, and on an application kept before this was added.",
    }),
    writeBackAskedAt: ph.DateTime({
      description:
        "Shows that an approved write-back waits to be sent. Emptied when it is sent or fails.",
    }),
  },
});

export const grantApplicationModel = defineDocumentModel({
  id: "grant-management/application",
  name: "Grant Application",
  description:
    "One application to one call: who applies and how, the go or no-go, the brief, a row for each thing to send, the budget, the checks, what was submitted and the funder's decision.",
  extension: "",
  version: 1,
  author: {
    name: "Powerhouse",
    website: "https://www.powerhouse.io/",
  },
  scopes: {
    global: {
      schema: GrantApplicationStateRoot,
      initialValue: {
        callId: null,
        callVersion: 0,
        changedByCall: null,
        companyId: null,
        role: "ALONE",
        leadName: null,
        stage: "CONSIDERING",
        people: [],
        suggestion: null,
        aiRule: "NOT_STATED",
        cutOff: null,
        decideBy: null,
        decideByChosen: false,
        judgements: [],
        readingCheck: null,
        decision: null,
        missedWhy: null,
        brief: null,
        extraItems: [],
        rows: [],
        budget: [],
        requested: null,
        checkedAt: null,
        findings: [],
        notReviewed: [],
        criteriaReviewed: null,
        aiUses: [],
        packages: [],
        submission: null,
        requests: [],
        proposedResult: null,
        result: null,
        closedOn: null,
        keepFilesUntil: null,
        lessons: [],
        matchClaim: null,
        match: null,
        matchRequestedAt: null,
        matchProblem: null,
        refreshAskedAt: null,
        draftAskedAt: null,
        draftStopped: null,
        reviewAskedAt: null,
        reviewStopped: null,
        writeBack: null,
        writeBackAskedAt: null,
      },
    },
  },
});
