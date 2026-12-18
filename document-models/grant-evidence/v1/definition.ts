/**
 * Version 1 of the Grant Evidence document model: its metadata, state types
 * and initial state. One per file, because one certificate serves many
 * applications.
 */
import { defineDocumentModel, ph } from "document-model";

export const EvidenceKind = ph.enum("EvidenceKind", {
  values: [
    "REGISTER_EXTRACT",
    "ACCOUNTS",
    "TAX_CERTIFICATE",
    "OFFER",
    "CONTRACT",
    "LETTER",
    "CV",
    "EMPLOYMENT_FORM",
    "FILLED_FORM",
    "SIGNED_FORM",
    "PAST_APPLICATION",
    "FUNDER_LETTER",
    "OTHER",
  ],
});

export const FileRef = ph.object("FileRef", {
  fields: {
    ref: ph.AttachmentRef({ required: true }),
    name: ph.String({ required: true }),
    mimeType: ph.String({ required: true }),
  },
});

export const FileRefInput = ph.input("FileRefInput", {
  fields: {
    ref: ph.AttachmentRef({ required: true }),
    name: ph.String({ required: true }),
    mimeType: ph.String({ required: true }),
  },
});

/** The fields a job proposes and a person sets. Their names go in `setByPerson`. */
export const DETAIL_FIELDS = [
  "title",
  "issuer",
  "issuedOn",
  "validUntil",
  "signedBy",
] as const;

export const grantEvidenceModel = defineDocumentModel({
  id: "grant-management/evidence",
  name: "Grant Evidence",
  description:
    "One file kept as evidence: what kind it is, how private it is, and when it was issued and expires.",
  extension: "",
  version: 1,
  author: {
    name: "Powerhouse",
    website: "https://www.powerhouse.io/",
  },
  scopes: {
    global: {
      schema: ph.object("GrantEvidenceState", {
        fields: {
          file: ph.ref(FileRef),
          addedAt: ph.DateTime({
            description:
              "When the first file was added. Dates the deletion of a personal file no application ever used.",
          }),
          kind: ph.ref(EvidenceKind),
          confidential: ph.Boolean({
            required: true,
            description:
              "A confidential file never reaches an AI model. Starts true.",
          }),
          personal: ph.Boolean({
            required: true,
            description: "Always true for a CV or an employment form.",
          }),
          title: ph.String(),
          issuer: ph.String({
            description: "Who issued it. Three offers need three suppliers.",
          }),
          issuedOn: ph.Date(),
          validUntil: ph.Date(),
          signedBy: ph.String(),
          readAskedAt: ph.DateTime({
            description: "Shows 'reading'. Emptied when done.",
          }),
          detailsReadFrom: ph.String({
            description:
              "The ref of the file a job last read the details and facts from. A job reads each file once, so an event it gets again asks no model.",
          }),
          pages: ph.Int({ description: "How many pages have text." }),
          problem: ph.String({
            description:
              "Why the file couldn't be read, such as a scan without text.",
          }),
          setByPerson: ph.list(ph.String({ required: true }), {
            required: true,
            description: "Names of fields a person set. Jobs leave them alone.",
          }),
        },
      }),
      initialValue: {
        file: null,
        addedAt: null,
        kind: null,
        confidential: true,
        personal: false,
        title: null,
        issuer: null,
        issuedOn: null,
        validUntil: null,
        signedBy: null,
        readAskedAt: null,
        detailsReadFrom: null,
        pages: null,
        problem: null,
        setByPerson: [],
      },
    },
  },
});
