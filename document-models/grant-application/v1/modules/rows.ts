/**
 * The rows: one for each thing we must send. A row comes from a requirement
 * of the call or from an extra item. A job drafts it or asks a question, and
 * a person writes, confirms, reopens or skips it.
 */
import { ph } from "document-model";
import {
  AskedBy,
  grantApplicationModel,
  LimitUnit,
  RequirementKind,
} from "../definition.js";
import {
  AiNotAllowed,
  BriefNotConfirmed,
  DuplicateId,
  EmptyRow,
  HeldByPerson,
  ItemNotFound,
  NoQuestion,
  NoSource,
  NotAllowed,
  NotAskedFor,
  NotPartner,
  RowIsMandatory,
  RowChanged,
  RowNotFound,
  WrongStage,
} from "../errors.js";
import { CutOffInput, StatementInput } from "../inputs.js";
import {
  endsOpenRequest,
  findRow,
  forgetChange,
  hasContent,
  isAskedFor,
  newRow,
  requireAi,
  requireChangeable,
  requireNeeded,
  rowSnapshot,
  requireStage,
  toSources,
  touch,
} from "../rules.js";
import type { ApplicationState } from "../rules.js";
import { requirePerson } from "../signer.js";

export const SyncRequirementInput = ph.input("SyncRequirementInput", {
  description: "A requirement of the call, as it stands now.",
  fields: {
    id: ph.OID({ required: true }),
    rowId: ph.OID({
      required: true,
      description: "The id of the row to add when the requirement has none.",
    }),
    mandatory: ph.Boolean({ required: true }),
    gone: ph.Boolean({ required: true }),
    changedIn: ph.Int({
      required: true,
      description: "The call version that last changed it.",
    }),
  },
});

export const SyncConditionInput = ph.input("SyncConditionInput", {
  description: "A condition of the call, as it stands now.",
  fields: {
    id: ph.OID({ required: true }),
    gone: ph.Boolean({ required: true }),
    changedIn: ph.Int({ required: true }),
  },
});

/**
 * Marks each item the call added or changed after the version we matched,
 * and forgets the mark of an item that is gone. The first match marks
 * nothing: there was no earlier version to compare with.
 */
function markChanges(
  state: ApplicationState,
  items: readonly { id: string; gone: boolean; changedIn: number }[],
  matched: number,
): void {
  const marks = new Map(
    (state.changedByCall ?? []).map((each) => [each.itemId, each]),
  );
  let changed = false;
  for (const item of items) {
    if (item.gone) {
      changed = marks.delete(item.id) || changed;
    } else if (matched > 0 && item.changedIn > matched) {
      marks.set(item.id, { itemId: item.id, changedIn: item.changedIn });
      changed = true;
    }
  }
  if (changed) state.changedByCall = [...marks.values()];
}

const LEAD_STAGES = ["PREPARING"] as const;
const FUNDER_STAGES = ["SUBMITTED", "ANSWERING"] as const;

export const DraftStoppedInput = ph.input("DraftStoppedInput", {
  fields: {
    at: ph.DateTime({ required: true }),
    why: ph.String({
      required: true,
      description: "In plain words, written by the job. Never a model's text.",
    }),
  },
});

