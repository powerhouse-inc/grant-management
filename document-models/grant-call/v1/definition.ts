/**
 * Version 1 of the Grant Call document model: its metadata, state types
 * and initial state. One per call a funder publishes.
 */
import { defineDocumentModel, ph } from "document-model";

export const CallStatus = ph.enum("CallStatus", {
  values: ["UPCOMING", "OPEN", "CLOSED", "CANCELLED"],
});

export const AiRuleKind = ph.enum("AiRuleKind", {
  description: "What the funder says about AI in an application.",
  values: ["NOT_STATED", "ALLOWED", "DISCLOSE", "BANNED"],
});

export const DateKind = ph.enum("DateKind", {
  values: ["OPENS", "CUT_OFF", "RESULT"],
});

export const AppliesTo = ph.enum("AppliesTo", {
  values: ["EVERYONE", "LEAD", "PARTNER"],
});

export const TestedFact = ph.enum("TestedFact", {
  values: [
    "COUNTRY",
    "REGION",
    "LEGAL_FORM",
    "REGISTERED_ON",
    "MAIN_ACTIVITY",
    "SIZE",
    "EMPLOYEES",
    "TURNOVER",
    "BALANCE_SHEET_TOTAL",
    "SHARE_CAPITAL",
    "RESEARCH_STAFF",
    "EARLIER_AWARD",
  ],
});

export const TestOp = ph.enum("TestOp", {
  values: ["ONE_OF", "NONE_OF", "AT_LEAST", "AT_MOST", "BETWEEN"],
});

export const CheckedBy = ph.enum("CheckedBy", {
  description: "How the funder checks a condition.",
  values: ["REGISTER", "DECLARATION", "DOCUMENT", "FUNDER_RECORDS"],
});

export const RequirementKind = ph.enum("RequirementKind", {
  values: ["ANSWER", "DOCUMENT", "DECLARATION", "BUDGET"],
});

export const LimitUnit = ph.enum("LimitUnit", {
  values: ["CHARACTERS", "WORDS", "PAGES"],
});

export const CompanySize = ph.enum("CompanySize", {
  description:
    "A company's size, as the Grant Company's SIZE fact gives it: MICRO, SMALL, MEDIUM or LARGE.",
  values: ["MICRO", "SMALL", "MEDIUM", "LARGE"],
});

export const ReadingState = ph.enum("ReadingState", {
  values: ["NOT_READ", "READ", "FAILED"],
});

const quoteFields = {
  fileId: ph.OID({
    required: true,
    description: "The file of the call the words are in.",
  }),
  page: ph.Int(),
  words: ph.String({
    required: true,
    description: "The funder's exact words.",
  }),
};

export const Quote = ph.object("Quote", { fields: quoteFields });

export const ReadingClaim = ph.object("ReadingClaim", {
  description:
    "The run that reads the open request. Another run of a reading job leaves the request to it.",
  fields: {
    askedAt: ph.DateTime({
      required: true,
      description: "The request it reads: readAskedAt when it started.",
    }),
    run: ph.String({
      required: true,
      description: "The workflow run that reads it.",
    }),
    at: ph.DateTime({
      description:
        "When the run claimed it, by the server's clock. Another run may take a claim an hour old, because the step that held it has ended. Missing on a claim made before this was kept: its request's time stands in.",
    }),
  },
});
export const QuoteInput = ph.input("QuoteInput", { fields: quoteFields });

const leftOutFields = {
  fileId: ph.OID({
    required: true,
    description: "The file of the call the reading didn't send whole.",
  }),
  pagesRead: ph.Int({
    required: true,
    description:
      "How many of its first pages the reading sent. 0 when it sent none.",
  }),
};

export const LeftOutFile = ph.object("LeftOutFile", {
  description:
    "A file of the call too long for one reading: the reading sent only its first pages, or none.",
  fields: leftOutFields,
});
export const LeftOutFileInput = ph.input("LeftOutFileInput", {
  fields: leftOutFields,
});

export const FileReadByHand = ph.object("FileReadByHand", {
  description:
    "A file of the call a person read themselves, because the reading left it out.",
  fields: {
    fileId: ph.OID({ required: true }),
    by: ph.String({
      required: true,
      description: "The address that signed the mark, in lower case.",
    }),
    at: ph.DateTime({ required: true }),
  },
});

