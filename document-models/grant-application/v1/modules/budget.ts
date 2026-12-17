/**
 * The budget and the amount we ask for. Both change only while the
 * application is being prepared, and every change makes the checks run again.
 */
import { ph } from "document-model";
import { grantApplicationModel } from "../definition.js";
import {
  InvalidAmount,
  LineNotFound,
  NotAllowed,
  WrongStage,
} from "../errors.js";
import { requireStage, touch } from "../rules.js";
import type { ApplicationState } from "../rules.js";
import { requirePerson } from "../signer.js";

function requirePreparing(state: ApplicationState): void {
  requireStage(
    state,
    ["PREPARING"],
    "The budget can change only while the application is being prepared.",
  );
}

function requireAmount(amount: number): void {
  if (amount < 0) throw new InvalidAmount("An amount can't be negative.");
}

export const grantApplicationBudget = grantApplicationModel.module("budget", {
  description: "The budget lines and the amount requested",
  operations: ({ global }) => ({
    setBudgetLine: global({
      description: "Add a budget line, or change the one with this id.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          category: ph.String({ required: true }),
          description: ph.String({ required: true }),
          amount: ph.Money({ required: true }),
          eligible: ph.Boolean({ required: true }),
        },
      }),
      errors: [NotAllowed, WrongStage, InvalidAmount],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        requirePreparing(state);
        requireAmount(input.amount);
        const line = { ...input };
        const index = state.budget.findIndex((each) => each.id === input.id);
        if (index === -1) state.budget.push(line);
        else state.budget[index] = line;
        touch(state);
      },
    }),

    removeBudgetLine: global({
      description: "Remove a budget line.",
      input: ph.input({ fields: { id: ph.OID({ required: true }) } }),
      errors: [NotAllowed, WrongStage, LineNotFound],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        requirePreparing(state);
        const budget = state.budget.filter((each) => each.id !== input.id);
        if (budget.length === state.budget.length) {
          throw new errors.LineNotFound(`No budget line has id ${input.id}.`);
        }
        state.budget = budget;
        touch(state);
      },
    }),

    setRequested: global({
      description: "Set the amount we ask the funder for.",
      input: ph.input({ fields: { requested: ph.Money({ required: true }) } }),
      errors: [NotAllowed, WrongStage, InvalidAmount],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        requirePreparing(state);
        requireAmount(input.requested);
        state.requested = input.requested;
        touch(state);
      },
    }),
  }),
});
