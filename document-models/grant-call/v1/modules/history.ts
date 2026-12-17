/**
 * What happened around the call: who won it or similar calls before, and
 * what changed in the call since we first saw it.
 */
import { ph } from "document-model";
import { PastAwardInput, grantCallModel } from "../definition.js";
import { DuplicateId, TooMany } from "../errors.js";

/** The most past awards a call keeps. */
const MOST_PAST_AWARDS = 50;

export const grantCallHistory = grantCallModel.module("history", {
  description: "Past awards and the changes the call went through",
  operations: ({ global }) => ({
    setPastAwards: global({
      description:
        "Replace the list of past awards of this or similar calls, closest first. At most 50.",
      input: ph.input({
        fields: {
          pastAwards: ph.list(ph.ref(PastAwardInput, { required: true }), {
            required: true,
          }),
        },
      }),
      errors: [TooMany],
      reduce(state, input, { errors }) {
        if (input.pastAwards.length > MOST_PAST_AWARDS) {
          throw new errors.TooMany(
            `A call keeps at most ${MOST_PAST_AWARDS} past awards, and ${input.pastAwards.length} were given.`,
          );
        }
        state.pastAwards = input.pastAwards.map((award) => ({
          id: award.id,
          company: award.company,
          project: award.project ?? null,
          amount: award.amount ?? null,
          year: award.year ?? null,
          url: award.url,
          page: award.page ?? null,
        }));
      },
    }),

    recordChange: global({
      description: "Record one change that was noticed in the call.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          at: ph.DateTime({ required: true }),
          what: ph.String({ required: true }),
          before: ph.String(),
          after: ph.String(),
        },
      }),
      errors: [DuplicateId.describe("A recorded change already has the id.")],
      reduce(state, input, { errors }) {
        if (state.changes.some((change) => change.id === input.id)) {
          throw new errors.DuplicateId(
            `A recorded change already has id ${input.id}.`,
          );
        }
        state.changes.push({
          id: input.id,
          at: input.at,
          what: input.what,
          before: input.before ?? null,
          after: input.after ?? null,
        });
      },
    }),
  }),
});
