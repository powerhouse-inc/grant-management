/**
 * Version 1 of the Grant Settings document model: its metadata, state types
 * and initial state. One per company drive.
 */
import { defineDocumentModel, ph } from "document-model";

export const Person = ph.object("Person", {
  fields: {
    id: ph.OID({ required: true }),
    name: ph.String({ required: true }),
    address: ph.EthereumAddress(),
    email: ph.EmailAddress(),
    mayDecide: ph.Boolean({ required: true }),
  },
});

export const KeptItem = ph.object("KeptItem", {
  fields: {
    id: ph.OID({ required: true }),
    documentId: ph.PHID(),
    text: ph.String(),
    addedBy: ph.EthereumAddress({ required: true }),
    addedAt: ph.DateTime({ required: true }),
  },
});

export const MonthSpending = ph.object("MonthSpending", {
  fields: {
    month: ph.String({ required: true }),
    eur: ph.Money({ required: true }),
  },
});

export const ModelProblemWhy = ph.enum("ModelProblemWhy", {
  values: ["KEY_REFUSED", "NO_CREDIT", "MODEL_NOT_FOUND"],
  description:
    "Why the model service refused a job: the key was refused, the account has no credit, or the model name isn't known.",
});

export const ModelProblem = ph.object("ModelProblem", {
  fields: {
    why: ph.ref(ModelProblemWhy, { required: true }),
    status: ph.Int({
      required: true,
      description: "The HTTP status the model service answered.",
    }),
    at: ph.DateTime({ required: true }),
  },
});

const PendingErasure = ph.object("PendingErasure", {
  fields: {
    documentId: ph.PHID({ required: true }),
    name: ph.String({ required: true }),
    deletedAt: ph.DateTime({ required: true }),
    why: ph.String({ required: true }),
    asking: ph.Boolean({
      description:
        "True while Clean up is still asking the server to erase the document. It is written before the delete, so a job cut off midway still leaves the reminder.",
    }),
  },
});

export const grantSettingsModel = defineDocumentModel({
  id: "grant-management/settings",
  name: "Grant Settings",
  description:
    "The people who work on grants, what AI models may read, and the monthly AI spending limit of one company drive.",
  extension: "",
  version: 1,
  author: {
    name: "Powerhouse",
    website: "https://www.powerhouse.io/",
  },
  scopes: {
    global: {
      schema: ph.object("GrantSettingsState", {
        fields: {
          people: ph.list(ph.ref(Person, { required: true }), {
            required: true,
            description:
              "Copied to each application. Emails receive the daily reminder.",
          }),
          vaultDriveId: ph.PHID({
            description: "The knowledge vault drive that facts are found in.",
          }),
          approvedTopics: ph.list(ph.String({ required: true }), {
            required: true,
            description:
              "A vault note is readable by AI only when every one of its topics is here. Starts empty, so nothing is readable.",
          }),
          keptFromModels: ph.list(ph.ref(KeptItem, { required: true }), {
            required: true,
            description: "Exceptions within approved topics.",
          }),
          suggesting: ph.Boolean({
            required: true,
            description:
              "On from the start, while suggestions are on trial (ADR 0046). A decider can turn it off; while off, no suggestions are made.",
          }),
          monthlyLimitEur: ph.Money({
            required: true,
            description: "AI stops when a month's spending reaches this.",
          }),
          pendingErasures: ph.list(ph.ref(PendingErasure, { required: true })),
          spending: ph.list(ph.ref(MonthSpending, { required: true }), {
            required: true,
          }),
          modelProblem: ph.ref(ModelProblem, {
            description:
              "Set when the model service refused a job, so the screens can say why AI jobs stopped. Cleared when a model answers again.",
          }),
          remindedOn: ph.Date({
            description:
              "The day, in our zone and stored as midnight UTC, that Remind last prepared this drive's mail. No second one is prepared that day.",
          }),
        },
      }),
      initialValue: {
        people: [],
        vaultDriveId: null,
        approvedTopics: [],
        keptFromModels: [],
        suggesting: true,
        monthlyLimitEur: 100,
        pendingErasures: [],
        spending: [],
        modelProblem: null,
        remindedOn: null,
      },
    },
  },
});
