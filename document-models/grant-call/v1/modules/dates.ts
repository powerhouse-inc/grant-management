/**
 * When the call opens, closes and announces results. A job reads the dates,
 * and a person corrects them or adds one. A date a person corrected or added
 * stays as the person left it. Any change to a date raises the call's version.
 */
import { ph } from "document-model";
import { DateKind, QuoteInput, grantCallModel } from "../definition.js";
import { DateNotFound, DuplicateId } from "../errors.js";
import { quoteOrNull, same } from "../values.js";

export const grantCallDates = grantCallModel.module("dates", {
  description: "The call's opening, cut-off and result dates",
  operations: ({ global }) => ({
    setCallDate: global({
      description:
        "A job adds a date, or replaces the one with this id. A date a person corrected or added stays as it is. A new date equal to one the call already holds is not added twice.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          kind: ph.ref(DateKind, { required: true }),
          at: ph.DateTime({ required: true }),
          timeKnown: ph.Boolean({ required: true }),
          timeZone: ph.String({ required: true }),
          source: ph.ref(QuoteInput),
          gone: ph.Boolean({ required: true }),
        },
      }),
      reduce(state, input) {
        const read = {
          id: input.id,
          kind: input.kind,
          at: input.at,
          timeKnown: input.timeKnown,
          timeZone: input.timeZone,
          source: quoteOrNull(input.source),
          corrected: false,
          gone: input.gone,
        };
        const index = state.dates.findIndex((date) => date.id === input.id);
        if (index === -1) {
          // A second reading of the same words adds no second copy of the date.
          const { id: _id, ...asRead } = read;
          const twin = state.dates.some(
            ({ id: _held, ...held }) => !held.gone && same(held, asRead),
          );
          if (twin) return;
          state.dates.push(read);
          state.version += 1;
          return;
        }
        const held = state.dates[index];
        if (held.corrected || same(held, read)) return;
        state.dates[index] = read;
        state.version += 1;
      },
    }),

    addDate: global({
      description:
        "A person adds a date the reading missed, such as a deadline. Jobs leave it alone, as they do a corrected date.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          kind: ph.ref(DateKind, { required: true }),
          at: ph.DateTime({ required: true }),
          timeKnown: ph.Boolean({ required: true }),
          timeZone: ph.String({ required: true }),
          source: ph.ref(QuoteInput),
        },
      }),
      errors: [DuplicateId.describe("A date of the call already has the id.")],
      reduce(state, input, { errors }) {
        if (state.dates.some((date) => date.id === input.id)) {
          throw new errors.DuplicateId(
            `A date of the call already has id ${input.id}.`,
          );
        }
        state.dates.push({
          id: input.id,
          kind: input.kind,
          at: input.at,
          timeKnown: input.timeKnown,
          timeZone: input.timeZone,
          source: quoteOrNull(input.source),
          corrected: true,
          gone: false,
        });
        state.version += 1;
      },
    }),

    correctDate: global({
      description:
        "A person changes a date or marks it gone, and jobs leave it alone from then on. A field left out is not changed, and a null source empties it.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          kind: ph.ref(DateKind),
          at: ph.DateTime(),
          timeKnown: ph.Boolean(),
          timeZone: ph.String(),
          source: ph.ref(QuoteInput),
          gone: ph.Boolean(),
        },
      }),
      errors: [DateNotFound],
      reduce(state, input, { errors }) {
        const held = state.dates.find((date) => date.id === input.id);
        if (held === undefined) {
          throw new errors.DateNotFound(
            `No date of the call has id ${input.id}.`,
          );
        }
        const corrected = {
          id: held.id,
          kind: input.kind ?? held.kind,
          at: input.at ?? held.at,
          timeKnown: input.timeKnown ?? held.timeKnown,
          timeZone: input.timeZone ?? held.timeZone,
          source:
            input.source === undefined
              ? held.source
              : quoteOrNull(input.source),
          corrected: held.corrected,
          gone: input.gone ?? held.gone,
        };
        if (!same(held, corrected)) state.version += 1;
        Object.assign(held, corrected, { corrected: true });
      },
    }),
  }),
});
