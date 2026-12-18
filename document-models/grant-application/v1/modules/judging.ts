/**
 * Can we win this call, and do we go for it: the judgement of each condition,
 * the check of our reading of the call, the go or no-go, and a missed
 * deadline.
 */
import { ph } from "document-model";
import { grantApplicationModel, Outcome } from "../definition.js";
import {
  AiNotAllowed,
  HeldByPerson,
  NoSource,
  NotAllowed,
  ReadingNotChecked,
  ReasonRequired,
  WrongStage,
} from "../errors.js";
import { SourceRefInput } from "../inputs.js";
import {
  closedDay,
  endRequests,
  endsOpenRequest,
  forgetChange,
  isBlank,
  requireStage,
  toSources,
} from "../rules.js";
import { requireDecider, requirePerson } from "../signer.js";

export const ProposedJudgementInput = ph.input("ProposedJudgementInput", {
  description: "A judgement that code or a model made.",
  fields: {
    id: ph.OID({ required: true }),
    conditionId: ph.OID({ required: true }),
    outcome: ph.ref(Outcome, { required: true }),
    why: ph.String({ required: true }),
    sources: ph.list(ph.ref(SourceRefInput, { required: true }), {
      required: true,
    }),
    byModel: ph.Boolean({
      required: true,
      description: "True when a model judged, false when code did.",
    }),
  },
});

/** Refuse a judgement of met or not met that names no source. */
function requireSource(judgement: {
  outcome: string;
  sources: readonly unknown[];
}): void {
  const decided =
    judgement.outcome === "MET" || judgement.outcome === "NOT_MET";
  if (decided && judgement.sources.length === 0) {
    throw new NoSource("A judgement of met or not met needs a source.");
  }
}