const detailValueFields = {
  value: ph.Float({
    required: true,
    description: "The amount, the rate as a percentage, or the points.",
  }),
};

export const DetailValue = ph.object("DetailValue", {
  description:
    "A value one part of a reading gave for a detail, and its quote.",
  fields: { ...detailValueFields, source: ph.ref(Quote, { required: true }) },
});
export const DetailValueInput = ph.input("DetailValueInput", {
  fields: {
    ...detailValueFields,
    source: ph.ref(QuoteInput, { required: true }),
  },
});

const sizeRateFields = {
  size: ph.ref(CompanySize, { required: true }),
  rate: ph.Percentage({
    required: true,
    description:
      "The most the funder pays for a company of this size, as a percentage of eligible costs: 45 means up to 45%.",
  }),
};

export const SizeRate = ph.object("SizeRate", {
  description:
    "The highest funding rate a call allows for one company size, with the funder's words.",
  fields: { ...sizeRateFields, source: ph.ref(Quote, { required: true }) },
});
export const SizeRateInput = ph.input("SizeRateInput", {
  fields: {
    ...sizeRateFields,
    source: ph.ref(QuoteInput, { required: true }),
  },
});

const conflictField = {
  field: ph.String({
    required: true,
    description:
      "The detail, by its name in the state, such as fundingRate or amountMax. A rate for one company size is fundingRatesBySize and the size, such as fundingRatesBySize.SMALL.",
  }),
};

export const DetailConflict = ph.object("DetailConflict", {
  description:
    "A detail on which two parts of a reading gave different proven values. The first part's value was kept.",
  fields: {
    ...conflictField,
    kept: ph.ref(DetailValue, { required: true }),
    others: ph.list(ph.ref(DetailValue, { required: true }), {
      required: true,
      description: "The other values later parts gave, once each.",
    }),
  },
});
export const DetailConflictInput = ph.input("DetailConflictInput", {
  fields: {
    ...conflictField,
    kept: ph.ref(DetailValueInput, { required: true }),
    others: ph.list(ph.ref(DetailValueInput, { required: true }), {
      required: true,
    }),
  },
});

export const AiRule = ph.object("AiRule", {
  fields: {
    rule: ph.ref(AiRuleKind, { required: true }),
    source: ph.ref(Quote),
  },
});
export const AiRuleInput = ph.input("AiRuleInput", {
  fields: {
    rule: ph.ref(AiRuleKind, { required: true }),
    source: ph.ref(QuoteInput),
  },
});

export const CallDate = ph.object("CallDate", {
  fields: {
    id: ph.OID({ required: true }),
    kind: ph.ref(DateKind, { required: true }),
    at: ph.DateTime({ required: true }),
    timeKnown: ph.Boolean({
      required: true,
      description: "False when the call gives a day without a time of day.",
    }),
    timeZone: ph.String({
      required: true,
      description: "The funder's time zone, such as Europe/Vienna.",
    }),
    source: ph.ref(Quote),
    corrected: ph.Boolean({
      required: true,
      description: "A person fixed it. Jobs leave it as it is.",
    }),
    gone: ph.Boolean({
      required: true,
      description: "The call no longer gives this date.",
    }),
  },
});

export const CallFile = ph.object("CallFile", {
  fields: {
    id: ph.OID({ required: true }),
    name: ph.String({ required: true }),
    url: ph.URL(),
    copy: ph.AttachmentRef(),
    copiedAt: ph.DateTime(),
    pages: ph.Int({ description: "How many pages have text." }),
    problem: ph.String({
      description: "Why the file couldn't be fetched or read.",
    }),
  },
});

const factTestFields = {
  fact: ph.ref(TestedFact, { required: true }),
  year: ph.Int(),
  op: ph.ref(TestOp, { required: true }),
  values: ph.list(ph.String({ required: true }), { required: true }),
};

export const FactTest = ph.object("FactTest", { fields: factTestFields });
export const FactTestInput = ph.input("FactTestInput", {
  fields: factTestFields,
});

