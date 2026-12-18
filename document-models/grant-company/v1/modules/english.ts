/**
 * What the company does, in English. A job translates it when it isn't, so
 * ranking can compare the company with a call in any language (ADR 0040).
 */
import { ph } from "document-model";
import { grantCompanyModel } from "../definition.js";
import { EnglishWithoutBasis } from "../errors.js";

/** A two- or three-letter language code, such as "sl". */
const LANGUAGE = /^[a-z]{2,3}$/;

export const grantCompanyEnglish = grantCompanyModel.module("english", {
  description: "What the company does, in English, for ranking",
  operations: ({ global }) => ({
    setCompanyEnglish: global({
      description:
        "Record what the company does in English, in place of an earlier translation.",
      input: ph.input({
        fields: {
          from: ph.String({ required: true }),
          text: ph.String({ required: true }),
          basis: ph.String({ required: true }),
          at: ph.DateTime({ required: true }),
        },
      }),
      errors: [EnglishWithoutBasis],
      reduce(state, input) {
        if (input.basis.trim() === "" || !LANGUAGE.test(input.from))
          throw new EnglishWithoutBasis(
            "A translation needs the fingerprint of what it translates and a two-letter language.",
          );
        state.english = {
          from: input.from,
          text: input.text,
          basis: input.basis,
          at: input.at,
        };
      },
    }),
  }),
});
