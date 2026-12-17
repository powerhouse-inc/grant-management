/**
 * How well the call fits each of our companies. A job ranks the calls that
 * are new or changed, and keeps one fit per company.
 */
import { ph } from "document-model";
import { grantCallModel } from "../definition.js";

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
        },
      }),
      reduce(state, input) {
        const fit = {
          companyId: input.companyId,
          fits: input.fits,
          score: input.score,
          because: input.because,
          callVersion: input.callVersion,
        };
        const index = state.fits.findIndex(
          (each) => each.companyId === input.companyId,
        );
        if (index === -1) state.fits.push(fit);
        else state.fits[index] = fit;
      },
    }),
  }),
});
