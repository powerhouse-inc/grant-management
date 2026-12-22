import { signatureOf } from "../../../signature.js";
import { ph, type Action } from "document-model";
import {
  grantApplicationModel,
  Match,
  MatchPart,
  MatchProblem,
  MatchReason,
  MatchSource,
  Outcome,
} from "../definition.js";
import { AiNotAllowed, NoSource, NotAllowed } from "../errors.js";
import { SourceRefInput } from "../inputs.js";
import { requirePerson, signerOf } from "../signer.js";
import { requireSource, toSources, type ApplicationState } from "../rules.js";

const source = ph.input("MatchSourceInput", { fields: MatchSource.fields });
const reason = ph.input("MatchReasonInput", {
  fields: {
    ...MatchReason.fields,
    sources: ph.list(ph.ref(source, { required: true }), { required: true }),
  },
});
const part = ph.input("MatchPartInput", { fields: MatchPart.fields });
const judgement = ph.input("MatchJudgementInput", {
  description: "What the match says about one condition of the call.",
  fields: {
    id: ph.OID({ required: true }),
    conditionId: ph.OID({ required: true }),
    outcome: ph.ref(Outcome, { required: true }),
    why: ph.String({ required: true }),
    sources: ph.list(ph.ref(SourceRefInput, { required: true }), {
      required: true,
    }),
  },
});

/** Whether a match leaves a judgement as it is: a person's, or one code settled. */
const settled = ({ madeBy, outcome }: ApplicationState["judgements"][number]) =>
  madeBy === "PERSON" ||
  (madeBy === "CODE" && (outcome === "MET" || outcome === "NOT_MET"));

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
    (!signer && !signatureOf(action)?.app?.key) ||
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
      claimMatch: global({
        description:
          "Reserve one check before spending anything. A stopped worker loses its claim after the step timeout.",
        input: ph.input({
          fields: {
            ...run,
            id: ph.OID({ required: true }),
            at: ph.DateTime({ required: true }),
          },
        }),
        errors: [NotAllowed],
        reduce(state, input, { action }) {
          if (!current(state, action, input)) return;
          if (
            state.matchClaim &&
            Date.parse(input.at) - Date.parse(state.matchClaim.at) < 1800_000
          )
            return;
          state.matchClaim = { id: input.id, at: input.at };
        },
      }),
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
          state.matchClaim = null;
          state.matchRequestedAt = input.requestedAt;
          state.matchProblem = null;
        },
      }),
      setMatch: global({
        description:
          "Report the match proposed by a model with its checked sources. Its judgements fill the list of conditions, except where a person or code settled one.",
        input: ph.input({
          fields: {
            ...run,
            ...Match.fields,
            reasons: ph.list(ph.ref(reason, { required: true }), {
              required: true,
            }),
            parts: ph.list(ph.ref(part, { required: true })),
            judgements: ph.list(ph.ref(judgement, { required: true })),
          },
        }),
        errors: [NotAllowed, NoSource],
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
          // Answers to an older reading say nothing of what a newer one changed.
          const judged =
            callVersion < state.callVersion ? [] : (input.judgements ?? []);
          for (const each of judged) requireSource(each);
          state.match = {
            role: input.role,
            verdict,
            summary,
            reasons: reasons.map((r) => ({
              ...r,
              proof: r.proof ?? null,
              settledBy: r.settledBy ?? null,
              advances: r.advances ?? null,
              nextStep: r.nextStep ?? null,
              objection: r.objection ?? null,
              sources: r.sources.map((s) => ({
                ...s,
                page: s.page ?? null,
                url: s.url ?? null,
                factSourceKind: s.factSourceKind ?? null,
                factSourceId: s.factSourceId ?? null,
              })),
            })),
            toMatch,
            model,
            madeAt,
            callVersion,
            parts: input.parts ?? null,
            toBuild: input.toBuild ?? null,
            secondCheck: input.secondCheck ?? null,
          };
          const kept = new Set(
            state.judgements
              .filter(settled)
              .map(({ conditionId }) => conditionId),
          );
          const open = judged.filter((each) => !kept.has(each.conditionId));
          const replaced = new Set(open.map((each) => each.conditionId));
          state.judgements = [
            ...state.judgements.filter(
              (each) => !replaced.has(each.conditionId),
            ),
            ...open.map((each) => ({
              id: each.id,
              conditionId: each.conditionId,
              outcome: each.outcome,
              madeBy: "MODEL" as const,
              why: each.why,
              sources: toSources(each.sources),
            })),
          ];
          state.matchClaim = null;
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
          state.matchClaim = null;
          state.matchRequestedAt = null;
          state.matchProblem = { code: input.code, at: input.at };
        },
      }),
    }),
  },
);
