/**
 * The file itself. Its kind and confidentiality are set in the same
 * operation that adds it, so no job can read it first.
 */
import { ph } from "document-model";
import {
  EvidenceKind,
  FileRefInput,
  grantEvidenceModel,
} from "../definition.js";
import { AlwaysPrivate, NoFile } from "../errors.js";

const ALWAYS_PRIVATE: readonly string[] = ["CV", "EMPLOYMENT_FORM"];

/** Throws when the labels would make a private file less private. */
export function assertPrivacy(
  current: string | null | undefined,
  next: { kind: string; confidential: boolean; personal: boolean },
): void {
  if (
    current != null &&
    ALWAYS_PRIVATE.includes(current) &&
    next.kind !== current
  ) {
    throw new AlwaysPrivate(
      "A CV or an employment form keeps its kind. Upload the file again under the right kind.",
    );
  }
  if (
    ALWAYS_PRIVATE.includes(next.kind) &&
    !(next.confidential && next.personal)
  ) {
    throw new AlwaysPrivate(
      "A CV or an employment form is always confidential and personal.",
    );
  }
  if (next.personal && !next.confidential) {
    throw new AlwaysPrivate("A personal file is always confidential.");
  }
}

export const grantEvidenceFile = grantEvidenceModel.module("file", {
  description: "The file, its labels and its text",
  operations: ({ global }) => ({
    setFile: global({
      description:
        "Add the file with its kind and privacy labels in one step. A different file empties what was read from the old one.",
      input: ph.input({
        fields: {
          file: ph.ref(FileRefInput, { required: true }),
          kind: ph.ref(EvidenceKind, { required: true }),
          confidential: ph.Boolean({ required: true }),
          personal: ph.Boolean({ required: true }),
          at: ph.DateTime({ required: true }),
        },
      }),
      errors: [AlwaysPrivate],
      reduce(state, input) {
        assertPrivacy(state.kind, input);
        if (state.file?.ref !== input.file.ref) {
          state.pages = null;
          state.problem = null;
          state.readAskedAt = null;
        }
        state.file = {
          ref: input.file.ref,
          name: input.file.name,
          mimeType: input.file.mimeType,
        };
        state.addedAt ??= input.at;
        state.kind = input.kind;
        state.confidential = input.confidential;
        state.personal = input.personal;
      },
    }),

    requestFileReading: global({
      description: "Ask for the file to be split into pages of text.",
      input: ph.input({ fields: { at: ph.DateTime({ required: true }) } }),
      errors: [NoFile],
      reduce(state, input, { errors }) {
        if (state.file == null) {
          throw new errors.NoFile(
            "Add a file before asking for it to be read.",
          );
        }
        state.readAskedAt = input.at;
      },
    }),

    setFileText: global({
      description:
        "Record how many pages of text the file gave, or why it couldn't be read. Ends the reading.",
      input: ph.input({
        fields: { pages: ph.Int(), problem: ph.String() },
      }),
      errors: [NoFile],
      reduce(state, input, { errors }) {
        if (state.file == null) {
          throw new errors.NoFile("There is no file to record text for.");
        }
        state.pages = input.pages ?? null;
        state.problem = input.problem ?? null;
        state.readAskedAt = null;
      },
    }),
  }),
});