export const grantApplicationRows = grantApplicationModel.module("rows", {
  description: "A row for each thing to send, its draft and its confirmation",
  operations: ({ global }) => ({
    syncCall: global({
      description:
        "Match the application to its call while it is being considered or prepared. Adds a row for each requirement without one, sets a row to not needed when its requirement is gone, reopens a row whose requirement changed, and removes the judgement of a changed or gone condition, even a person's. After the first match, it marks each item a newer version added or changed until a person acts on it, and forgets the mark of an item that is gone. A newer call version empties the reading check and marks every package outdated. A partner's rows are left alone. An older call version changes nothing.",
      input: ph.input({
        fields: {
          callVersion: ph.Int({ required: true }),
          cutOff: ph.ref(CutOffInput, {
            description: "The deadline we aim for, with its current time.",
          }),
          decideBy: ph.Date({
            description: "Ignored when a person chose the date.",
          }),
          requirements: ph.list(
            ph.ref(SyncRequirementInput, { required: true }),
            { required: true },
          ),
          conditions: ph.list(ph.ref(SyncConditionInput, { required: true }), {
            required: true,
          }),
        },
      }),
      errors: [WrongStage, DuplicateId],
      reduce(state, input, { errors }) {
        requireStage(
          state,
          // A no-go can be turned into a go, and that go must be for the call as it is now.
          ["CONSIDERING", "PREPARING", "NO_GO"],
          "An application follows its call only while it is being considered or prepared, or after a no-go.",
        );
        const matched = state.callVersion;
        if (input.callVersion < matched) return;
        const requirements = state.role === "PARTNER" ? [] : input.requirements;
        const missing = new Map(
          requirements
            .filter(
              (requirement) =>
                !requirement.gone &&
                !state.rows.some((row) => row.askedById === requirement.id),
            )
            .map((requirement) => [requirement.id, requirement]),
        );
        const rowIds = new Set(state.rows.map((row) => row.id));
        for (const requirement of missing.values()) {
          if (rowIds.has(requirement.rowId)) {
            throw new errors.DuplicateId(
              `A row already has id ${requirement.rowId}.`,
            );
          }
          rowIds.add(requirement.rowId);
        }

        let rowsChanged = missing.size > 0;
        for (const requirement of requirements) {
          const row = state.rows.find(
            (each) => each.askedById === requirement.id,
          );
          if (row === undefined) continue;
          if (requirement.gone) {
            if (row.state === "NOT_NEEDED") continue;
            row.state = "NOT_NEEDED";
          } else if (requirement.changedIn > matched) {
            row.state = "OPEN";
            row.mandatory = requirement.mandatory;
          } else continue;
          rowsChanged = true;
        }
        for (const requirement of missing.values()) {
          state.rows.push(
            newRow(requirement.rowId, requirement.id, requirement.mandatory),
          );
        }

        const stale = new Set(
          input.conditions
            .filter(
              (condition) => condition.gone || condition.changedIn > matched,
            )
            .map((condition) => condition.id),
        );
        state.judgements = state.judgements.filter(
          (each) => !stale.has(each.conditionId),
        );
        markChanges(state, [...requirements, ...input.conditions], matched);

        if (input.callVersion > matched) {
          state.readingCheck = null;
          for (const each of state.packages) each.outdated = true;
        }
        if (rowsChanged) touch(state);
        if (input.cutOff != null) state.cutOff = { ...input.cutOff };
        if (input.decideBy != null && !state.decideByChosen) {
          state.decideBy = input.decideBy;
        }
        state.callVersion = input.callVersion;
      },
    }),

    setExtraItem: global({
      description:
        "Add or change something the call does not list, with a row of its own. A lead's item needs us to be a partner and the application to be in preparation. A funder's item can be added after submission. Changing an item reopens its row.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          from: ph.ref(AskedBy, { required: true }),
          text: ph.String({ required: true }),
          kind: ph.ref(RequirementKind, { required: true }),
          mandatory: ph.Boolean({ required: true }),
          limit: ph.Int(),
          limitUnit: ph.ref(LimitUnit),
          dueAt: ph.DateTime(),
          rowId: ph.OID({
            required: true,
            description: "The id of the row to add when the item is new.",
          }),
        },
      }),
      errors: [NotAllowed, NotPartner, WrongStage, DuplicateId],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        if (input.from === "LEAD") {
          if (state.role !== "PARTNER") {
            throw new errors.NotPartner(
              "Only a partner's application holds items asked by the lead.",
            );
          }
          requireStage(
            state,
            LEAD_STAGES,
            "A lead's item can be added only while the application is being prepared.",
          );
        } else {
          requireStage(
            state,
            FUNDER_STAGES,
            "A funder's item can be added only after submission.",
          );
        }
        const index = state.extraItems.findIndex(
          (each) => each.id === input.id,
        );
        const row = state.rows.find((each) => each.askedById === input.id);
        if (
          row === undefined &&
          state.rows.some((each) => each.id === input.rowId)
        ) {
          throw new errors.DuplicateId(`A row already has id ${input.rowId}.`);
        }
        const item = {
          id: input.id,
          from: input.from,
          text: input.text,
          kind: input.kind,
          mandatory: input.mandatory,
          limit: input.limit ?? null,
          limitUnit: input.limitUnit ?? null,
          dueAt: input.dueAt ?? null,
        };
        if (index === -1) state.extraItems.push(item);
        else state.extraItems[index] = item;
        if (row === undefined) {
          state.rows.push(newRow(input.rowId, input.id, input.mandatory));
        } else {
          row.mandatory = input.mandatory;
          row.state = "OPEN";
        }
        touch(state);
      },
    }),

    removeExtraItem: global({
      description:
        "Remove an extra item and its row, in the stages where such an item can be added.",
      input: ph.input({ fields: { id: ph.OID({ required: true }) } }),
      errors: [NotAllowed, ItemNotFound, WrongStage],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        const item = state.extraItems.find((each) => each.id === input.id);
        if (item === undefined) {
          throw new errors.ItemNotFound(`No extra item has id ${input.id}.`);
        }
        requireStage(
          state,
          item.from === "LEAD" ? LEAD_STAGES : FUNDER_STAGES,
          item.from === "LEAD"
            ? "A lead's item can be removed only while the application is being prepared."
            : "A funder's item can be removed only after submission.",
        );
        const removed = new Set(
          state.rows
            .filter((each) => each.askedById === input.id)
            .map((each) => each.id),
        );
        state.extraItems = state.extraItems.filter(
          (each) => each.id !== input.id,
        );
        state.rows = state.rows.filter((each) => !removed.has(each.id));
        for (const request of state.requests) {
          request.rowIds = request.rowIds.filter((id) => !removed.has(id));
        }
        touch(state);
      },
    }),

    requestDraft: global({
      description:
        "Ask for the open rows to be drafted. Needs the AI rule to allow it and a confirmed brief.",
      input: ph.input({ fields: { at: ph.DateTime({ required: true }) } }),
      errors: [NotAllowed, WrongStage, AiNotAllowed, BriefNotConfirmed],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        requireStage(
          state,
          ["PREPARING", "ANSWERING"],
          "Rows are drafted only while the application is being prepared, or while answering a request.",
        );
        requireAi(state);
        if (state.brief == null || state.brief.confirmedBy == null) {
          throw new errors.BriefNotConfirmed(
            "A person must confirm the brief before anything is drafted.",
          );
        }
        state.draftAskedAt = input.at;
        state.draftStopped = null;
      },
    }),

    draftRow: global({
      description:
        "A job stores a model's draft of one row, or the question it needs answered. Every statement is stored as the model's and needs a source. Refused when the AI rule does not allow it, and on a row that is confirmed or holds a statement a person wrote or edited. Evidence is added, never removed. A new question keeps a person's answer to the earlier one until they answer again.",
      input: ph.input({
        fields: {
          rowId: ph.OID({ required: true }),
          statements: ph.list(ph.ref(StatementInput, { required: true }), {
            required: true,
          }),
          evidenceIds: ph.list(ph.PHID({ required: true }), {
            required: true,
          }),
          question: ph.String(),
        },
      }),
      errors: [
        AiNotAllowed,
        RowNotFound,
        WrongStage,
        NotAskedFor,
        HeldByPerson,
        NoSource,
      ],
      reduce(state, input, { errors }) {
        requireAi(state);
        const row = findRow(state, input.rowId);
        requireChangeable(state, row);
        requireNeeded(row);
        const held =
          row.state === "CONFIRMED" ||
          row.statements.some(
            (each) => each.madeBy === "PERSON" || each.edited,
          );
        if (held) {
          throw new errors.HeldByPerson(
            "The row is confirmed or holds a statement a person wrote or edited. A job can't change it.",
          );
        }
        if (input.statements.some((each) => each.sources.length === 0)) {
          throw new errors.NoSource(
            "Every statement a model wrote needs a source.",
          );
        }
        row.statements = input.statements.map((each) => ({
          id: each.id,
          text: each.text,
          madeBy: "MODEL" as const,
          edited: false,
          sources: toSources(each.sources),
        }));
        row.evidenceIds = [
          ...new Set([...row.evidenceIds, ...input.evidenceIds]),
        ];
        const question = input.question?.trim() ? input.question : null;
        if (question === null) {
          row.state = hasContent(row) ? "DRAFTED" : "OPEN";
        } else {
          // A person's answer to an earlier question stays: it is their
          // words, and the next answer replaces it.
          row.question = question;
          row.state = "ASKED";
        }
        touch(state);
      },
    }),

    finishDraft: global({
      description:
        "A job reports that the drafting is done. It ends the request it answers: with no request open, or with a newer one, nothing changes.",
      input: ph.input({
        fields: {
          askedAt: ph.DateTime({
            description:
              "The request this ends: the application's draftAskedAt when the drafting started. A request made since then stays open. Left out, any open request is ended.",
          }),
          stopped: ph.ref(DraftStoppedInput, {
            description:
              "Why the draft ended before every item had one. Left out when it reached them all.",
          }),
        },
      }),
      reduce(state, input) {
        if (endsOpenRequest(state.draftAskedAt, input.askedAt)) {
          state.draftAskedAt = null;
          state.draftStopped = input.stopped ?? null;
        }
      },
    }),

    answerQuestion: global({
      description:
        "A person answers the row's question. The answer is stored beside the question and the row returns to open, so the next draft can cite it.",
      input: ph.input({
        fields: {
          expectedRow: ph.String(),
          rowId: ph.OID({ required: true }),
          answer: ph.String({ required: true }),
        },
      }),
      errors: [
        NotAllowed,
        RowChanged,
        RowNotFound,
        WrongStage,
        NotAskedFor,
        NoQuestion,
      ],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        const row = findRow(state, input.rowId);
        if (input.expectedRow != null && rowSnapshot(row) !== input.expectedRow)
          throw new RowChanged("The item changed during editing.");
        requireChangeable(state, row);
        requireNeeded(row);
        if (row.question == null) {
          throw new errors.NoQuestion("The row holds no question to answer.");
        }
        row.answer = input.answer;
        row.state = "OPEN";
        touch(state);
      },
    }),

    writeRow: global({
      description:
        "A person writes the row. A new statement is stored as the person's. A statement a model wrote, matched by id, stays the model's and is marked edited. The row then needs a new confirmation. It ends the mark a call change left on the row.",
      input: ph.input({
        fields: {
          expectedRow: ph.String(),
          rowId: ph.OID({ required: true }),
          statements: ph.list(ph.ref(StatementInput, { required: true }), {
            required: true,
          }),
          evidenceIds: ph.list(ph.PHID({ required: true }), {
            required: true,
          }),
        },
      }),
      errors: [NotAllowed, RowChanged, RowNotFound, WrongStage, NotAskedFor],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        const row = findRow(state, input.rowId);
        if (input.expectedRow != null && rowSnapshot(row) !== input.expectedRow)
          throw new RowChanged("The item changed during editing.");
        requireChangeable(state, row);
        requireNeeded(row);
        const byModel = new Set(
          row.statements
            .filter((each) => each.madeBy === "MODEL")
            .map((each) => each.id),
        );
        row.statements = input.statements.map((each) => ({
          id: each.id,
          text: each.text,
          madeBy: byModel.has(each.id)
            ? ("MODEL" as const)
            : ("PERSON" as const),
          edited: byModel.has(each.id),
          sources: toSources(each.sources),
        }));
        row.evidenceIds = [...input.evidenceIds];
        row.state = hasContent(row) ? "DRAFTED" : "OPEN";
        forgetChange(state, row.askedById);
        touch(state);
      },
    }),

    confirmRow: global({
      description:
        "A person confirms the row as it stands. It needs a statement or evidence. It ends the mark a call change left on the row.",
      input: ph.input({ fields: { rowId: ph.OID({ required: true }) } }),
      errors: [NotAllowed, RowNotFound, WrongStage, NotAskedFor, EmptyRow],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        const row = findRow(state, input.rowId);
        requireChangeable(state, row);
        requireNeeded(row);
        if (!hasContent(row)) {
          throw new errors.EmptyRow(
            "A row needs a statement or evidence before it is confirmed.",
          );
        }
        row.state = "CONFIRMED";
        forgetChange(state, row.askedById);
        touch(state);
      },
    }),

    reopenRow: global({
      description:
        "A person reopens a confirmed or skipped row. Refused when the role we apply in does not ask for the row.",
      input: ph.input({ fields: { rowId: ph.OID({ required: true }) } }),
      errors: [NotAllowed, RowNotFound, WrongStage, NotAskedFor],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        const row = findRow(state, input.rowId);
        requireChangeable(state, row);
        if (!isAskedFor(state, row)) {
          throw new errors.NotAskedFor(
            "The role we apply in does not ask for this row.",
          );
        }
        row.state = "OPEN";
        touch(state);
      },
    }),

    skipRow: global({
      description:
        "A person marks an optional row as not needed. It ends the mark a call change left on the row.",
      input: ph.input({ fields: { rowId: ph.OID({ required: true }) } }),
      errors: [NotAllowed, RowNotFound, WrongStage, RowIsMandatory],
      reduce(state, input, { action, errors }) {
        requirePerson(state.people, action);
        const row = findRow(state, input.rowId);
        requireChangeable(state, row);
        if (row.mandatory) {
          throw new errors.RowIsMandatory("A mandatory row can't be skipped.");
        }
        row.state = "NOT_NEEDED";
        forgetChange(state, row.askedById);
        touch(state);
      },
    }),

    assignRow: global({
      description: "Give the row to a person from the settings.",
      input: ph.input({
        fields: {
          rowId: ph.OID({ required: true }),
          ownerId: ph.OID({ required: true }),
        },
      }),
      errors: [NotAllowed, RowNotFound],
      reduce(state, input, { action }) {
        requirePerson(state.people, action);
        findRow(state, input.rowId).ownerId = input.ownerId;
      },
    }),
  }),
});
