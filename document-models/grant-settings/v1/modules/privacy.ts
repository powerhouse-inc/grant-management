/**
 * Exceptions within approved topics: a document or a text that AI must not
 * read. Any listed person can keep something from models. Only a decider can
 * allow it again.
 */
import { ph } from "document-model";
import { grantSettingsModel } from "../definition.js";
import { KeptItemNotFound, NotAllowed, NothingToKeep } from "../errors.js";
import { requireDecider, requirePerson } from "../signer.js";

/**
 * A personal file's document name is neutral: words, a space and a number,
 * such as "Personal file 3" or its translation. Anything else, such as a file name
 * with its extension, is kept as plain "Personal file", so a reminder never
 * names a person's file. The shape is all a reducer can check.
 */
const NEUTRAL_NAME = /^[\p{L}\p{M}][\p{L}\p{M}' ]* [0-9]{1,6}$/u;
const NEUTRAL_NAME_MAX = 48;

function isNeutralName(name: string): boolean {
  return name.length <= NEUTRAL_NAME_MAX && NEUTRAL_NAME.test(name);
}

export const grantSettingsPrivacy = grantSettingsModel.module("privacy", {
  description: "What is kept from AI models",
  operations: ({ global }) => ({
    recordErasureNeeded: global({
      description:
        "Record a deleted personal document that needs an admin to request erasure.",
      input: ph.input({
        fields: {
          documentId: ph.PHID({ required: true }),
          name: ph.String({ required: true }),
          deletedAt: ph.DateTime({ required: true }),
          why: ph.String({ required: true }),
        },
      }),
      errors: [],
      reduce(state, input) {
        const pending = state.pendingErasures ?? [];
        if (pending.some((item) => item.documentId === input.documentId))
          return;
        const name = isNeutralName(input.name) ? input.name : "Personal file";
        state.pendingErasures = [...pending, { ...input, name }];
      },
    }),
    confirmErasure: global({
      description: "A decider confirms that an admin erased a deleted file.",
      input: ph.input({ fields: { documentId: ph.PHID({ required: true }) } }),
      errors: [NotAllowed],
      reduce(state, input, { action }) {
        requireDecider(state.people, action);
        state.pendingErasures = (state.pendingErasures ?? []).filter(
          (item) => item.documentId !== input.documentId,
        );
      },
    }),
    keepFromModels: global({
      description:
        "Keep a document or a text from AI models. The same id replaces the earlier item.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          documentId: ph.PHID(),
          text: ph.String(),
          at: ph.DateTime({ required: true }),
        },
      }),
      errors: [NotAllowed, NothingToKeep],
      reduce(state, input, { action, errors }) {
        const addedBy = requirePerson(state.people, action);
        const text = input.text?.trim() ? input.text : null;
        const documentId = input.documentId ?? null;
        if (documentId === null && text === null) {
          throw new errors.NothingToKeep("Give a document or a text to keep.");
        }
        const item = {
          id: input.id,
          documentId,
          text,
          addedBy,
          addedAt: input.at,
        };
        const index = state.keptFromModels.findIndex(
          (each) => each.id === input.id,
        );
        if (index === -1) state.keptFromModels.push(item);
        else state.keptFromModels[index] = item;
      },
    }),

    allowToModels: global({
      description: "Let AI models read a kept item again. Needs a decider.",
      input: ph.input({ fields: { id: ph.OID({ required: true }) } }),
      errors: [NotAllowed, KeptItemNotFound],
      reduce(state, input, { action, errors }) {
        requireDecider(state.people, action);
        const kept = state.keptFromModels.filter(
          (each) => each.id !== input.id,
        );
        if (kept.length === state.keptFromModels.length) {
          throw new errors.KeptItemNotFound(`No kept item has id ${input.id}.`);
        }
        state.keptFromModels = kept;
      },
    }),
  }),
});
