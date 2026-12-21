/**
 * Which call the application is for, who may act on it, who applies and how,
 * the deadline it aims for, and its rule on AI.
 */
import { ph } from "document-model";
import { AiRuleKind, grantApplicationModel, Role } from "../definition.js";
import {
  CallAlreadySet,
  DeadlinePassed,
  NobodyMayDecide,
  NotAllowed,
  WrongStage,
} from "../errors.js";
import { AllowedPersonInput, CutOffInput, SuggestionInput } from "../inputs.js";
import {
  applyBan,
  askerOf,
  isAskedFor,
  isLater,
  requireStage,
  touch,
} from "../rules.js";
import { hasDecider, requireDecider, requirePerson } from "../signer.js";

type Person = { address: string; name: string; mayDecide: boolean };

/** The people to store: one entry per address, the first one given. */
function peopleFrom<T extends Person>(people: readonly T[]): T[] {
  const seen = new Set<string>();
  const unique = people.filter((person) => {
    const address = person.address.toLowerCase();
    if (seen.has(address)) return false;
    seen.add(address);
    return true;
  });
  if (!hasDecider(unique)) {
    throw new NobodyMayDecide(
      "At least one person on the list must be allowed to decide.",
    );
  }
  return unique.map((person) => ({ ...person }));
}

export const grantApplicationSetup = grantApplicationModel.module("setup", {
  description:
    "The call, the people, the applicant, the deadline and the AI rule",
  operations: ({ global }) => ({
    setCall: global({
      description:
        "Tie a new application to its call and copy the people who may act on it. Works once. Open to anyone who can write to the drive, because the application has no people list yet.",
      input: ph.input({
        fields: {
          callId: ph.PHID({ required: true }),
          companyId: ph.PHID({ required: true }),
          role: ph.ref(Role, { required: true }),
          people: ph.list(ph.ref(AllowedPersonInput, { required: true }), {
            required: true,
            description: "The people from the settings who have an address.",
          }),
          suggestion: ph.ref(SuggestionInput),
          cutOff: ph.ref(CutOffInput),
          decideBy: ph.Date(),
        },
      }),
      errors: [CallAlreadySet, NobodyMayDecide],
      reduce(state, input, { errors }) {
        if (state.callId != null) {
          throw new errors.CallAlreadySet(
            "This application already belongs to a call.",
          );
        }
        const people = peopleFrom(input.people);
        state.callId = input.callId;
        state.companyId = input.companyId;
        state.role = input.role;
        state.people = people;
        state.suggestion = input.suggestion ? { ...input.suggestion } : null;
        state.cutOff = input.cutOff ? { ...input.cutOff } : null;
        state.decideBy = input.decideBy ?? null;
      },
    }),

    setPeople: global({
      description:
        "Replace the people who may act on the application. Needs a decider. Works in every stage, so a closed application is never left with nobody.",
      input: ph.input({
        fields: {
          people: ph.list(ph.ref(AllowedPersonInput, { required: true }), {
            required: true,
          }),
        },
      }),
      errors: [NotAllowed, NobodyMayDecide],
      reduce(state, input, { action }) {
        requireDecider(state.people, action);
        state.people = peopleFrom(input.people);
      },
    }),

    setApplicant: global({
      description:
        "Choose which company applies and in which role, while considering or preparing. A new company removes every judgement. Changing to or from partner sets the rows the old role answered to not needed and reopens the rows of the new role.",
      input: ph.input({
        fields: {
          companyId: ph.PHID({ required: true }),
          role: ph.ref(Role, { required: true }),
          leadName: ph.String({ description: "Kept only for a partner." }),
        },
      }),
      errors: [NotAllowed, WrongStage],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        requireStage(
          state,
          ["CONSIDERING", "PREPARING"],
          "The applicant can change only while the application is being considered or prepared.",
        );
        if (input.companyId !== state.companyId) {
          state.judgements = [];
          state.match = null;
        }
        if (input.companyId !== state.companyId || input.role !== state.role) {
          state.matchProblem = null;
          state.matchClaim = null;
          state.matchRequestedAt = null;
        }
        const kindChanged =
          (state.role === "PARTNER") !== (input.role === "PARTNER");
        state.companyId = input.companyId;
        state.role = input.role;
        state.leadName =
          input.role === "PARTNER" ? (input.leadName ?? null) : null;
        if (!kindChanged) return;
        for (const row of state.rows) {
          if (askerOf(state, row) === "FUNDER") continue;
          row.state = isAskedFor(state, row) ? "OPEN" : "NOT_NEEDED";
        }
        touch(state);
      },
    }),

    setDecideBy: global({
      description:
        "Choose when the go or no-go is due, and optionally which deadline of the call to aim for. A missed application reopens when it is given a deadline later than the one it missed: it is considered again, so its go or no-go and the reason it was missed are emptied.",
      input: ph.input({
        fields: {
          cutOff: ph.ref(CutOffInput),
          decideBy: ph.Date({ required: true }),
        },
      }),
      errors: [NotAllowed, WrongStage, DeadlinePassed],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        requireStage(
          state,
          ["CONSIDERING", "PREPARING", "MISSED"],
          "The decision date can change only while the application is being considered or prepared, or to reopen a missed one.",
        );
        const missed = state.stage === "MISSED";
        if (
          missed &&
          (input.cutOff == null ||
            (state.cutOff != null &&
              !isLater(input.cutOff.at, state.cutOff.at)))
        ) {
          throw new errors.DeadlinePassed(
            "A missed application reopens only with a deadline later than the one it missed.",
          );
        }
        const cutOff = input.cutOff ?? state.cutOff;
        if (cutOff != null && isLater(input.decideBy, cutOff.at)) {
          throw new errors.DeadlinePassed(
            "The decision can't be due after the deadline.",
          );
        }
        state.cutOff = cutOff == null ? null : { ...cutOff };
        state.decideBy = input.decideBy;
        state.decideByChosen = true;
        if (missed) {
          // A reopened application is considered again, so a go made before
          // the missed deadline no longer stands, and a later miss asks why
          // again. Both stay in the document's history of operations.
          state.stage = "CONSIDERING";
          state.closedOn = null;
          state.decision = null;
          state.missedWhy = null;
        }
      },
    }),

    setAiRule: global({
      description:
        "Set what may be done with AI on this application. Anyone, and any job, can ban it. Any other rule needs a decider. A ban before submission removes what a model wrote, except a statement a person edited, and reopens those rows. While answering a request, it does so for the rows of open requests.",
      input: ph.input({
        fields: { rule: ph.ref(AiRuleKind, { required: true }) },
      }),
      errors: [NotAllowed],
      reduce(state, input, { action }) {
        if (input.rule !== "BANNED") {
          requireDecider(state.people, action);
          state.aiRule = input.rule;
          return;
        }
        state.aiRule = "BANNED";
        state.match = null;
        state.matchClaim = null;
        state.matchRequestedAt = null;
        state.matchProblem = null;
        applyBan(state);
      },
    }),
  }),
});
