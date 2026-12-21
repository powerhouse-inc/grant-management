import { ph, type Action } from "document-model";
import {
  grantApplicationModel,
  Match,
  MatchProblem,
  MatchReason,
  MatchSource,
} from "../definition.js";
import { AiNotAllowed, NotAllowed } from "../errors.js";
import { requirePerson, signerOf } from "../signer.js";
import type { ApplicationState } from "../rules.js";

const source = ph.input("MatchSourceInput", { fields: MatchSource.fields });
const reason = ph.input("MatchReasonInput", {
  fields: {
    ...MatchReason.fields,
    sources: ph.list(ph.ref(source, { required: true }), { required: true }),
  },
});

// The host verifies the signature and restricts writes. Its job identity
// must stay off the application's people list (ADR 0005).
const run = {
  companyId: ph.PHID({ required: true }),
  role: Match.fields.role,
  requestedAt: ph.DateTime(),
};
function current(
  state: ApplicationState,
  action: Action,
  input: {
    companyId: string;
    role: ApplicationState["role"];
    requestedAt?: string | null;
  },
) {
  const signer = signerOf(action);
  if (
    !signer ||
    state.people.some((person) => person.address.toLowerCase() === signer)
  ) {
    throw new NotAllowed("Only a job can report a match.");
  }
  // SET_CALL starts a check with no request. A later request takes priority.
  return (
    state.aiRule !== "BANNED" &&
    state.role === input.role &&
    state.companyId === input.companyId &&
    (input.requestedAt == null
      ? state.matchRequestedAt == null &&
        state.match == null &&
        state.matchProblem == null
      : state.matchRequestedAt === input.requestedAt)
  );
}

export const grantApplicationMatching = grantApplicationModel.module(
  "matching",
  {
    description: "How the company matches the call",
    operations: ({ global }) => ({
      requestMatch: global({
        description: "Ask a job to check the company against the call.",
        input: ph.input({
          fields: { requestedAt: ph.DateTime({ required: true }) },
        }),
        errors: [NotAllowed, AiNotAllowed],
        reduce(state, input, { action }) {
          requirePerson(state.people, action);
          if (state.aiRule === "BANNED")
            throw new AiNotAllowed("AI is banned on this application.");
          state.matchRequestedAt = input.requestedAt;
          state.matchProblem = null;
        },
      }),
      setMatch: global({
        description:
          "Report the match proposed by a model with its checked sources.",
        input: ph.input({
          fields: {
            ...run,
            ...Match.fields,
            reasons: ph.list(ph.ref(reason, { required: true }), {
              required: true,
            }),
          },
        }),
        errors: [NotAllowed],
        reduce(state, input, { action }) {
          if (!current(state, action, input)) return;
          const {
            verdict,
            summary,
            reasons,
            toMatch,
            model,
            madeAt,
            callVersion,
          } = input;
          state.match = {
            role: input.role,
            verdict,
            summary,
            reasons: reasons.map((r) => ({
              ...r,
              sources: r.sources.map((s) => ({
                ...s,
                factSourceKind: s.factSourceKind ?? null,
                factSourceId: s.factSourceId ?? null,
              })),
            })),
            toMatch,
            model,
            madeAt,
            callVersion,
          };
          state.matchRequestedAt = null;
          state.matchProblem = null;
        },
      }),
      matchFailed: global({
        description: "Report why a job could not check the match.",
        input: ph.input({
          fields: {
            ...run,
            ...MatchProblem.fields,
          },
        }),
        errors: [NotAllowed],
        reduce(state, input, { action }) {
          if (!current(state, action, input)) return;
          state.matchRequestedAt = null;
          state.matchProblem = { code: input.code, at: input.at };
        },
      }),
    }),
  },
);
