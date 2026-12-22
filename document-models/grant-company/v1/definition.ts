/**
 * Version 1 of the Grant Company document model: its metadata, state types
 * and initial state. One per company we might apply as. Facts are a list, so
 * every value carries a source and a missing one can become a question.
 */
import { defineDocumentModel, ph } from "document-model";

export const FactKey = ph.enum("FactKey", {
  values: [
    "NAME",
    "TAX_NUMBER",
    "REGISTRATION_NUMBER",
    { name: "PARTICIPANT_CODE", description: "The EU's PIC: nine digits." },
    { name: "COUNTRY", description: "Two capital letters, such as SI." },
    "REGION",
    "ADDRESS",
    "LEGAL_FORM",
    { name: "REGISTERED_ON", description: "A day, as YYYY-MM-DD." },
    "MAIN_ACTIVITY",
    {
      name: "SIZE",
      description: "MICRO, SMALL, MEDIUM or LARGE, entered by a person.",
    },
    "EMPLOYEES",
    "TURNOVER",
    "BALANCE_SHEET_TOTAL",
    "SHARE_CAPITAL",
    "RESEARCH_STAFF",
    {
      name: "CODE_PAGE",
      description:
        "Where the company's code is public: a GitHub address of an organisation or a repository.",
    },
    { name: "OTHER", description: "Named by the fact's label." },
  ],
});

export const SourceKind = ph.enum("SourceKind", {
  values: ["EVIDENCE", "VAULT", "CALL", "WEB", "PERSON"],
});

const sourceRefFields = {
  kind: ph.ref(SourceKind, { required: true }),
  documentId: ph.PHID({
    description: "An evidence document, a vault note or a call.",
  }),
  fileId: ph.OID({ description: "Which file of a call." }),
  url: ph.URL(),
  page: ph.Int(),
  quote: ph.String({ description: "Exact words, checked by code." }),
  seenAt: ph.DateTime({ required: true }),
};

export const SourceRef = ph.object("SourceRef", { fields: sourceRefFields });
export const SourceRefInput = ph.input("SourceRefInput", {
  fields: sourceRefFields,
});

export const FactMaker = ph.enum("FactMaker", {
  values: [
    { name: "MODEL", description: "A job's model found it." },
    { name: "PERSON", description: "A person entered it." },
  ],
});

export const FactsOutcomeKind = ph.enum("FactsOutcomeKind", {
  values: [
    { name: "FOUND", description: "Facts were set. The count says how many." },
    { name: "NOTHING_FOUND", description: "The material held none of them." },
    {
      name: "NOTHING_TO_READ",
      description: "No file or note it may read held text.",
    },
    { name: "NOTHING_MISSING", description: "Every fact had a value." },
    { name: "STOPPED", description: "Stopped before it ended. See reason." },
  ],
});

export const FactsOutcome = ph.object("FactsOutcome", {
  fields: {
    at: ph.DateTime({ required: true }),
    outcome: ph.ref(FactsOutcomeKind, { required: true }),
    count: ph.Int({ description: "How many facts were set." }),
    reason: ph.String({
      description: "Why it stopped, as a short code such as SPENDING_LIMIT.",
    }),
  },
});

export const Fact = ph.object("Fact", {
  fields: {
    id: ph.OID({ required: true }),
    key: ph.ref(FactKey, { required: true }),
    label: ph.String({ description: "Shown when the key is OTHER." }),
    year: ph.Int({ description: "For yearly figures." }),
    value: ph.String({ required: true }),
    source: ph.ref(SourceRef, { required: true }),
    confirmedBy: ph.EthereumAddress({
      description: "Empty until a person agrees.",
    }),
    madeBy: ph.ref(FactMaker, {
      description:
        "Who found the value. Empty in older facts: then a source other than PERSON means a model.",
    }),
    edited: ph.Boolean({
      description:
        "True once a person changed a value a model found. It stays the model's.",
    }),
  },
});

export const ProfileKind = ph.enum("ProfileKind", {
  values: [
    { name: "BUILDS", description: "A product or a technology it has." },
    { name: "DONE", description: "Work it finished, or who uses it." },
    { name: "PLANS", description: "Work it plans or is after." },
  ],
});

const profileLineFields = {
  id: ph.OID({ required: true }),
  kind: ph.ref(ProfileKind, { required: true }),
  text: ph.String({ required: true, description: "One English sentence." }),
};

