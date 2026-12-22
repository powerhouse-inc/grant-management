/**
 * The checks: findings from the coded checks and from the reviewing model,
 * how a review request ends, how a person closes a finding, and the log of
 * every use of AI.
 */
import { ph } from "document-model";
import {
  AiPurpose,
  CriterionReviewInput,
  grantApplicationModel,
} from "../definition.js";
import {
  AiNotAllowed,
  BlockerStaysOpen,
  DuplicateId,
  FindingNotFound,
  NotAllowed,
  PackageNotFound,
  PackageOutdated,
  ReasonRequired,
} from "../errors.js";
import { endsOpenRequest, isBlank, requireAi } from "../rules.js";
import { requirePerson } from "../signer.js";

export const CheckFindingInput = ph.input("CheckFindingInput", {
  description: "A fault a coded check found.",
  fields: {
    id: ph.OID({
      required: true,
      description:
        "The same fault keeps its id from one run to the next, so a dismissal stays.",
    }),
    check: ph.String({ required: true }),
    blocks: ph.Boolean({ required: true }),
    rowId: ph.OID(),
    quote: ph.String(),
    text: ph.String({ required: true }),
  },
});

export const ReviewFindingInput = ph.input("ReviewFindingInput", {
  description: "A fault the reviewing model found. It never blocks.",
  fields: {
    id: ph.OID({ required: true }),
    check: ph.String({ required: true }),
    rowId: ph.OID(),
    quote: ph.String(),
    text: ph.String({ required: true }),
    fix: ph.String({ description: "What to write or attach instead." }),
    serious: ph.Boolean({
      description: "Whether it could sink the application.",
    }),
    criterionId: ph.OID({ description: "The criterion it costs points on." }),
  },
});

