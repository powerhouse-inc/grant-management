import type { Action } from "document-model";
import { describe, expect, it } from "vitest";
import { ALICE, SERVER, signed } from "../../../../tests/support/signed.js";
import { GrantCompanyV1 } from "../../index.js";
import { NoProposal, NoSigner, ProfileLineInvalid } from "../errors.js";

const { actions, reducer, utils } = GrantCompanyV1;
type Doc = ReturnType<typeof utils.createDocument>;

const MONDAY = "2026-12-21T07:00:00.000Z";
const TUESDAY = "2026-12-22T09:00:00.000Z";
const note = (documentId: string) => ({
  kind: "VAULT" as const,
  documentId,
  quote: "a bench planner for small workshops",
  seenAt: MONDAY,
});
const line = (id: string, ...notes: string[]) => ({
  id,
  kind: "BUILDS" as const,
  text: "It builds a bench planner for small workshops.",
  sources: (notes.length === 0 ? ["note-1"] : notes).map(note),
});
const kept = (each: ReturnType<typeof line>) => ({
  ...each,
  sources: each.sources.map((source) => ({
    ...source,
    fileId: null,
    url: null,
    page: null,
  })),
});
const run = (document: Doc, ...all: Parameters<typeof reducer>[1][]) =>
  all.reduce<Doc>((state, action) => reducer(state, action), document);
const last = (document: Doc) => document.operations.global.at(-1);
const byAlice = <T extends Action>(action: T) => signed(action, ALICE);

const proposed = () =>
  run(
    utils.createDocument(),
    actions.requestProfile({ at: MONDAY }),
    actions.proposeProfile({ lines: [line("a")], basis: "b1", at: MONDAY }),
  );

describe("Grant Company v1 profile", () => {
  it("holds a proposal apart until a person answers it", () => {
    const { global } = proposed().state;
    expect(global.proposedProfile).toStrictEqual({
      lines: [kept(line("a"))],
      at: MONDAY,
    });
    expect(global).toMatchObject({
      profile: null,
      profileAskedAt: null,
      profileBasis: "b1",
    });
  });

  it("keeps what a person confirms, with their corrections and their address", () => {
    const corrected = { ...line("a"), text: " It plans benches. " };
    const { global } = run(
      proposed(),
      byAlice(actions.confirmProfile({ lines: [corrected], at: TUESDAY })),
    ).state;
    expect(global.profile).toStrictEqual({
      lines: [{ ...kept(line("a")), text: "It plans benches." }],
      confirmedBy: ALICE,
      confirmedAt: TUESDAY,
    });
    expect(global.proposedProfile).toBeNull();
  });

  it("lets nobody but a signed-in person confirm, dismiss or leave a note out", () => {
    for (const action of [
      actions.confirmProfile({ lines: [line("a")], at: TUESDAY }),
      actions.dismissProfile({ at: TUESDAY }),
      actions.leaveOutNote({ noteId: "note-1", leftOut: true }),
    ]) {
      for (const each of [action, signed(action, SERVER)]) {
        const after = run(proposed(), each);
        expect(NoSigner.is(last(after))).toBe(true);
        expect(after.state.global.profile).toBeNull();
        expect(after.state.global.proposedProfile).not.toBeNull();
      }
    }
  });

  it("refuses an empty profile, one too long, a repeated id, and a line without text or source", () => {
    for (const lines of [
      [],
      Array.from({ length: 31 }, (_, index) => line(`l${index}`)),
      [line("a"), line("a")],
      [{ ...line("a"), text: " " }],
      [{ ...line("a"), sources: [] }],
    ]) {
      const refused = run(
        utils.createDocument(),
        actions.proposeProfile({ lines, basis: "b", at: MONDAY }),
      );
      expect(ProfileLineInvalid.is(last(refused))).toBe(true);
      expect(refused.state.global.proposedProfile).toBeNull();
    }
  });

  it("turns a proposal down once, and remembers the notes it came from", () => {
    const dismissed = run(
      proposed(),
      byAlice(actions.dismissProfile({ at: TUESDAY })),
    );
    expect(dismissed.state.global).toMatchObject({
      proposedProfile: null,
      profileBasis: "b1",
    });
    const again = run(
      dismissed,
      byAlice(actions.dismissProfile({ at: TUESDAY })),
    );
    expect(NoProposal.is(last(again))).toBe(true);
  });

  it("says how a look ended without a proposal, and keeps the last basis when it stopped", () => {
    const ended = run(
      proposed(),
      actions.requestProfile({ at: TUESDAY }),
      actions.finishProfile({
        at: TUESDAY,
        outcome: "STOPPED",
        reason: "SPENDING_LIMIT",
      }),
    );
    expect(ended.state.global).toMatchObject({
      profileAskedAt: null,
      profileBasis: "b1",
      profileOutcome: {
        at: TUESDAY,
        outcome: "STOPPED",
        count: null,
        reason: "SPENDING_LIMIT",
      },
    });
    const nothing = run(
      ended,
      actions.finishProfile({
        at: TUESDAY,
        outcome: "NOTHING_FOUND",
        basis: "b2",
      }),
    );
    expect(nothing.state.global.profileBasis).toBe("b2");
  });

  it("takes what rests only on a left-out note with it, and lets the note in again", () => {
    const lines = [line("a"), line("b", "note-1", "note-2")];
    const document = run(
      utils.createDocument(),
      byAlice(actions.confirmProfile({ lines, at: MONDAY })),
      actions.proposeProfile({ lines: [line("c")], basis: "b", at: MONDAY }),
      byAlice(actions.leaveOutNote({ noteId: "note-1", leftOut: true })),
    );
    expect(document.state.global).toMatchObject({
      profileLeftOut: ["note-1"],
      profileBasis: null,
      proposedProfile: null,
    });
    expect(document.state.global.profile?.lines).toStrictEqual([
      kept(line("b", "note-2")),
    ]);
    const back = run(
      document,
      byAlice(actions.leaveOutNote({ noteId: "note-1", leftOut: false })),
    );
    expect(back.state.global.profileLeftOut).toStrictEqual([]);
  });
});