/** What every numbered item carries besides its own content. */
const itemMarks = {
  corrected: ph.Boolean({
    required: true,
    description: "A person fixed or added it. A new reading keeps it.",
  }),
  gone: ph.Boolean({
    required: true,
    description: "Dropped by a later version of the call.",
  }),
  changedIn: ph.Int({
    required: true,
    description: "The call version that last changed it.",
  }),
};

export const Condition = ph.object("Condition", {
  fields: {
    id: ph.OID({ required: true }),
    number: ph.String({
      required: true,
      description: 'As printed, such as "4.2.5".',
    }),
    text: ph.String({ required: true }),
    appliesTo: ph.ref(AppliesTo, { required: true }),
    test: ph.ref(FactTest, {
      description: "Present when code can decide the condition.",
    }),
    checkedBy: ph.ref(CheckedBy, { required: true }),
    group: ph.String({
      description: "Calls in one group exclude each other.",
    }),
    source: ph.ref(Quote, { required: true }),
    ...itemMarks,
  },
});
export const ConditionInput = ph.input("ConditionInput", {
  fields: {
    id: ph.OID({ required: true }),
    number: ph.String({ required: true }),
    text: ph.String({ required: true }),
    appliesTo: ph.ref(AppliesTo, { required: true }),
    test: ph.ref(FactTestInput),
    checkedBy: ph.ref(CheckedBy, { required: true }),
    group: ph.String(),
    source: ph.ref(QuoteInput, { required: true }),
  },
});

export const Requirement = ph.object("Requirement", {
  fields: {
    id: ph.OID({ required: true }),
    number: ph.String({ required: true }),
    text: ph.String({ required: true }),
    kind: ph.ref(RequirementKind, { required: true }),
    mandatory: ph.Boolean({ required: true }),
    formFileId: ph.OID({
      description: "The funder's own form this belongs in.",
    }),
    limit: ph.Int(),
    limitUnit: ph.ref(LimitUnit),
    copies: ph.Int({ description: "Such as three offers." }),
    maxAgeDays: ph.Int(),
    formats: ph.list(ph.String({ required: true }), { required: true }),
    source: ph.ref(Quote, { required: true }),
    ...itemMarks,
  },
});
export const RequirementInput = ph.input("RequirementInput", {
  fields: {
    id: ph.OID({ required: true }),
    number: ph.String({ required: true }),
    text: ph.String({ required: true }),
    kind: ph.ref(RequirementKind, { required: true }),
    mandatory: ph.Boolean({ required: true }),
    formFileId: ph.OID(),
    limit: ph.Int(),
    limitUnit: ph.ref(LimitUnit),
    copies: ph.Int(),
    maxAgeDays: ph.Int(),
    formats: ph.list(ph.String({ required: true }), { required: true }),
    source: ph.ref(QuoteInput, { required: true }),
  },
});

export const Criterion = ph.object("Criterion", {
  fields: {
    id: ph.OID({ required: true }),
    number: ph.String({ required: true }),
    name: ph.String({ required: true }),
    maxPoints: ph.Float(),
    threshold: ph.Float(),
    source: ph.ref(Quote, { required: true }),
    ...itemMarks,
  },
});
export const CriterionInput = ph.input("CriterionInput", {
  fields: {
    id: ph.OID({ required: true }),
    number: ph.String({ required: true }),
    name: ph.String({ required: true }),
    maxPoints: ph.Float(),
    threshold: ph.Float(),
    source: ph.ref(QuoteInput, { required: true }),
  },
});

export const Fit = ph.object("Fit", {
  fields: {
    companyId: ph.PHID({ required: true }),
    fits: ph.Boolean({ required: true }),
    score: ph.Int({
      required: true,
      description:
        "Only orders the suggestions. Never shown, because it would read as a chance of winning.",
    }),
    because: ph.String({ required: true }),
    callVersion: ph.Int({ required: true }),
    refined: ph.Boolean(),
    english: ph.Boolean({
      description:
        "True when the call's English text was ranked too. A call whose English came later is ranked again.",
    }),
    profile: ph.String({
      description:
        "A fingerprint of the company's profile it was ranked with (ADR 0056). When the profile changes, the call is ranked again.",
    }),
  },
});