export const grantApplicationChecking = grantApplicationModel.module(
  "checking",
  {
    description: "Coded checks, the model's review and the AI log",
    operations: ({ global }) => ({
      recordChecks: global({
        description:
          "Store the result of a run of the coded checks. It replaces every earlier coded finding, so a fault that is gone is closed. A finding that does not block keeps a person's dismissal when it comes back with the same id.",
        input: ph.input({
          fields: {
            findings: ph.list(ph.ref(CheckFindingInput, { required: true }), {
              required: true,
            }),
            at: ph.DateTime({ required: true }),
          },
        }),
        reduce(state, input) {
          const dismissed = new Map(
            state.findings
              .filter(
                (each) => each.from === "CODE" && each.state === "DISMISSED",
              )
              .map((each) => [each.id, each.because]),
          );
          const coded = input.findings.map((each) => {
            const reason = each.blocks ? undefined : dismissed.get(each.id);
            return {
              id: each.id,
              from: "CODE" as const,
              check: each.check,
              blocks: each.blocks,
              rowId: each.rowId ?? null,
              quote: each.quote ?? null,
              text: each.text,
              state:
                reason === undefined
                  ? ("OPEN" as const)
                  : ("DISMISSED" as const),
              because: reason ?? null,
              fix: null,
              serious: null,
              criterionId: null,
            };
          });
          state.findings = [
            ...state.findings.filter((each) => each.from !== "CODE"),
            ...coded,
          ];
          state.checkedAt = input.at;
        },
      }),

      requestReview: global({
        description:
          "Ask for a model to review a package. Needs the AI rule to allow it and a package that is not outdated.",
        input: ph.input({
          fields: {
            packageId: ph.OID({ required: true }),
            at: ph.DateTime({ required: true }),
          },
        }),
        errors: [NotAllowed, AiNotAllowed, PackageNotFound, PackageOutdated],
        reduce(state, input, { action, errors }) {
          requirePerson(state.people, action);
          requireAi(state);
          const found = state.packages.find(
            (each) => each.id === input.packageId,
          );
          if (found === undefined) {
            throw new errors.PackageNotFound(
              `No package has id ${input.packageId}.`,
            );
          }
          if (found.outdated) {
            throw new errors.PackageOutdated(
              "The application changed after this package was built. Build a new one to review.",
            );
          }
          state.reviewAskedAt = input.at;
          state.reviewStopped = null;
        },
      }),

      recordReview: global({
        description:
          "A job stores the reviewing model's findings and what the model was not shown. They replace the earlier review. Every finding is stored as the model's and never blocks. A finding that comes back with the id of one a person dismissed stays dismissed, with the reason. It ends the request it answers: a request made since then stays open. Refused when the AI rule does not allow it.",
        input: ph.input({
          fields: {
            findings: ph.list(ph.ref(ReviewFindingInput, { required: true }), {
              required: true,
            }),
            notReviewed: ph.list(ph.PHID({ required: true }), {
              required: true,
            }),
            criteria: ph.list(
              ph.ref(CriterionReviewInput, { required: true }),
              {
                description:
                  "How the package stands on each criterion. Left out when the reviewer wasn't asked.",
              },
            ),
            askedAt: ph.DateTime({
              description:
                "The request this answers: the application's reviewAskedAt when the review started. A request made since then stays open. Left out, any open request is ended.",
            }),
          },
        }),
        errors: [AiNotAllowed],
        reduce(state, input) {
          requireAi(state);
          const dismissed = new Map(
            state.findings
              .filter(
                (each) => each.from === "MODEL" && each.state === "DISMISSED",
              )
              .map((each) => [each.id, each.because]),
          );
          const reviewed = input.findings.map((each) => {
            const reason = dismissed.get(each.id);
            return {
              id: each.id,
              from: "MODEL" as const,
              check: each.check,
              blocks: false,
              rowId: each.rowId ?? null,
              quote: each.quote ?? null,
              text: each.text,
              state:
                reason === undefined
                  ? ("OPEN" as const)
                  : ("DISMISSED" as const),
              because: reason ?? null,
              fix: each.fix ?? null,
              serious: each.serious ?? null,
              criterionId: each.criterionId ?? null,
            };
          });
          state.findings = [
            ...state.findings.filter((each) => each.from !== "MODEL"),
            ...reviewed,
          ];
          state.notReviewed = [...input.notReviewed];
          state.criteriaReviewed =
            input.criteria?.map((each) => ({
              criterionId: each.criterionId ?? null,
              name: each.name,
              standing: each.standing,
              because: each.because,
              rowId: each.rowId ?? null,
              quote: each.quote ?? null,
            })) ?? null;
          // A late review of an older request leaves a newer one open, and
          // its stop reason, if any, to the run that answers it.
          if (
            input.askedAt != null &&
            !endsOpenRequest(state.reviewAskedAt, input.askedAt)
          ) {
            return;
          }
          state.reviewAskedAt = null;
          state.reviewStopped = null;
        },
      }),

      finishReview: global({
        description:
          "A job ends a review request that brought no review, and says why in plain words. The words are the job's own and never a model's, so no AI rule refuses it. The findings of an earlier review stay. It ends the request it answers: with no request open, or with a newer one, nothing changes.",
        input: ph.input({
          fields: {
            at: ph.DateTime({ required: true }),
            why: ph.String({
              required: true,
              description:
                "Why no review was made, for a person to read. Never a model's text.",
            }),
            askedAt: ph.DateTime({
              description:
                "The request this ends: the application's reviewAskedAt when the review started. A request made since then stays open. Left out, any open request is ended.",
            }),
          },
        }),
        errors: [ReasonRequired],
        reduce(state, input, { errors }) {
          if (isBlank(input.why)) {
            throw new errors.ReasonRequired(
              "Say why the review ended without findings.",
            );
          }
          if (!endsOpenRequest(state.reviewAskedAt, input.askedAt)) return;
          state.reviewAskedAt = null;
          state.reviewStopped = { at: input.at, why: input.why };
        },
      }),

      closeFinding: global({
        description:
          "A person marks a finding as fixed, or dismisses it with a reason. A blocking finding stays open until a new run of the checks no longer reports it.",
        input: ph.input({
          fields: {
            id: ph.OID({ required: true }),
            dismissed: ph.Boolean({
              required: true,
              description: "True to dismiss it, false when it was fixed.",
            }),
            because: ph.String({ description: "Needed for a dismissal." }),
          },
        }),
        errors: [NotAllowed, FindingNotFound, BlockerStaysOpen, ReasonRequired],
        reduce(state, input, { action, errors }) {
          requirePerson(state.people, action);
          const finding = state.findings.find((each) => each.id === input.id);
          if (finding === undefined) {
            throw new errors.FindingNotFound(`No finding has id ${input.id}.`);
          }
          if (finding.blocks) {
            throw new errors.BlockerStaysOpen(
              "A blocking finding closes only when the checks run again and no longer report it.",
            );
          }
          if (input.dismissed && isBlank(input.because)) {
            throw new errors.ReasonRequired(
              "Say why the finding is dismissed.",
            );
          }
          finding.state = input.dismissed ? "DISMISSED" : "FIXED";
          finding.because = input.because ?? null;
        },
      }),

      logAiUse: global({
        description: "A job logs one use of an AI model on this application.",
        input: ph.input({
          fields: {
            id: ph.OID({ required: true }),
            at: ph.DateTime({ required: true }),
            model: ph.String({ required: true }),
            purpose: ph.ref(AiPurpose, { required: true }),
            rowId: ph.OID(),
          },
        }),
        errors: [DuplicateId],
        reduce(state, input, { errors }) {
          if (state.aiUses.some((each) => each.id === input.id)) {
            throw new errors.DuplicateId(
              `A use of AI is already logged with id ${input.id}.`,
            );
          }
          state.aiUses.push({
            id: input.id,
            at: input.at,
            model: input.model,
            purpose: input.purpose,
            rowId: input.rowId ?? null,
          });
        },
      }),
    }),
  },
);
