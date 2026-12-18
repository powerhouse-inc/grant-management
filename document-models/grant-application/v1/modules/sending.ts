/**
 * Packages and the submission. The package is built outside the document and
 * only recorded here. A person submits by hand, and a decider records it.
 */
import { ph } from "document-model";
import { grantApplicationModel, PackagePurpose } from "../definition.js";
import {
  AlreadyAnswered,
  BlockersOpen,
  DuplicateId,
  NotAllowed,
  NotChecked,
  PackageNotFound,
  RowsNotConfirmed,
  WrongPackagePurpose,
  WrongStage,
} from "../errors.js";
import { FileRefInput } from "../inputs.js";
import {
  applyBan,
  closedDay,
  endRequests,
  isSettled,
  openRequestRowIds,
  requireStage,
} from "../rules.js";
import { requireDecider, requirePerson } from "../signer.js";

export const grantApplicationSending = grantApplicationModel.module("sending", {
  description: "Packages, the submission and withdrawing",
  operations: ({ global }) => ({
    addPackage: global({
      description:
        "Record a package that was built. A review package can always be built. A package to submit needs current checks, no blocking finding and every mandatory row confirmed, in an application that is being prepared or was missed. A package that answers the funder needs every row of the open requests confirmed.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          purpose: ph.ref(PackagePurpose, { required: true }),
          file: ph.ref(FileRefInput, { required: true }),
          personalFileIds: ph.list(ph.PHID({ required: true }), {
            required: true,
          }),
          builtAt: ph.DateTime({ required: true }),
          callVersion: ph.Int({ required: true }),
        },
      }),
      errors: [
        NotAllowed,
        DuplicateId,
        WrongStage,
        NotChecked,
        BlockersOpen,
        RowsNotConfirmed,
      ],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        if (state.packages.some((each) => each.id === input.id)) {
          throw new errors.DuplicateId(`A package already has id ${input.id}.`);
        }
        if (input.purpose === "SUBMIT") {
          // A missed application may have been submitted in time. Recording that needs this package.
          requireStage(
            state,
            ["PREPARING", "MISSED"],
            "A package to submit can be built only for an application that is being prepared or was missed.",
          );
          if (state.checkedAt == null) {
            throw new errors.NotChecked(
              "Run the checks again before building the package to submit.",
            );
          }
          if (state.findings.some((each) => each.blocks)) {
            throw new errors.BlockersOpen(
              "A blocking finding is open. Fix it and run the checks again.",
            );
          }
          if (state.rows.some((each) => each.mandatory && !isSettled(each))) {
            throw new errors.RowsNotConfirmed(
              "Every mandatory row must be confirmed first.",
            );
          }
        }
        if (input.purpose === "ANSWER") {
          requireStage(
            state,
            ["ANSWERING"],
            "A package that answers the funder can be built only while a request is open.",
          );
          const named = openRequestRowIds(state);
          const unsettled = state.rows.some(
            (each) => named.has(each.id) && !isSettled(each),
          );
          if (unsettled) {
            throw new errors.RowsNotConfirmed(
              "Every row the funder's open requests name must be confirmed first.",
            );
          }
        }
        state.packages.push({
          id: input.id,
          purpose: input.purpose,
          file: { ...input.file },
          personalFileIds: [...input.personalFileIds],
          builtAt: input.builtAt,
          callVersion: input.callVersion,
          outdated: input.callVersion !== state.callVersion,
        });
      },
    }),

    markSubmitted: global({
      description:
        "A decider records that a package built to submit was submitted, or handed to the lead. Never refused because the package is outdated: the person has already submitted. A missed application can still be recorded as submitted.",
      input: ph.input({
        fields: {
          packageId: ph.OID({ required: true }),
          at: ph.DateTime({ required: true }),
          reference: ph.String(),
        },
      }),
      errors: [NotAllowed, WrongStage, PackageNotFound, WrongPackagePurpose],
      reduce(state, input, { action, errors }) {
        const by = requireDecider(state.people, action);
        requireStage(
          state,
          ["PREPARING", "MISSED"],
          "A submission can be recorded only for an application that is being prepared or was missed.",
        );
        const sent = state.packages.find((each) => each.id === input.packageId);
        if (sent === undefined) {
          throw new errors.PackageNotFound(
            `No package has id ${input.packageId}.`,
          );
        }
        if (sent.purpose !== "SUBMIT") {
          throw new errors.WrongPackagePurpose(
            "Record a submission with a package that was built to submit.",
          );
        }
        state.submission = {
          packageId: input.packageId,
          at: input.at,
          by,
          reference: input.reference ?? null,
        };
        state.stage = "SUBMITTED";
        state.closedOn = null;
      },
    }),

    undoSubmission: global({
      description:
        "A decider takes back a submission recorded by mistake, while no request from the funder is recorded. A request proves the funder has the submission. One recorded by mistake can be removed first. If AI is banned, what a model wrote is removed, as for any application not yet submitted.",
      input: ph.input({ fields: {} }),
      errors: [NotAllowed, WrongStage, AlreadyAnswered],
      reduce(state, _input, { action, errors }) {
        requireDecider(state.people, action);
        requireStage(
          state,
          ["SUBMITTED", "ANSWERING"],
          "Only a submitted application has a submission to undo.",
        );
        if (state.requests.length > 0) {
          throw new errors.AlreadyAnswered(
            "A request from the funder is recorded, so the submission stands. If the request was recorded by mistake, remove it first.",
          );
        }
        state.submission = null;
        state.stage = "PREPARING";
        if (state.aiRule === "BANNED") applyBan(state);
      },
    }),

    withdraw: global({
      description:
        "A decider withdraws the application. It closes and its open requests end.",
      input: ph.input({
        fields: {
          at: ph.DateTime({ required: true }),
          closedOn: ph.Date({
            description:
              "The day it closes, where the team is (ADR 0012). Without it, the day of `at`.",
          }),
        },
      }),
      errors: [NotAllowed, WrongStage],
      reduce(state, input, { action }) {
        requireDecider(state.people, action);
        requireStage(
          state,
          ["PREPARING", "SUBMITTED", "ANSWERING"],
          "Only an application that is being prepared or was submitted can be withdrawn.",
        );
        state.stage = "WITHDRAWN";
        state.closedOn = closedDay(input);
        endRequests(state);
      },
    }),
  }),
});