export const CallEnglish = ph.object("CallEnglish", {
  description:
    "The call's title and summary in English, so ranking can compare a call in any language (ADR 0040).",
  fields: {
    from: ph.String({
      required: true,
      description:
        "The language the title and summary are in, as a two-letter code. 'en' when they were English already.",
    }),
    title: ph.String(),
    summary: ph.String(),
    basis: ph.String({
      required: true,
      description:
        "A fingerprint of the title and summary it translates. When they change, it no longer counts.",
    }),
    at: ph.DateTime({ required: true }),
  },
});

const pastAwardFields = {
  id: ph.OID({ required: true }),
  company: ph.String({ required: true }),
  project: ph.String(),
  amount: ph.Money(),
  year: ph.Int(),
  url: ph.URL({ required: true }),
  page: ph.Int(),
};

export const PastAward = ph.object("PastAward", { fields: pastAwardFields });
export const PastAwardInput = ph.input("PastAwardInput", {
  fields: pastAwardFields,
});

export const CallChange = ph.object("CallChange", {
  fields: {
    id: ph.OID({ required: true }),
    at: ph.DateTime({ required: true }),
    what: ph.String({ required: true }),
    before: ph.String(),
    after: ph.String(),
  },
});

export const CallPointKind = ph.enum("CallPointKind", {
  description:
    "What a sentence of the call says about what the funder wants: an aim, what it pays for, what it doesn't, how it decides, a project or company it funded, or a technology it names.",
  values: [
    "AIM",
    "FUNDED",
    "NOT_FUNDED",
    "HOW_DECIDED",
    "PAST_WINNER",
    "TECHNOLOGY",
  ],
});

const callPointFields = {
  kind: ph.ref(CallPointKind, { required: true }),
  text: ph.String({
    required: true,
    description: "The point in one plain English sentence.",
  }),
};

export const CallPoint = ph.object("CallPoint", {
  description:
    "Something the call says about what the funder wants, which no numbered item carries, with the funder's words.",
  fields: { ...callPointFields, source: ph.ref(Quote, { required: true }) },
});
export const CallPointInput = ph.input("CallPointInput", {
  fields: {
    ...callPointFields,
    source: ph.ref(QuoteInput, { required: true }),
  },
});

/**
 * The details a job reads and a person corrects. A name goes in
 * `setByPerson` once a person set the field, beside `aiRule`.
 */
export const DETAIL_FIELDS = [
  "externalId",
  "sourceId",
  "title",
  "funder",
  "programme",
  "url",
  "summary",
  "languages",
  "status",
  "rolling",
  "amountMin",
  "amountMax",
  "currency",
  "fundingRate",
  "threshold",
] as const;

/** The details that always hold a value, so nobody can empty them. */
export const REQUIRED_DETAIL_FIELDS: readonly string[] = [
  "languages",
  "status",
  "rolling",
];

