/**
 * How well the call fits each of our companies. A job ranks the calls that
 * are new or changed, and keeps one fit per company.
 */
import { ph } from "document-model";
import { grantCallModel } from "../definition.js";
import { EnglishWithoutBasis } from "../errors.js";

/** A two- or three-letter language code, such as "sl". */
const LANGUAGE = /^[a-z]{2,3}$/;

export const grantCallRanking = grantCallModel.module("ranking", {
  description: "How well the call fits each company",
  operations: ({ global }) => ({
    setFit: global({
      description:
        "Record how well the call fits a company, in place of that company's earlier fit.",
      input: ph.input({
        fields: {
          companyId: ph.PHID({ required: true }),
          fits: ph.Boolean({ required: true }),
          score: ph.Int({ required: true }),
          because: ph.String({ required: true }),
          callVersion: ph.Int({
            required: true,
            description: "The call version that was ranked.",
          }),
          refined: ph.Boolean(),
          english: ph.Boolean({
            description: "True when the call's English text was ranked too.",
          }),
          profile: ph.String({
            description: "A fingerprint of the profile it was ranked with.",
          }),
        },
      }),
      reduce(state, input) {
        const fit = {
          companyId: input.companyId,
          fits: input.fits,
          score: input.score,
          because: input.because,
          callVersion: input.callVersion,
          refined: input.refined ?? null,
          english: input.english ?? null,
          profile: input.profile ?? null,
        };
        const index = state.fits.findIndex(
          (each) => each.companyId === input.companyId,
        );
        if (index === -1) state.fits.push(fit);
        else state.fits[index] = fit;
      },
    }),
    setCallEnglish: global({
      description:
        "Record the call's title and summary in English, in place of an earlier translation.",
      input: ph.input({
        fields: {
          from: ph.String({ required: true }),
          title: ph.String(),
          summary: ph.String(),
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
          title: input.title ?? null,
          summary: input.summary ?? null,
          basis: input.basis,
          at: input.at,
        };
      },
    }),
  }),
});
