/**
 * Which knowledge vault is read, and which of its topics AI may read.
 * Approving opens notes to AI, so it needs a decider. Withdrawing closes
 * them, so any listed person can do it.
 */
import { ph } from "document-model";
import { grantSettingsModel } from "../definition.js";
import { NotAllowed } from "../errors.js";
import { requireDecider, requirePerson } from "../signer.js";

export const grantSettingsVault = grantSettingsModel.module("vault", {
  description: "The knowledge vault and its approved topics",
  operations: ({ global }) => ({
    setVaultDrive: global({
      description: "Choose the knowledge vault drive. Null removes it.",
      input: ph.input({ fields: { vaultDriveId: ph.PHID() } }),
      errors: [NotAllowed],
      reduce(state, input, { action }) {
        requireDecider(state.people, action);
        state.vaultDriveId = input.vaultDriveId ?? null;
      },
    }),

    approveTopic: global({
      description: "Let AI read notes of this topic. Needs a decider.",
      input: ph.input({ fields: { topic: ph.String({ required: true }) } }),
      errors: [NotAllowed],
      reduce(state, input, { action }) {
        requireDecider(state.people, action);
        if (!state.approvedTopics.includes(input.topic)) {
          state.approvedTopics.push(input.topic);
        }
      },
    }),

    withdrawTopic: global({
      description: "Stop AI reading notes of this topic.",
      input: ph.input({ fields: { topic: ph.String({ required: true }) } }),
      errors: [NotAllowed],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        state.approvedTopics = state.approvedTopics.filter(
          (topic) => topic !== input.topic,
        );
      },
    }),
  }),
});
