/**
 * What the company builds, has done and plans. A job reads it from the vault
 * and proposes it. It counts only once a person confirms it, and what they
 * confirm is what they saw, with their corrections (ADR 0056).
 */
import type { Action } from "document-model";
import { ph } from "document-model";
import { signatureOf } from "../../../signature.js";
import {
  FactsOutcomeKind,
  grantCompanyModel,
  ProfileLineInput,
} from "../definition.js";
import { NoProposal, NoSigner, ProfileLineInvalid } from "../errors.js";

/** A short profile: what a person reads in a minute. */
const LINES_MOST = 30;

type Source = {
  kind: "EVIDENCE" | "VAULT" | "CALL" | "WEB" | "PERSON";
  documentId?: string | null;
  fileId?: string | null;
  url?: string | null;
  page?: number | null;
  quote?: string | null;
  seenAt: string;
};
type Line = {
  id: string;
  kind: "BUILDS" | "DONE" | "PLANS";
  text: string;
  sources: Source[];
};

/** The lines as they are kept. Each needs its own id, a text and a source. */
function kept(lines: readonly Line[]) {
  if (lines.length === 0 || lines.length > LINES_MOST) {
    throw new ProfileLineInvalid(
      `A profile has between 1 and ${LINES_MOST} lines.`,
    );
  }
  if (new Set(lines.map((line) => line.id)).size !== lines.length) {
    throw new ProfileLineInvalid("Two lines of the profile share an id.");
  }
  return lines.map(({ id, kind, text, sources }) => {
    if (text.trim() === "" || sources.length === 0) {
      throw new ProfileLineInvalid(
        "A line of the profile needs a text and a source.",
      );
    }
    return {
      id,
      kind,
      text: text.trim(),
      sources: sources.map((source) => ({
        kind: source.kind,
        documentId: source.documentId ?? null,
        fileId: source.fileId ?? null,
        url: source.url ?? null,
        page: source.page ?? null,
        quote: source.quote ?? null,
        seenAt: source.seenAt,
      })),
    };
  });
}

/** The person who signed. A job and an unsigned action are refused. */
function personOf(action: Action): string {
  const address = signatureOf(action)?.user?.address;
  if (!address) throw new NoSigner("Sign in to decide on the profile.");
  return address.toLowerCase();
}

export const grantCompanyProfile = grantCompanyModel.module("profile", {
  description: "What the company builds, has done and plans, from the vault",
  operations: ({ global }) => ({
    requestProfile: global({
      description: "Ask for the profile to be read from the vault again.",
      input: ph.input({ fields: { at: ph.DateTime({ required: true }) } }),
      reduce(state, input) {
        state.profileAskedAt = input.at;
        state.profileOutcome = null;
      },
    }),

    proposeProfile: global({
      description:
        "Propose a whole profile, in place of an earlier proposal. The confirmed one stays until a person answers.",
      input: ph.input({
        fields: {
          lines: ph.list(ph.ref(ProfileLineInput, { required: true }), {
            required: true,
          }),
          basis: ph.String({ required: true }),
          at: ph.DateTime({ required: true }),
        },
      }),
      errors: [ProfileLineInvalid],
      reduce(state, input) {
        state.proposedProfile = { lines: kept(input.lines), at: input.at };
        state.profileBasis = input.basis;
        state.profileAskedAt = null;
        state.profileOutcome = null;
      },
    }),

    finishProfile: global({
      description: "The look for a profile ended without a proposal, and why.",
      input: ph.input({
        fields: {
          at: ph.DateTime({ required: true }),
          outcome: ph.ref(FactsOutcomeKind, { required: true }),
          reason: ph.String({
            description: "Why it stopped, as a short code.",
          }),
          basis: ph.String({
            description: "Left out when the notes were not read to the end.",
          }),
        },
      }),
      reduce(state, input) {
        state.profileAskedAt = null;
        state.profileOutcome = {
          at: input.at,
          outcome: input.outcome,
          count: null,
          reason: input.reason ?? null,
        };
        if (input.basis != null) state.profileBasis = input.basis;
      },
    }),

    confirmProfile: global({
      description:
        "A person confirms the profile, with their corrections. Who confirmed comes from the signature.",
      input: ph.input({
        fields: {
          lines: ph.list(ph.ref(ProfileLineInput, { required: true }), {
            required: true,
          }),
          at: ph.DateTime({ required: true }),
        },
      }),
      errors: [ProfileLineInvalid, NoSigner],
      reduce(state, input, { action }) {
        const confirmedBy = personOf(action);
        state.profile = {
          lines: kept(input.lines),
          confirmedBy,
          confirmedAt: input.at,
        };
        state.proposedProfile = null;
        state.profileOutcome = null;
      },
    }),

    dismissProfile: global({
      description:
        "A person turns a proposal down. The profile stays as it was, and the same notes propose nothing again.",
      input: ph.input({ fields: { at: ph.DateTime({ required: true }) } }),
      errors: [NoProposal, NoSigner],
      reduce(state, _input, { action }) {
        personOf(action);
        if (state.proposedProfile == null) {
          throw new NoProposal("No profile waits for an answer.");
        }
        state.proposedProfile = null;
      },
    }),

    leaveOutNote: global({
      description:
        "Leave a vault note out of the profile, or let it in again. What rests on that note alone goes with it.",
      input: ph.input({
        fields: {
          noteId: ph.PHID({ required: true }),
          leftOut: ph.Boolean({ required: true }),
        },
      }),
      errors: [NoSigner],
      reduce(state, input, { action }) {
        personOf(action);
        const others = (state.profileLeftOut ?? []).filter(
          (id) => id !== input.noteId,
        );
        // Other notes are read next time, so the last look no longer counts.
        state.profileBasis = null;
        state.profileLeftOut = input.leftOut
          ? [...others, input.noteId]
          : others;
        if (!input.leftOut) return;
        const without = <T extends { lines: Line[] }>(held: T): T | null => {
          const lines = held.lines.flatMap((line) => {
            const sources = line.sources.filter(
              (source) => source.documentId !== input.noteId,
            );
            return sources.length === 0 ? [] : [{ ...line, sources }];
          });
          return lines.length === 0 ? null : { ...held, lines };
        };
        if (state.profile != null) state.profile = without(state.profile);
        if (state.proposedProfile != null) {
          state.proposedProfile = without(state.proposedProfile);
        }
      },
    }),
  }),
});
