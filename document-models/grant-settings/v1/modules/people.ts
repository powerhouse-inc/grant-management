/**
 * The people who work on grants. Only a decider changes the list, except
 * that anyone who can write to the drive adds the first decider. Remind
 * records the day it last prepared their mail.
 */
import { ph } from "document-model";
import { grantSettingsModel } from "../definition.js";
import { NobodyMayDecide, NotAllowed, PersonNotFound } from "../errors.js";
import { hasDecider, requireDecider } from "../signer.js";

export const grantSettingsPeople = grantSettingsModel.module("people", {
  description: "Who works on grants and who may decide",
  operations: ({ global }) => ({
    setPerson: global({
      description:
        "Add a person, or change the one with this id. Needs a decider, unless nobody may decide yet.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          name: ph.String({ required: true }),
          address: ph.EthereumAddress(),
          email: ph.EmailAddress(),
          mayDecide: ph.Boolean({ required: true }),
        },
      }),
      errors: [NotAllowed, NobodyMayDecide],
      reduce(state, input, { action, errors }) {
        if (hasDecider(state.people)) requireDecider(state.people, action);
        const person = {
          id: input.id,
          name: input.name,
          address: input.address ?? null,
          email: input.email ?? null,
          mayDecide: input.mayDecide,
        };
        const people = state.people.filter((each) => each.id !== input.id);
        if (!hasDecider([...people, person])) {
          throw new errors.NobodyMayDecide(
            "At least one person must have an address and be allowed to decide.",
          );
        }
        const index = state.people.findIndex((each) => each.id === input.id);
        if (index === -1) state.people.push(person);
        else state.people[index] = person;
      },
    }),

    removePerson: global({
      description: "Remove a person. Needs a decider.",
      input: ph.input({ fields: { id: ph.OID({ required: true }) } }),
      errors: [NotAllowed, PersonNotFound, NobodyMayDecide],
      reduce(state, input, { action, errors }) {
        requireDecider(state.people, action);
        const people = state.people.filter((each) => each.id !== input.id);
        if (people.length === state.people.length) {
          throw new errors.PersonNotFound(`No person has id ${input.id}.`);
        }
        if (!hasDecider(people)) {
          throw new errors.NobodyMayDecide(
            "At least one person must have an address and be allowed to decide.",
          );
        }
        state.people = people;
      },
    }),

    recordReminder: global({
      description:
        "Remind records the day it prepared this drive's mail, so a second run that day prepares none. An earlier day never replaces a later one.",
      input: ph.input({
        fields: {
          on: ph.Date({
            required: true,
            description: "The day in our zone, as midnight UTC.",
          }),
        },
      }),
      reduce(state, input) {
        const held = state.remindedOn ?? null;
        if (held === null || input.on > held) state.remindedOn = input.on;
      },
    }),
  }),
});