export const grantApplicationJudging = grantApplicationModel.module("judging", {
  description: "Judging the conditions and deciding go or no-go",
  operations: ({ global }) => ({
    requestRefresh: global({
      description:
        "Ask for the application to be matched to its call again and for the coded judgements and checks to run. Works while the application is open.",
      input: ph.input({ fields: { at: ph.DateTime({ required: true }) } }),
      errors: [NotAllowed, WrongStage],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        requireStage(
          state,
          ["CONSIDERING", "PREPARING", "SUBMITTED", "ANSWERING"],
          "A closed application is not refreshed.",
        );
        state.refreshAskedAt = input.at;
      },
    }),

    finishRefresh: global({
      description:
        "A job reports that the refresh is done. It ends the request it answers: with no request open, or with a newer one, nothing changes.",
      input: ph.input({
        fields: {
          askedAt: ph.DateTime({
            description:
              "The request this ends: the application's refreshAskedAt when the refresh started. A request made since then stays open. Left out, any open request is ended.",
          }),
        },
      }),
      reduce(state, input) {
        if (endsOpenRequest(state.refreshAskedAt, input.askedAt)) {
          state.refreshAskedAt = null;
        }
      },
    }),

    proposeJudgements: global({
      description:
        "A job stores judgements made by code or by a model, one per condition. A model's judgement needs the AI rule to allow it. A person's judgement of the same condition stops the whole action.",
      input: ph.input({
        fields: {
          judgements: ph.list(
            ph.ref(ProposedJudgementInput, { required: true }),
            { required: true },
          ),
        },
      }),
      errors: [AiNotAllowed, HeldByPerson, NoSource],
      reduce(state, input, { errors }) {
        for (const proposed of input.judgements) {
          // A model may judge before anyone allows drafting, but never where AI is banned.
          if (proposed.byModel && state.aiRule === "BANNED") {
            throw new errors.AiNotAllowed(
              "This funder bans AI, so a model can't judge a condition.",
            );
          }
          requireSource(proposed);
          const held = state.judgements.some(
            (each) =>
              each.conditionId === proposed.conditionId &&
              each.madeBy === "PERSON",
          );
          if (held) {
            throw new errors.HeldByPerson(
              `A person judged condition ${proposed.conditionId}. A job can't change that.`,
            );
          }
        }
        for (const proposed of input.judgements) {
          state.judgements = state.judgements.filter(
            (each) => each.conditionId !== proposed.conditionId,
          );
          state.judgements.push({
            id: proposed.id,
            conditionId: proposed.conditionId,
            outcome: proposed.outcome,
            madeBy: proposed.byModel ? "MODEL" : "CODE",
            why: proposed.why,
            sources: toSources(proposed.sources),
          });
        }
      },
    }),

    judgeCondition: global({
      description:
        "A person judges one condition. It replaces any earlier judgement of that condition, and ends the mark a call change left on it.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          conditionId: ph.OID({ required: true }),
          outcome: ph.ref(Outcome, { required: true }),
          why: ph.String({ required: true }),
          sources: ph.list(ph.ref(SourceRefInput, { required: true }), {
            required: true,
          }),
        },
      }),
      errors: [NotAllowed, NoSource],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        requireSource(input);
        state.judgements = state.judgements.filter(
          (each) => each.conditionId !== input.conditionId,
        );
        state.judgements.push({
          id: input.id,
          conditionId: input.conditionId,
          outcome: input.outcome,
          madeBy: "PERSON",
          why: input.why,
          sources: toSources(input.sources),
        });
        forgetChange(state, input.conditionId);
      },
    }),

    confirmReading: global({
      description:
        "A person confirms that our reading of one version of the call is right.",
      input: ph.input({
        fields: {
          callVersion: ph.Int({ required: true }),
          at: ph.DateTime({ required: true }),
        },
      }),
      errors: [NotAllowed],
      reduce(state, input, { action }) {
        const by = requirePerson(state.people, action);
        state.readingCheck = {
          callVersion: input.callVersion,
          by,
          at: input.at,
        };
      },
    }),

    decide: global({
      description:
        "Decide go or no-go, with a reason. Needs a decider. A go needs a checked reading of the call version we last matched, and starts the preparing. A no-go closes the application and ends its open requests.",
      input: ph.input({
        fields: {
          go: ph.Boolean({ required: true }),
          reason: ph.String({ required: true }),
          at: ph.DateTime({ required: true }),
          closedOn: ph.Date({
            description:
              "The day it closes, where the team is (ADR 0012). Without it, the day of `at`.",
          }),
        },
      }),
      errors: [NotAllowed, WrongStage, ReasonRequired, ReadingNotChecked],
      reduce(state, input, { action, errors }) {
        const by = requireDecider(state.people, action);
        requireStage(
          state,
          input.go ? ["CONSIDERING", "NO_GO"] : ["CONSIDERING", "PREPARING"],
          input.go
            ? "A go can be decided only while the application is being considered, or after a no-go."
            : "A no-go can be decided only while the application is being considered or prepared.",
        );
        if (isBlank(input.reason)) {
          throw new errors.ReasonRequired("Give the reason for the decision.");
        }
        if (input.go && state.readingCheck?.callVersion !== state.callVersion) {
          throw new errors.ReadingNotChecked(
            "Before a go, a person must confirm our reading of the call's current version.",
          );
        }
        state.decision = {
          go: input.go,
          reason: input.reason,
          by,
          at: input.at,
        };
        state.stage = input.go ? "PREPARING" : "NO_GO";
        state.closedOn = input.go ? null : closedDay(input);
        if (!input.go) endRequests(state);
      },
    }),

    markMissed: global({
      description:
        "A job marks the application as missed when its deadline passed without a submission. It closes and its open requests end.",
      input: ph.input({
        fields: {
          at: ph.DateTime({ required: true }),
          closedOn: ph.Date({
            description:
              "The day it closes, where the team is (ADR 0012). Without it, the day of `at`.",
          }),
        },
      }),
      errors: [WrongStage],
      reduce(state, input) {
        requireStage(
          state,
          ["CONSIDERING", "PREPARING"],
          "Only an application that is being considered or prepared can be missed.",
        );
        state.stage = "MISSED";
        state.closedOn = closedDay(input);
        endRequests(state);
      },
    }),

    explainMissed: global({
      description: "A person says why the deadline was missed.",
      input: ph.input({ fields: { why: ph.String({ required: true }) } }),
      errors: [NotAllowed, WrongStage, ReasonRequired],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        requireStage(
          state,
          ["MISSED"],
          "Only a missed application has a missed deadline to explain.",
        );
        if (isBlank(input.why)) {
          throw new errors.ReasonRequired("Say why the deadline was missed.");
        }
        state.missedWhy = input.why;
      },
    }),
  }),
});
