/**
 * The Grant Source operations. A person describes the source and turns it on
 * or off. The Watch job records each check.
 */
import { ph } from "document-model";
import {
  grantSourceModel,
  SourceGives,
  SourceProblem,
  SourceReader,
} from "../definition.js";

export const grantSourceSource = grantSourceModel.module("source", {
  description: "What we watch, and how its last check went",
  operations: ({ global }) => ({
    setSource: global({
      description:
        "Describe the source: its title, address, reader and what it gives.",
      input: ph.input({
        fields: {
          title: ph.String({ required: true }),
          url: ph.URL(),
          reader: ph.ref(SourceReader),
          gives: ph.ref(SourceGives, { required: true }),
        },
      }),
      reduce(state, input) {
        state.title = input.title;
        state.url = input.url ?? null;
        state.reader = input.reader ?? null;
        state.gives = input.gives;
      },
    }),

    setActive: global({
      description: "Turn watching this source on or off.",
      input: ph.input({ fields: { active: ph.Boolean({ required: true }) } }),
      reduce(state, input) {
        state.active = input.active;
      },
    }),

    recordCheck: global({
      description:
        "Record a check. With a problem, the last good time and count stay, so the screen can show when the source last worked.",
      input: ph.input({
        fields: {
          at: ph.DateTime({ required: true }),
          count: ph.Int({ required: true }),
          fingerprint: ph.String(),
          problem: ph.ref(SourceProblem),
        },
      }),
      reduce(state, input) {
        state.lastCheckAt = input.at;
        if (input.problem != null) {
          state.problem = input.problem;
          return;
        }
        state.problem = null;
        state.lastGoodAt = input.at;
        state.lastGoodCount = input.count;
        if (input.fingerprint != null) state.fingerprint = input.fingerprint;
      },
    }),
  }),
});