export const ProfileLine = ph.object("ProfileLine", {
  fields: {
    ...profileLineFields,
    sources: ph.list(ph.ref(SourceRef, { required: true }), {
      required: true,
      description: "The vault notes it rests on, with their words.",
    }),
  },
});

export const ProfileLineInput = ph.input("ProfileLineInput", {
  fields: {
    ...profileLineFields,
    sources: ph.list(ph.ref(SourceRefInput, { required: true }), {
      required: true,
    }),
  },
});

export const CompanyProfile = ph.object("CompanyProfile", {
  description:
    "What the company builds, has done and plans, read from the vault and confirmed by a person (ADR 0056).",
  fields: {
    lines: ph.list(ph.ref(ProfileLine, { required: true }), {
      required: true,
    }),
    confirmedBy: ph.EthereumAddress({ required: true }),
    confirmedAt: ph.DateTime({ required: true }),
  },
});

export const ProposedProfile = ph.object("ProposedProfile", {
  description:
    "A whole profile a job proposes. Nothing uses it before a person confirms it.",
  fields: {
    lines: ph.list(ph.ref(ProfileLine, { required: true }), {
      required: true,
    }),
    at: ph.DateTime({ required: true }),
  },
});

export const Award = ph.object("Award", {
  fields: {
    id: ph.OID({ required: true }),
    programme: ph.String({ required: true }),
    project: ph.String({ required: true }),
    awardedOn: ph.Date({ required: true }),
    amount: ph.Money(),
    currency: ph.Currency(),
    source: ph.ref(SourceRef, { required: true }),
  },
});

export const CompanyEnglish = ph.object("CompanyEnglish", {
  description:
    "What the company does and has done, in English, so ranking can compare it with a call in any language (ADR 0040). Ranking reads it; nothing shows it.",
  fields: {
    from: ph.String({
      required: true,
      description:
        "The language it was in, as a two-letter code. 'en' when it was English already.",
    }),
    text: ph.String({ required: true }),
    basis: ph.String({
      required: true,
      description:
        "A fingerprint of the facts and projects it translates. When they change, it no longer counts.",
    }),
    at: ph.DateTime({ required: true }),
  },
});

export const Signer = ph.object("Signer", {
  fields: {
    id: ph.OID({ required: true }),
    name: ph.String({ required: true }),
    role: ph.String(),
  },
});

export const grantCompanyModel = defineDocumentModel({
  id: "grant-management/company",
  name: "Grant Company",
  description:
    "A company we might apply as: its facts with their sources, the grants it has received and who may sign for it.",
  extension: "",
  version: 1,
  author: {
    name: "Powerhouse",
    website: "https://www.powerhouse.io/",
  },
  scopes: {
    global: {
      schema: ph.object("GrantCompanyState", {
        fields: {
          facts: ph.list(ph.ref(Fact, { required: true }), { required: true }),
          awards: ph.list(ph.ref(Award, { required: true }), {
            required: true,
            description: "Grants this company has received.",
          }),
          signers: ph.list(ph.ref(Signer, { required: true }), {
            required: true,
            description: "Who may sign for it.",
          }),
          factsAskedAt: ph.DateTime({
            description: "Shows 'looking'. Emptied when done.",
          }),
          factsOutcome: ph.ref(FactsOutcome, {
            description:
              "How the last search for facts ended. Emptied when a new one is asked for.",
          }),
          english: ph.ref(CompanyEnglish, {
            description:
              "Empty until a job finds what the company does isn't in English.",
          }),
          profile: ph.ref(CompanyProfile, {
            description: "Empty until a person confirms one.",
          }),
          proposedProfile: ph.ref(ProposedProfile, {
            description: "Waits for a person. Emptied when they answer.",
          }),
          profileAskedAt: ph.DateTime({
            description: "Shows 'looking'. Emptied when done.",
          }),
          profileOutcome: ph.ref(FactsOutcome, {
            description: "How the last look for a profile ended.",
          }),
          profileBasis: ph.String({
            description:
              "A fingerprint of the notes the last look read. The next one asks a model only when they changed.",
          }),
          profileLeftOut: ph.list(ph.PHID({ required: true }), {
            description: "Vault notes a person left out of the profile.",
          }),
        },
      }),
      initialValue: {
        facts: [],
        awards: [],
        signers: [],
        factsAskedAt: null,
        factsOutcome: null,
        english: null,
        profile: null,
        proposedProfile: null,
        profileAskedAt: null,
        profileOutcome: null,
        profileBasis: null,
        profileLeftOut: null,
      },
    },
  },
});
