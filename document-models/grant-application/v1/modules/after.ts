/**
 * After the submission: the funder's requests for missing items, the result,
 * how long files are kept after a win, and what we learned.
 */
import { ph } from "document-model";
import { grantApplicationModel, ResultReason } from "../definition.js";
import {
  AlreadyRejected,
  DueBeforeReceived,
  DuplicateId,
  LessonNotFound,
  NotAllowed,
  NotFunded,
  NothingAsked,
  NothingProposed,
  PackageNotFound,
  ReasonRequired,
  RequestAnswered,
  RequestNotFound,
  RowNotFound,
  WrongPackagePurpose,
  WrongStage,
} from "../errors.js";
import { PointsInput } from "../inputs.js";
import {
  applyBan,
  type ApplicationState,
  endRequests,
  findRow,
  isLater,
  requireStage,
} from "../rules.js";
import { requireDecider, requirePerson } from "../signer.js";

const SENT = ["SUBMITTED", "ANSWERING"] as const;

/** Refuse unless the request names at least one row, and only rows we have. */
function requireRows(state: ApplicationState, rowIds: readonly string[]): void {
  if (rowIds.length === 0) {
    throw new NothingAsked("Name at least one row that answers the request.");
  }
  for (const rowId of rowIds) findRow(state, rowId);
}

function requireDueAfterReceived(receivedAt: string, dueAt: string): void {
  if (isLater(receivedAt, dueAt)) {
    throw new DueBeforeReceived(
      "A request can't be due before it was received.",
    );
  }
}

/** The request with the id, when it is not answered yet. */
function openRequest(state: ApplicationState, id: string) {
  const request = state.requests.find((each) => each.id === id);
  if (request === undefined) {
    throw new RequestNotFound(`No request has id ${id}.`);
  }
  if (request.answeredAt != null) {
    throw new RequestAnswered(
      "The request is already answered, so it stays as it is.",
    );
  }
  return request;
}

/** With no request left open, an application that was answering is submitted again. */
function leaveAnswering(state: ApplicationState): void {
  const open = state.requests.some((each) => each.answeredAt == null);
  if (state.stage === "ANSWERING" && !open) state.stage = "SUBMITTED";
}

