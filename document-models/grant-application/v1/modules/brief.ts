/**
 * The short project brief. A person confirms it before anything is drafted,
 * and any change empties the confirmation.
 */
import { ph } from "document-model";
import { grantApplicationModel } from "../definition.js";
import { NoBrief, NotAllowed, WrongStage } from "../errors.js";
import { requireStage } from "../rules.js";
import { requirePerson } from "../signer.js";

export const grantApplicationBrief = grantApplicationModel.module("brief", {
  description: "The project brief and its confirmation",
  operations: ({ global }) => ({
    setBrief: global({
      description:
        "Write or change the brief while the application is being considered or prepared. The brief then needs a new confirmation.",
      input: ph.input({
        fields: {
          name: ph.String({ required: true }),
          problem: ph.String({ required: true }),
          work: ph.String({ required: true }),
          result: ph.String({ required: true }),
          months: ph.Int(),
          cost: ph.Money(),
          copiedFrom: ph.PHID({
            description: "The earlier application the brief was copied from.",
          }),
        },
      }),
      errors: [NotAllowed, WrongStage],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        requireStage(
          state,
          ["CONSIDERING", "PREPARING"],
          "The brief can change only while the application is being considered or prepared.",
        );
        state.brief = {
          name: input.name,
          problem: input.problem,
          work: input.work,
          result: input.result,
          months: input.months ?? null,
          cost: input.cost ?? null,
          copiedFrom: input.copiedFrom ?? null,
          confirmedBy: null,
        };
      },
    }),

    confirmBrief: global({
      description: "A person confirms the brief, so drafting can start.",
      input: ph.input({ fields: {} }),
      errors: [NotAllowed, NoBrief],
      reduce(state, _input, { action, errors }) {
        const by = requirePerson(state.people, action);
        if (state.brief == null) {
          throw new errors.NoBrief("Write the brief before confirming it.");
        }
        state.brief.confirmedBy = by;
      },
    }),
  }),
});
