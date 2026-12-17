/**
 * Suggestions and AI spending. A decider turns suggestions on and sets the
 * monthly limit. A job records what each use cost.
 */
import { ph } from "document-model";
import { grantSettingsModel } from "../definition.js";
import { InvalidAmount, NotAllowed } from "../errors.js";
import { requireDecider } from "../signer.js";

function isAmount(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

export const grantSettingsAi = grantSettingsModel.module("ai", {
  description: "Suggestions and the monthly AI spending limit",
  operations: ({ global }) => ({
    setSuggesting: global({
      description: "Turn suggestions on or off. Needs a decider.",
      input: ph.input({ fields: { on: ph.Boolean({ required: true }) } }),
      errors: [NotAllowed],
      reduce(state, input, { action }) {
        requireDecider(state.people, action);
        state.suggesting = input.on;
      },
    }),

    setMonthlyLimit: global({
      description:
        "Set the monthly AI spending limit in euros. Needs a decider.",
      input: ph.input({ fields: { eur: ph.Money({ required: true }) } }),
      errors: [NotAllowed, InvalidAmount],
      reduce(state, input, { action, errors }) {
        requireDecider(state.people, action);
        if (!isAmount(input.eur)) {
          throw new errors.InvalidAmount("The limit can't be negative.");
        }
        state.monthlyLimitEur = input.eur;
      },
    }),

    recordSpending: global({
      description:
        "Add what a use of AI cost to its month's total. Adding, not setting, keeps parallel runs from losing any.",
      input: ph.input({
        fields: {
          month: ph.String({
            required: true,
            description: "The month as YYYY-MM.",
          }),
          eur: ph.Money({ required: true }),
        },
      }),
      errors: [InvalidAmount],
      reduce(state, input, { errors }) {
        if (!/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(input.month)) {
          throw new errors.InvalidAmount("Give the spending month as YYYY-MM.");
        }
        if (!isAmount(input.eur)) {
          throw new errors.InvalidAmount("A cost can't be negative.");
        }
        const month = state.spending.find((each) => each.month === input.month);
        if (month === undefined) {
          state.spending.push({ month: input.month, eur: input.eur });
        } else {
          month.eur += input.eur;
        }
      },
    }),
  }),
});