export const GrantCallState = ph.object("GrantCallState", {
  fields: {
    externalId: ph.String({
      description: "The source's id of the call. Prevents duplicates.",
    }),
    sourceId: ph.PHID({ description: "The source the call was found in." }),
    title: ph.String(),
    funder: ph.String(),
    programme: ph.String({ description: "Recognises a reopened call." }),
    url: ph.URL(),
    summary: ph.String({ description: "What ranking uses." }),
    languages: ph.list(ph.String({ required: true }), { required: true }),
    status: ph.ref(CallStatus, { required: true }),
    rolling: ph.Boolean({
      required: true,
      description: "Open all year, with no deadline.",
    }),
    amountMin: ph.Money(),
    amountMax: ph.Money(),
    currency: ph.Currency(),
    fundingRate: ph.Percentage({
      description:
        "The share of eligible costs the funder pays, as a percentage: 70 means 70%.",
    }),
    fundingRatesBySize: ph.list(ph.ref(SizeRate, { required: true }), {
      description:
        "The highest funding rate for each company size, when the call sets one by size, such as up to 45% for small companies and up to 25% for large ones. One per size. Replaced by every reading, unless a person set them (setByPerson holds fundingRatesBySize). Null on a call not read since this was kept.",
    }),
    aiRule: ph.ref(AiRule),
    dates: ph.list(ph.ref(CallDate, { required: true }), { required: true }),
    files: ph.list(ph.ref(CallFile, { required: true }), { required: true }),
    fetchAskedAt: ph.DateTime({
      description:
        "When the files were last asked to be fetched again. Emptied once every file the fetch waits for has answered.",
    }),
    fetchWaitsFor: ph.list(ph.OID({ required: true }), {
      required: true,
      description:
        "The files a requested fetch has not heard from yet. Empty when no fetch is running.",
    }),
    conditions: ph.list(ph.ref(Condition, { required: true }), {
      required: true,
    }),
    requirements: ph.list(ph.ref(Requirement, { required: true }), {
      required: true,
    }),
    criteria: ph.list(ph.ref(Criterion, { required: true }), {
      required: true,
    }),
    threshold: ph.Float({ description: "The points needed to pass." }),
    points: ph.list(ph.ref(CallPoint, { required: true }), {
      description:
        "What the funder wants, beside the numbered items. Replaced by every reading that looked for it. Null on a call not read since this was kept.",
    }),
    reading: ph.ref(ReadingState, { required: true }),
    readAskedAt: ph.DateTime({
      description:
        "When a reading was last asked for. Emptied when a reading answers that request.",
    }),
    readWith: ph.String({ description: "The model that read the call." }),
    readingProblem: ph.String({
      description:
        "Why the last reading failed, as the reading job's code, such as BAD_ANSWER. Emptied by a reading that succeeds or will be tried again.",
    }),
    leftOut: ph.list(ph.ref(LeftOutFile, { required: true }), {
      description:
        "The files the last reading sent only in part, or not at all, because they didn't fit in one reading. Empty when it sent everything. Null on a call not read since this was kept.",
    }),
    filesReadByHand: ph.list(ph.ref(FileReadByHand, { required: true }), {
      description:
        "The files a person read themselves, one mark each, the latest. A new copy of a file forgets its mark. Null on a call nobody marked a file of since this was kept.",
    }),
    conflicts: ph.list(ph.ref(DetailConflict, { required: true }), {
      description:
        "The details on which the parts of the last reading disagreed, with the value kept and the others. Replaced by every reading. Null on a call not read since this was kept.",
    }),
    readingBy: ph.ref(ReadingClaim, {
      description:
        "The run reading the open request, so a second run started by another trigger doesn't read it again.",
    }),
    version: ph.Int({
      required: true,
      description:
        "Goes up only when dates, the AI rule or numbered items change.",
    }),
    fits: ph.list(ph.ref(Fit, { required: true }), {
      required: true,
      description: "One per company.",
    }),
    english: ph.ref(CallEnglish, {
      description: "Empty until a job finds the call isn't in English.",
    }),
    pastAwards: ph.list(ph.ref(PastAward, { required: true }), {
      required: true,
      description: "At most 50, closest first.",
    }),
    changes: ph.list(ph.ref(CallChange, { required: true }), {
      required: true,
    }),
    setByPerson: ph.list(ph.String({ required: true }), {
      required: true,
      description: "Names of fields a person set. Jobs leave them alone.",
    }),
  },
});

export const grantCallModel = defineDocumentModel({
  id: "grant-management/call",
  name: "Grant Call",
  description:
    "One funder's call for applications: its dates, files, rule on AI, and the numbered conditions, required items and criteria read from it.",
  extension: "",
  version: 1,
  author: {
    name: "Powerhouse",
    website: "https://www.powerhouse.io/",
  },
  scopes: {
    global: {
      schema: GrantCallState,
      initialValue: {
        externalId: null,
        sourceId: null,
        title: null,
        funder: null,
        programme: null,
        url: null,
        summary: null,
        languages: [],
        status: "UPCOMING",
        rolling: false,
        amountMin: null,
        amountMax: null,
        currency: null,
        fundingRate: null,
        fundingRatesBySize: null,
        aiRule: null,
        dates: [],
        files: [],
        fetchAskedAt: null,
        fetchWaitsFor: [],
        conditions: [],
        requirements: [],
        criteria: [],
        threshold: null,
        points: null,
        reading: "NOT_READ",
        readAskedAt: null,
        readWith: null,
        readingProblem: null,
        leftOut: null,
        filesReadByHand: null,
        conflicts: null,
        readingBy: null,
        version: 0,
        fits: [],
        english: null,
        pastAwards: [],
        changes: [],
        setByPerson: [],
      },
    },
  },
});
