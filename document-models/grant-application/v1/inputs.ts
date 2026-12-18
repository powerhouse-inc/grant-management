/**
 * Named inputs that several Grant Application operations share. An input
 * can't reference a state object, so each mirrors one.
 */
import { ph } from "document-model";
import { SourceKind, WriteBackPartKind } from "./definition.js";

export const CutOffInput = ph.input("CutOffInput", {
  description: "The deadline of the call that we aim for.",
  fields: {
    dateId: ph.OID({ required: true }),
    at: ph.DateTime({ required: true }),
    timeKnown: ph.Boolean({ required: true }),
    timeZone: ph.String({ required: true }),
  },
});

export const AllowedPersonInput = ph.input("AllowedPersonInput", {
  description: "A person who may act on the application.",
  fields: {
    address: ph.EthereumAddress({ required: true }),
    name: ph.String({ required: true }),
    mayDecide: ph.Boolean({ required: true }),
  },
});

export const SuggestionInput = ph.input("SuggestionInput", {
  fields: {
    on: ph.Date({ required: true }),
    because: ph.String({ required: true }),
  },
});

export const SourceRefInput = ph.input("SourceRefInput", {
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

export const StatementInput = ph.input("StatementInput", {
  description:
    "One claim of an answer. Who made it is never an input: the operation decides.",
  fields: {
    id: ph.OID({ required: true }),
    text: ph.String({ required: true }),
    sources: ph.list(ph.ref(SourceRefInput, { required: true }), {
      required: true,
    }),
  },
});

export const FileRefInput = ph.input("FileRefInput", {
  fields: {
    ref: ph.AttachmentRef({ required: true }),
    name: ph.String({ required: true }),
    mimeType: ph.String({ required: true }),
  },
});

export const PointsInput = ph.input("PointsInput", {
  fields: {
    id: ph.OID({ required: true }),
    criterionId: ph.OID({ required: true }),
    points: ph.Float(),
    comment: ph.String(),
  },
});

export const WriteBackPartInput = ph.input("WriteBackPartInput", {
  description:
    "One part of a write-back, as a person approves it. Whether AI wrote it is never an input: the operation decides.",
  fields: {
    kind: ph.ref(WriteBackPartKind, { required: true }),
    fromId: ph.OID({
      description:
        "The row or the lesson. Left out for the brief and the decision.",
    }),
    heading: ph.String({ required: true }),
    text: ph.String({ required: true }),
  },
});
