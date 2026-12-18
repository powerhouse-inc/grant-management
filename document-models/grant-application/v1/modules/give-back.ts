/**
 * Giving back to the knowledge vault after the result (ADR 0043). A person
 * approves exactly what goes; a job sends it through the vault's own
 * intake and records what became of it. Once sent, nothing here changes.
 */
import { ph } from "document-model";
import { grantApplicationModel } from "../definition.js";
import {
  NotAllowed,
  NothingApproved,
  NothingIncluded,
  PartNotAllowed,
  WriteBackChanged,
  WriteBackSent,
  WrongStage,
} from "../errors.js";
import { WriteBackPartInput } from "../inputs.js";
import { type ApplicationState, requireStage } from "../rules.js";
import { requirePerson } from "../signer.js";

type Part = NonNullable<ApplicationState["writeBack"]>["parts"][number];
type PartInput = {
  kind: Part["kind"];
  fromId?: string | null;
  heading: string;
  text: string;
};

/** The write-back, unless it was sent. A sent one never changes. */
function unsent(state: ApplicationState) {
  const writeBack = state.writeBack ?? null;
  if (writeBack === null) {
    throw new NothingApproved("No write-back has been approved.");
  }
  if (writeBack.sentAt != null) {
    throw new WriteBackSent(
      "The write-back was sent to the vault, so it stays as it is.",
    );
  }
  return writeBack;
}

/**
 * A part as it is kept: it must name something that may go back, and
 * whether AI wrote it comes from the row's statements, never from the input.
 */
function toPart(state: ApplicationState, input: PartInput): Part {
  const fromId = input.fromId ?? null;
  let byAi = false;
  if (input.kind === "BRIEF" || input.kind === "DECISION") {
    if (fromId !== null) {
      throw new PartNotAllowed("A brief or decision part names no id.");
    }
    if (input.kind === "BRIEF" && state.brief?.confirmedBy == null) {
      throw new PartNotAllowed(
        "Only a confirmed brief goes back to the vault.",
      );
    }
  } else if (input.kind === "ROW") {
    const row = state.rows.find((each) => each.id === fromId);
    if (row === undefined || row.state !== "CONFIRMED") {
      throw new PartNotAllowed(
        "Only the answer of a confirmed row goes back to the vault.",
      );
    }
    byAi = row.statements.some((each) => each.madeBy === "MODEL");
  } else if (!state.lessons.some((each) => each.id === fromId)) {
    throw new PartNotAllowed(
      "Only a lesson of this application goes back to the vault.",
    );
  }
  return {
    kind: input.kind,
    fromId,
    heading: input.heading,
    text: input.text,
    byAi,
  };
}

export const grantApplicationGiveBack = grantApplicationModel.module(
  "give-back",
  {
    description: "Giving what we learned back to the knowledge vault",
    operations: ({ global }) => ({
      approveWriteBack: global({
        description:
          "A person approves what goes back to the knowledge vault after the result: the parts exactly as they will be sent. Approving again before it was sent replaces them. A job then sends it.",
        input: ph.input({
          fields: {
            title: ph.String({ required: true }),
            header: ph.String({ required: true }),
            parts: ph.list(ph.ref(WriteBackPartInput, { required: true }), {
              required: true,
            }),
            at: ph.DateTime({ required: true }),
          },
        }),
        errors: [
          NotAllowed,
          WrongStage,
          WriteBackSent,
          NothingIncluded,
          PartNotAllowed,
        ],
        reduce(state, input, { action, errors }) {
          const by = requirePerson(state.people, action);
          requireStage(
            state,
            ["DECIDED"],
            "Only a decided application goes back to the vault.",
          );
          if (state.writeBack?.sentAt != null) {
            throw new errors.WriteBackSent(
              "The write-back was sent to the vault, so it stays as it is.",
            );
          }
          if (input.parts.length === 0) {
            throw new errors.NothingIncluded(
              "Include at least one part, or don't give anything back.",
            );
          }
          const parts = input.parts.map((each) => toPart(state, each));
          const keys = new Set(
            parts.map((each) => `${each.kind}:${each.fromId}`),
          );
          if (keys.size !== parts.length) {
            throw new errors.PartNotAllowed("A part is included twice.");
          }
          state.writeBack = {
            title: input.title,
            header: input.header,
            parts,
            approvedBy: by,
            approvedAt: input.at,
            sourceId: null,
            sentAt: null,
            failed: null,
          };
          state.writeBackAskedAt = input.at;
        },
      }),

      recordWriteBackSent: global({
        description:
          "A job records that the vault took the approved write-back, with the id of the source it became. From then on the write-back can't change.",
        input: ph.input({
          fields: {
            sourceId: ph.String({ required: true }),
            at: ph.DateTime({ required: true }),
            askedAt: ph.DateTime({
              description:
                "The approval this send carried: the write-back's approvedAt when the send began. Left out, the one approved now.",
            }),
          },
        }),
        errors: [NothingApproved, WriteBackSent, WriteBackChanged],
        reduce(state, input, { errors }) {
          const writeBack = unsent(state);
          if (
            input.askedAt != null &&
            Date.parse(input.askedAt) !== Date.parse(writeBack.approvedAt)
          ) {
            throw new errors.WriteBackChanged(
              "A person approved the write-back again after this send began.",
            );
          }
          writeBack.sourceId = input.sourceId;
          writeBack.sentAt = input.at;
          writeBack.failed = null;
          state.writeBackAskedAt = null;
        },
      }),

      recordWriteBackFailed: global({
        description:
          "A job records why the approved write-back could not be sent. A person can approve it again to try again. A send for an older approval changes nothing.",
        input: ph.input({
          fields: {
            problem: ph.String({ required: true }),
            at: ph.DateTime({ required: true }),
            askedAt: ph.DateTime({
              description:
                "The approval this send carried: the write-back's approvedAt when the send began. Left out, the one approved now.",
            }),
          },
        }),
        errors: [NothingApproved, WriteBackSent],
        reduce(state, input) {
          const writeBack = unsent(state);
          // A newer approval has its own send, which answers for it.
          if (
            input.askedAt != null &&
            Date.parse(input.askedAt) !== Date.parse(writeBack.approvedAt)
          ) {
            return;
          }
          writeBack.failed = { problem: input.problem, at: input.at };
          state.writeBackAskedAt = null;
        },
      }),
    }),
  },
);
