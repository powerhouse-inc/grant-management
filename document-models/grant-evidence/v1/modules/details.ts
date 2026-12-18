/**
 * What the file says about itself, and how private it is. A job proposes
 * details and a person sets them. A person's fields are remembered in
 * `setByPerson`, and a job's proposal skips those.
 */
import { ph } from "document-model";
import {
  DETAIL_FIELDS,
  EvidenceKind,
  grantEvidenceModel,
} from "../definition.js";
import { AlwaysPrivate, ExpiresBeforeIssue } from "../errors.js";
import { assertPrivacy } from "./file.js";

const detailFields = {
  title: ph.String(),
  issuer: ph.String(),
  issuedOn: ph.Date(),
  validUntil: ph.Date(),
  signedBy: ph.String(),
};

function assertDates(
  issuedOn: string | null | undefined,
  validUntil: string | null | undefined,
): void {
  if (
    issuedOn != null &&
    validUntil != null &&
    Date.parse(validUntil) < Date.parse(issuedOn)
  ) {
    throw new ExpiresBeforeIssue(
      `The file can't expire on ${validUntil}, before it was issued on ${issuedOn}.`,
    );
  }
}

export const grantEvidenceDetails = grantEvidenceModel.module("details", {
  description: "Title, issuer, dates, signature and privacy labels",
  operations: ({ global }) => ({
    proposeDetails: global({
      description:
        "A job's reading of the file's details. Fields a person set stay as they are. A missing field is left alone. With the ref of the file it read, it records that the file was read.",
      input: ph.input({
        fields: {
          ...detailFields,
          readFrom: ph.String({
            description:
              "The ref of the file the job read. Left out, what was read before is left alone.",
          }),
        },
      }),
      errors: [ExpiresBeforeIssue],
      reduce(state, input) {
        const proposed = DETAIL_FIELDS.flatMap((field) => {
          const value = input[field];
          return value != null && !state.setByPerson.includes(field)
            ? [{ field, value }]
            : [];
        });
        const next = { ...state };
        for (const { field, value } of proposed) next[field] = value;
        assertDates(next.issuedOn, next.validUntil);
        for (const { field, value } of proposed) state[field] = value;
        if (input.readFrom != null) state.detailsReadFrom = input.readFrom;
      },
    }),

    setDetails: global({
      description:
        "A person sets any of the details. Null empties a field. A field left out is not changed.",
      input: ph.input({ fields: detailFields }),
      errors: [ExpiresBeforeIssue],
      reduce(state, input) {
        const given = DETAIL_FIELDS.filter(
          (field) => input[field] !== undefined,
        );
        const next = { ...state };
        for (const field of given) next[field] = input[field] ?? null;
        assertDates(next.issuedOn, next.validUntil);
        for (const field of given) {
          state[field] = next[field];
          if (!state.setByPerson.includes(field)) state.setByPerson.push(field);
        }
      },
    }),

    setPrivacy: global({
      description:
        "Change the file's kind and privacy labels. A CV or an employment form stays what it is.",
      input: ph.input({
        fields: {
          kind: ph.ref(EvidenceKind, { required: true }),
          confidential: ph.Boolean({ required: true }),
          personal: ph.Boolean({ required: true }),
        },
      }),
      errors: [AlwaysPrivate],
      reduce(state, input) {
        assertPrivacy(state.kind, input);
        state.kind = input.kind;
        state.confidential = input.confidential;
        state.personal = input.personal;
      },
    }),
  }),
});
