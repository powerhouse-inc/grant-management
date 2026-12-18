/**
 * The call's files: the texts the funder publishes, by link or as a copy we
 * hold. A processor fetches them and reports each copy here. New text in a
 * file of a call we've read, or are reading, asks for a new reading. A
 * request to fetch the files again stays open until every file it waits for
 * has answered, so a fetch that stalls can be seen.
 */
import { ph } from "document-model";
import { grantCallModel } from "../definition.js";
import { DuplicateId, FileNotFound, NoFile } from "../errors.js";

type Report = { copy?: string | null; newText?: boolean | null };

/**
 * Whether a reported copy brings text the call didn't have. A report that
 * says so decides, but the same copy reported again, once its pages are
 * known, brings nothing new. An older report, without the flag, counts a
 * copy that differs from the one we hold.
 */
function bringsNewText(
  file: { copy?: string | null; pages?: number | null },
  input: Report,
): boolean {
  const differs = file.copy !== input.copy;
  if (input.newText == null) return differs;
  return input.newText && (differs || file.pages == null);
}

/**
 * Whether new text asks for a reading: on a call already read, and, for a
 * report that says whether its text is new, also while a reading is asked
 * for or under way, since that reading may have taken the old text.
 */
function asksReading(
  state: { reading: string; readAskedAt?: string | null },
  input: Report,
): boolean {
  return (
    state.reading === "READ" ||
    (input.newText != null && state.readAskedAt != null)
  );
}

export const grantCallFiles = grantCallModel.module("files", {
  description: "The funder's texts, as links and as the copies we hold",
  operations: ({ global }) => ({
    addCallFile: global({
      description:
        "Add a file of the call, by its link, by an uploaded copy, or both.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          name: ph.String({ required: true }),
          url: ph.URL(),
          copy: ph.AttachmentRef(),
        },
      }),
      errors: [
        DuplicateId.describe("A file of the call already has the id."),
        NoFile.describe("Neither a link nor a copy was given."),
      ],
      reduce(state, input, { errors }) {
        const url = input.url ?? null;
        const copy = input.copy ?? null;
        if (url === null && copy === null) {
          throw new errors.NoFile("Give the file's link or a copy of it.");
        }
        if (state.files.some((file) => file.id === input.id)) {
          throw new errors.DuplicateId(
            `A file of the call already has id ${input.id}.`,
          );
        }
        state.files.push({
          id: input.id,
          name: input.name,
          url,
          copy,
          copiedAt: null,
          pages: null,
          problem: null,
        });
      },
    }),

    setFileCopy: global({
      description:
        "Record what fetching a file brought: its copy and how many pages have text, or the problem. Without a copy, the copy we hold stays. New text asks for a new reading of a call already read, or of one whose reading is asked for or under way, and forgets that a person read the file. A report that says whether the text is new (newText) decides by that; an older report, without it, counts a copy that differs from the one we hold, and asks only on a call already read. Either way the file has answered a requested fetch, and the request is closed once no file is left to answer.",
      input: ph.input({
        fields: {
          id: ph.OID({ required: true }),
          copy: ph.AttachmentRef(),
          pages: ph.Int(),
          problem: ph.String(),
          copiedAt: ph.DateTime({ required: true }),
          newText: ph.Boolean({
            description:
              "Whether the copy brings text the call didn't have: it has text, and that text differs from the text of the copy we held. The files processor compares them, so a page whose bytes change every day without its text asks for no reading.",
          }),
        },
      }),
      errors: [FileNotFound],
      reduce(state, input, { errors }) {
        const file = state.files.find((each) => each.id === input.id);
        if (file === undefined) {
          throw new errors.FileNotFound(
            `No file of the call has id ${input.id}.`,
          );
        }
        state.fetchWaitsFor = state.fetchWaitsFor.filter(
          (id) => id !== file.id,
        );
        if (state.fetchWaitsFor.length === 0) state.fetchAskedAt = null;
        if (input.copy == null) {
          file.problem = input.problem ?? file.problem;
          return;
        }
        if (bringsNewText(file, input)) {
          if (asksReading(state, input)) state.readAskedAt = input.copiedAt;
          // A person read the text we held, not this one.
          if (state.filesReadByHand != null) {
            state.filesReadByHand = state.filesReadByHand.filter(
              (mark) => mark.fileId !== file.id,
            );
          }
        }
        file.copy = input.copy;
        file.copiedAt = input.copiedAt;
        file.pages = input.pages ?? null;
        file.problem = input.problem ?? null;
      },
    }),

    requestFetch: global({
      description:
        "Ask for the call's files to be fetched again from their links. The files processor acts on it and reports every file that has a link, changed or not. Until the last of them has answered, the call shows when the fetch was asked for. Asking again starts the wait over.",
      input: ph.input({ fields: { at: ph.DateTime({ required: true }) } }),
      errors: [NoFile.describe("No file of the call has a link to fetch.")],
      reduce(state, input, { errors }) {
        const linked = state.files.filter((file) => file.url !== null);
        if (linked.length === 0) {
          throw new errors.NoFile(
            "The call has no file with a link to fetch it from.",
          );
        }
        state.fetchAskedAt = input.at;
        state.fetchWaitsFor = linked.map((file) => file.id);
      },
    }),
  }),
});