export const grantApplicationAfter = grantApplicationModel.module("after", {
  description: "Requests from the funder, the result and the lessons",
  operations: ({ global }) => ({
    recordRequest: global({
      description:
        "Record the funder's request for missing items and the rows that answer it. Those rows can then change. If AI is banned, what a model wrote in them is removed.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          receivedAt: ph.DateTime({ required: true }),
          dueAt: ph.DateTime({ required: true }),
          timeZone: ph.String({ required: true }),
          text: ph.String({ required: true }),
          rowIds: ph.list(ph.OID({ required: true }), { required: true }),
          letterId: ph.PHID(),
        },
      }),
      errors: [
        NotAllowed,
        WrongStage,
        DuplicateId,
        NothingAsked,
        RowNotFound,
        DueBeforeReceived,
      ],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        requireStage(
          state,
          SENT,
          "The funder asks for missing items only after submission.",
        );
        if (state.requests.some((each) => each.id === input.id)) {
          throw new errors.DuplicateId(`A request already has id ${input.id}.`);
        }
        requireRows(state, input.rowIds);
        requireDueAfterReceived(input.receivedAt, input.dueAt);
        state.requests.push({
          id: input.id,
          receivedAt: input.receivedAt,
          dueAt: input.dueAt,
          timeZone: input.timeZone,
          text: input.text,
          rowIds: [...new Set(input.rowIds)],
          letterId: input.letterId ?? null,
          answeredAt: null,
          packageId: null,
        });
        state.stage = "ANSWERING";
        if (state.aiRule === "BANNED") applyBan(state);
      },
    }),

    correctRequest: global({
      description:
        "A person corrects a funder's request that is not answered yet: when it came, when it is due, its text, its letter and the rows that answer it. A field left out is not changed, and a null letter empties it. While answering, the rows it now names can change and the rows it no longer names can't. If AI is banned, what a model wrote in the rows of open requests is removed, as when a request is recorded.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          receivedAt: ph.DateTime(),
          dueAt: ph.DateTime(),
          timeZone: ph.String(),
          text: ph.String(),
          rowIds: ph.list(ph.OID({ required: true })),
          letterId: ph.PHID(),
        },
      }),
      errors: [
        NotAllowed,
        RequestNotFound,
        RequestAnswered,
        NothingAsked,
        RowNotFound,
        DueBeforeReceived,
      ],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        const request = openRequest(state, input.id);
        if (input.rowIds != null) requireRows(state, input.rowIds);
        const receivedAt = input.receivedAt ?? request.receivedAt;
        const dueAt = input.dueAt ?? request.dueAt;
        requireDueAfterReceived(receivedAt, dueAt);
        request.receivedAt = receivedAt;
        request.dueAt = dueAt;
        request.timeZone = input.timeZone ?? request.timeZone;
        request.text = input.text ?? request.text;
        if (input.rowIds != null) request.rowIds = [...new Set(input.rowIds)];
        if (input.letterId !== undefined) request.letterId = input.letterId;
        if (state.aiRule === "BANNED") applyBan(state);
      },
    }),

    removeRequest: global({
      description:
        "A person removes a funder's request that was recorded by mistake and is not answered yet. Its rows can no longer change, unless another open request names them. When no request is left open, an application that was answering is submitted again.",
      input: ph.input({ fields: { id: ph.OID({ required: true }) } }),
      errors: [NotAllowed, RequestNotFound, RequestAnswered],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        const request = openRequest(state, input.id);
        state.requests = state.requests.filter(
          (each) => each.id !== request.id,
        );
        leaveAnswering(state);
      },
    }),

    markRequestAnswered: global({
      description:
        "Record when a request was answered and with which package, one built to answer the funder. When no request is left open, the application is submitted again.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          answeredAt: ph.DateTime({ required: true }),
          packageId: ph.OID({ required: true }),
        },
      }),
      errors: [
        NotAllowed,
        RequestNotFound,
        PackageNotFound,
        WrongPackagePurpose,
      ],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        const request = state.requests.find((each) => each.id === input.id);
        if (request === undefined) {
          throw new errors.RequestNotFound(`No request has id ${input.id}.`);
        }
        const sent = state.packages.find((each) => each.id === input.packageId);
        if (sent === undefined) {
          throw new errors.PackageNotFound(
            `No package has id ${input.packageId}.`,
          );
        }
        if (sent.purpose !== "ANSWER") {
          throw new errors.WrongPackagePurpose(
            "Record the answer with a package that was built to answer the funder.",
          );
        }
        request.answeredAt = input.answeredAt;
        request.packageId = input.packageId;
        leaveAnswering(state);
      },
    }),

    proposeResult: global({
      description:
        "A job stores a result it found on a winners list, for a person to confirm. Refused once a person rejected a proposed result.",
      input: ph.input({
        fields: {
          company: ph.String({ required: true }),
          amount: ph.Money(),
          url: ph.URL({ required: true }),
          page: ph.Int(),
          foundAt: ph.DateTime({ required: true }),
        },
      }),
      errors: [WrongStage, AlreadyRejected],
      reduce(state, input, { errors }) {
        requireStage(
          state,
          SENT,
          "A result is proposed only for a submitted application.",
        );
        if (state.proposedResult?.rejected) {
          throw new errors.AlreadyRejected(
            "A person rejected the proposed result. Only a decider records the result now.",
          );
        }
        state.proposedResult = {
          company: input.company,
          amount: input.amount ?? null,
          url: input.url,
          page: input.page ?? null,
          foundAt: input.foundAt,
          rejected: false,
        };
      },
    }),

    rejectProposedResult: global({
      description: "A person says the proposed result is not ours.",
      input: ph.input({ fields: {} }),
      errors: [NotAllowed, NothingProposed],
      reduce(state, _input, { action, errors }) {
        requirePerson(state.people, action);
        if (state.proposedResult == null) {
          throw new errors.NothingProposed("No result is proposed.");
        }
        state.proposedResult.rejected = true;
      },
    }),

    recordResult: global({
      description:
        "A decider records the funder's decision. The application closes on the day of the decision and its open requests end. A rejection needs its reason.",
      input: ph.input({
        fields: {
          funded: ph.Boolean({ required: true }),
          reason: ph.ref(ResultReason, {
            description:
              "Why the funder said no. Not kept for a funded result.",
          }),
          decidedOn: ph.Date({ required: true }),
          amount: ph.Money(),
          total: ph.Float({ description: "The total of the points." }),
          points: ph.list(ph.ref(PointsInput, { required: true }), {
            required: true,
          }),
          letterId: ph.PHID(),
        },
      }),
      errors: [NotAllowed, WrongStage, ReasonRequired],
      reduce(state, input, { action, errors }) {
        const by = requireDecider(state.people, action);
        requireStage(
          state,
          SENT,
          "A result can be recorded only for a submitted application.",
        );
        const reason = input.reason ?? null;
        if (!input.funded && reason === null) {
          throw new errors.ReasonRequired(
            "Say why the funder rejected the application.",
          );
        }
        state.result = {
          funded: input.funded,
          reason: input.funded ? null : reason,
          decidedOn: input.decidedOn,
          amount: input.amount ?? null,
          total: input.total ?? null,
          points: input.points.map((each) => ({
            id: each.id,
            criterionId: each.criterionId,
            points: each.points ?? null,
            comment: each.comment ?? null,
          })),
          letterId: input.letterId ?? null,
          by,
        };
        state.stage = "DECIDED";
        state.closedOn = input.decidedOn;
        endRequests(state);
      },
    }),

    undoResult: global({
      description:
        "A decider takes back a result recorded by mistake. The application is submitted again, or answering if a request is still open. If AI was banned meanwhile, what a model wrote in the rows of open requests is removed. A write-back not sent yet goes, since it carries the result; one the vault took stays as the record of what was sent.",
      input: ph.input({ fields: {} }),
      errors: [NotAllowed, WrongStage],
      reduce(state, _input, { action }) {
        requireDecider(state.people, action);
        requireStage(
          state,
          ["DECIDED"],
          "Only a decided application has a result to undo.",
        );
        const open = state.requests.some((each) => each.answeredAt == null);
        state.result = null;
        state.stage = open ? "ANSWERING" : "SUBMITTED";
        state.closedOn = null;
        state.keepFilesUntil = null;
        if (state.writeBack != null && state.writeBack.sentAt == null) {
          state.writeBack = null;
          state.writeBackAskedAt = null;
        }
        // A ban set after the decision removed nothing, because nothing could change then.
        if (state.aiRule === "BANNED") applyBan(state);
      },
    }),

    setKeepFilesUntil: global({
      description:
        "After a funded result, set how long the grant contract says files must be kept.",
      input: ph.input({ fields: { date: ph.Date({ required: true }) } }),
      errors: [NotAllowed, NotFunded],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        if (!state.result?.funded) {
          throw new errors.NotFunded(
            "Files are kept longer only after a funded result.",
          );
        }
        state.keepFilesUntil = input.date;
      },
    }),

    setLesson: global({
      description: "Add a lesson, or change the one with this id.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          text: ph.String({ required: true }),
          requirementId: ph.OID(),
          criterionId: ph.OID(),
        },
      }),
      errors: [NotAllowed],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        const lesson = {
          id: input.id,
          text: input.text,
          requirementId: input.requirementId ?? null,
          criterionId: input.criterionId ?? null,
        };
        const index = state.lessons.findIndex((each) => each.id === input.id);
        if (index === -1) state.lessons.push(lesson);
        else state.lessons[index] = lesson;
      },
    }),

    removeLesson: global({
      description: "Remove a lesson.",
      input: ph.input({ fields: { id: ph.OID({ required: true }) } }),
      errors: [NotAllowed, LessonNotFound],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        const lessons = state.lessons.filter((each) => each.id !== input.id);
        if (lessons.length === state.lessons.length) {
          throw new errors.LessonNotFound(`No lesson has id ${input.id}.`);
        }
        state.lessons = lessons;
      },
    }),
  }),
});
