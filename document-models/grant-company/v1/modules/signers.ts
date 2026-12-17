/**
 * Who may sign for the company. The checks use this list to tell whether a
 * declaration or a form is signed by the right person.
 */
import { ph } from "document-model";
import { grantCompanyModel } from "../definition.js";
import { SignerNotFound } from "../errors.js";

export const grantCompanySigners = grantCompanyModel.module("signers", {
  description: "Who may sign for the company",
  operations: ({ global }) => ({
    setSigner: global({
      description: "Add a signer, or change the one with this id.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          name: ph.String({ required: true }),
          role: ph.String(),
        },
      }),
      reduce(state, input) {
        const signer = {
          id: input.id,
          name: input.name,
          role: input.role ?? null,
        };
        const index = state.signers.findIndex((each) => each.id === input.id);
        if (index === -1) state.signers.push(signer);
        else state.signers[index] = signer;
      },
    }),

    removeSigner: global({
      description: "Remove a signer.",
      input: ph.input({ fields: { id: ph.OID({ required: true }) } }),
      errors: [SignerNotFound],
      reduce(state, input, { errors }) {
        const signers = state.signers.filter(
          (signer) => signer.id !== input.id,
        );
        if (signers.length === state.signers.length) {
          throw new errors.SignerNotFound(`No signer has id ${input.id}.`);
        }
        state.signers = signers;
      },
    }),
  }),
});
