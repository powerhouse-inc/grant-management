/**
 * Grants the company has received. They can rule a call out, and they bound
 * what a new budget may ask for.
 */
import { ph } from "document-model";
import { grantCompanyModel, SourceRefInput } from "../definition.js";
import { AwardNotFound, InvalidAmount } from "../errors.js";

export const grantCompanyAwards = grantCompanyModel.module("awards", {
  description: "Grants this company has received",
  operations: ({ global }) => ({
    setAward: global({
      description: "Add an award, or change the one with this id.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          programme: ph.String({ required: true }),
          project: ph.String({ required: true }),
          awardedOn: ph.Date({ required: true }),
          amount: ph.Money(),
          currency: ph.Currency(),
          source: ph.ref(SourceRefInput, { required: true }),
        },
      }),
      errors: [InvalidAmount],
      reduce(state, input, { errors }) {
        if (
          input.amount != null &&
          !(Number.isFinite(input.amount) && input.amount >= 0)
        ) {
          throw new errors.InvalidAmount(
            "An award's amount can't be negative.",
          );
        }
        const award = {
          id: input.id,
          programme: input.programme,
          project: input.project,
          awardedOn: input.awardedOn,
          amount: input.amount ?? null,
          currency: input.currency ?? null,
          source: {
            kind: input.source.kind,
            documentId: input.source.documentId ?? null,
            fileId: input.source.fileId ?? null,
            url: input.source.url ?? null,
            page: input.source.page ?? null,
            quote: input.source.quote ?? null,
            seenAt: input.source.seenAt,
          },
        };
        const index = state.awards.findIndex((each) => each.id === input.id);
        if (index === -1) state.awards.push(award);
        else state.awards[index] = award;
      },
    }),

    removeAward: global({
      description: "Remove an award.",
      input: ph.input({ fields: { id: ph.OID({ required: true }) } }),
      errors: [AwardNotFound],
      reduce(state, input, { errors }) {
        const awards = state.awards.filter((award) => award.id !== input.id);
        if (awards.length === state.awards.length) {
          throw new errors.AwardNotFound(`No award has id ${input.id}.`);
        }
        state.awards = awards;
      },
    }),
  }),
});
