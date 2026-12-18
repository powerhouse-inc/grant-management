import { describe, expect, it } from "vitest";
import {
  ALICE,
  BOB,
  CAROL,
  SERVER,
  signed,
} from "../../../../tests/support/signed.js";
import { GrantSettingsV1 } from "../../index.js";
import {
  InvalidAmount,
  KeptItemNotFound,
  NobodyMayDecide,
  NotAllowed,
  NothingToKeep,
  PersonNotFound,
} from "../errors.js";

const { actions, reducer, utils } = GrantSettingsV1;
type Doc = ReturnType<typeof utils.createDocument>;

const alice = { id: "p-alice", name: "Alice", address: ALICE, mayDecide: true };
const bob = { id: "p-bob", name: "Bob", address: BOB, mayDecide: false };

/** Alice decides, Bob is listed without deciding, Carol is not listed. */
function team(): Doc {
  let document = reducer(
    utils.createDocument(),
    signed(actions.setPerson(alice), CAROL),
  );
  document = reducer(document, signed(actions.setPerson(bob), ALICE));
  return document;
}

const last = (document: Doc) => document.operations.global.at(-1);

describe("Grant Settings v1 people", () => {
  it("lets anyone add the first decider, then only a decider change people", () => {
    const document = team();
    expect(document.state.global.people).toStrictEqual([
      { ...alice, email: null },
      { ...bob, email: null },
    ]);
    const byBob = reducer(
      document,
      signed(actions.setPerson({ ...bob, mayDecide: true }), BOB),
    );
    expect(NotAllowed.is(last(byBob))).toBe(true);
    expect(byBob.state.global.people[1].mayDecide).toBe(false);
  });

  it("refuses a first person who can't decide or has no address", () => {
    const noDecider = reducer(utils.createDocument(), actions.setPerson(bob));
    expect(NobodyMayDecide.is(last(noDecider))).toBe(true);
    const noAddress = reducer(
      utils.createDocument(),
      actions.setPerson({ id: "p-1", name: "Dee", mayDecide: true }),
    );
    expect(NobodyMayDecide.is(last(noAddress))).toBe(true);
    expect(noAddress.state.global.people).toStrictEqual([]);
  });

  it("refuses an unsigned change and a job's once someone may decide", () => {
    const unsigned = reducer(team(), actions.setPerson(bob));
    expect(NotAllowed.is(last(unsigned))).toBe(true);
    const job = reducer(team(), signed(actions.setPerson(bob), SERVER));
    expect(NotAllowed.is(last(job))).toBe(true);
  });

  it("matches the signer's address whatever its letter case", () => {
    const document = reducer(
      team(),
      signed(
        actions.setPerson({ ...bob, email: "bob@example.com" }),
        ALICE.toUpperCase().replace("0X", "0x"),
      ),
    );
    expect(last(document)?.error).toBeUndefined();
    expect(document.state.global.people[1].email).toBe("bob@example.com");
  });

  it("keeps at least one decider when changing or removing people", () => {
    const demote = reducer(
      team(),
      signed(actions.setPerson({ ...alice, mayDecide: false }), ALICE),
    );
    expect(NobodyMayDecide.is(last(demote))).toBe(true);
    const remove = reducer(
      team(),
      signed(actions.removePerson({ id: alice.id }), ALICE),
    );
    expect(NobodyMayDecide.is(last(remove))).toBe(true);
    expect(remove.state.global.people).toHaveLength(2);
  });

  it("removes a person, and reports a missing one", () => {
    const removed = reducer(
      team(),
      signed(actions.removePerson({ id: bob.id }), ALICE),
    );
    expect(removed.state.global.people.map((each) => each.id)).toStrictEqual([
      alice.id,
    ]);
    const missing = reducer(
      team(),
      signed(actions.removePerson({ id: "nobody" }), ALICE),
    );
    expect(PersonNotFound.is(last(missing))).toBe(true);
    const byBob = reducer(
      team(),
      signed(actions.removePerson({ id: bob.id }), BOB),
    );
    expect(NotAllowed.is(last(byBob))).toBe(true);
  });
});

describe("Grant Settings v1 vault", () => {
  it("lets a decider choose the vault and approve topics once each", () => {
    let document = reducer(
      team(),
      signed(actions.setVaultDrive({ vaultDriveId: "vault-1" }), ALICE),
    );
    document = reducer(
      document,
      signed(actions.approveTopic({ topic: "reactor" }), ALICE),
    );
    document = reducer(
      document,
      signed(actions.approveTopic({ topic: "reactor" }), ALICE),
    );
    expect(document.state.global.vaultDriveId).toBe("vault-1");
    expect(document.state.global.approvedTopics).toStrictEqual(["reactor"]);
    document = reducer(document, signed(actions.setVaultDrive({}), ALICE));
    expect(document.state.global.vaultDriveId).toBeNull();
  });

  it("refuses approval by someone who may not decide", () => {
    const approve = reducer(
      team(),
      signed(actions.approveTopic({ topic: "finance" }), BOB),
    );
    expect(NotAllowed.is(last(approve))).toBe(true);
    expect(approve.state.global.approvedTopics).toStrictEqual([]);
    const drive = reducer(
      team(),
      signed(actions.setVaultDrive({ vaultDriveId: "vault-1" }), BOB),
    );
    expect(NotAllowed.is(last(drive))).toBe(true);
  });

  it("lets any listed person withdraw a topic, but nobody else", () => {
    const approved = reducer(
      team(),
      signed(actions.approveTopic({ topic: "reactor" }), ALICE),
    );
    const byCarol = reducer(
      approved,
      signed(actions.withdrawTopic({ topic: "reactor" }), CAROL),
    );
    expect(NotAllowed.is(last(byCarol))).toBe(true);
    const byBob = reducer(
      approved,
      signed(actions.withdrawTopic({ topic: "reactor" }), BOB),
    );
    expect(byBob.state.global.approvedTopics).toStrictEqual([]);
  });
});

describe("Grant Settings v1 privacy", () => {
  const at = "2026-12-17T09:00:00.000Z";

  it("keeps a document or a text from models, recording who did it", () => {
    let document = reducer(
      team(),
      signed(
        actions.keepFromModels({ id: "k-1", documentId: "note-1", at }),
        BOB,
      ),
    );
    document = reducer(
      document,
      signed(
        actions.keepFromModels({ id: "k-2", text: "the price list", at }),
        ALICE,
      ),
    );
    expect(document.state.global.keptFromModels).toStrictEqual([
      {
        id: "k-1",
        documentId: "note-1",
        text: null,
        addedBy: BOB,
        addedAt: at,
      },
      {
        id: "k-2",
        documentId: null,
        text: "the price list",
        addedBy: ALICE,
        addedAt: at,
      },
    ]);
    document = reducer(
      document,
      signed(
        actions.keepFromModels({ id: "k-1", text: "salaries", at }),
        ALICE,
      ),
    );
    expect(document.state.global.keptFromModels[0]).toStrictEqual({
      id: "k-1",
      documentId: null,
      text: "salaries",
      addedBy: ALICE,
      addedAt: at,
    });
  });

  it("refuses an empty item, an unlisted signer and an unsigned action", () => {
    const empty = reducer(
      team(),
      signed(actions.keepFromModels({ id: "k-1", text: "   ", at }), BOB),
    );
    expect(NothingToKeep.is(last(empty))).toBe(true);
    const carol = reducer(
      team(),
      signed(actions.keepFromModels({ id: "k-1", text: "x", at }), CAROL),
    );
    expect(NotAllowed.is(last(carol))).toBe(true);
    const unsigned = reducer(
      team(),
      actions.keepFromModels({ id: "k-1", text: "x", at }),
    );
    expect(NotAllowed.is(last(unsigned))).toBe(true);
  });

  it("lets only a decider allow a kept item again", () => {
    const kept = reducer(
      team(),
      signed(actions.keepFromModels({ id: "k-1", text: "salaries", at }), BOB),
    );
    const byBob = reducer(
      kept,
      signed(actions.allowToModels({ id: "k-1" }), BOB),
    );
    expect(NotAllowed.is(last(byBob))).toBe(true);
    expect(byBob.state.global.keptFromModels).toHaveLength(1);
    const missing = reducer(
      kept,
      signed(actions.allowToModels({ id: "k-9" }), ALICE),
    );
    expect(KeptItemNotFound.is(last(missing))).toBe(true);
    const allowed = reducer(
      kept,
      signed(actions.allowToModels({ id: "k-1" }), ALICE),
    );
    expect(allowed.state.global.keptFromModels).toStrictEqual([]);
  });
});

describe("Grant Settings v1 AI", () => {
  it("starts with suggestions on, and lets a decider turn them off and set the limit", () => {
    expect(team().state.global.suggesting).toBe(true);
    let document = reducer(
      team(),
      signed(actions.setSuggesting({ on: false }), ALICE),
    );
    document = reducer(
      document,
      signed(actions.setMonthlyLimit({ eur: 0 }), ALICE),
    );
    expect(document.state.global.suggesting).toBe(false);
    expect(document.state.global.monthlyLimitEur).toBe(0);
  });

  it("refuses those changes from anyone else, and a negative limit", () => {
    const suggesting = reducer(
      team(),
      signed(actions.setSuggesting({ on: false }), BOB),
    );
    expect(NotAllowed.is(last(suggesting))).toBe(true);
    expect(suggesting.state.global.suggesting).toBe(true);
    const limit = reducer(
      team(),
      signed(actions.setMonthlyLimit({ eur: 500 }), SERVER),
    );
    expect(NotAllowed.is(last(limit))).toBe(true);
    const negative = reducer(
      team(),
      signed(actions.setMonthlyLimit({ eur: -1 }), ALICE),
    );
    expect(InvalidAmount.is(last(negative))).toBe(true);
    expect(negative.state.global.monthlyLimitEur).toBe(100);
  });

  it("adds a job's spending to the month's total", () => {
    let document = reducer(
      team(),
      signed(actions.recordSpending({ month: "2026-12", eur: 1.25 }), SERVER),
    );
    document = reducer(
      document,
      signed(actions.recordSpending({ month: "2026-12", eur: 0.5 }), SERVER),
    );
    document = reducer(
      document,
      signed(actions.recordSpending({ month: "2027-01", eur: 0 }), SERVER),
    );
    expect(document.state.global.spending).toStrictEqual([
      { month: "2026-12", eur: 1.75 },
      { month: "2027-01", eur: 0 },
    ]);
  });

  it("keeps a model problem until a model answers again", () => {
    expect(team().state.global.modelProblem).toBeNull();
    let document = reducer(
      team(),
      signed(
        actions.reportModelProblem({
          why: "KEY_REFUSED",
          status: 401,
          at: "2026-12-18T10:28:55.000Z",
        }),
        SERVER,
      ),
    );
    expect(document.state.global.modelProblem).toStrictEqual({
      why: "KEY_REFUSED",
      status: 401,
      at: "2026-12-18T10:28:55.000Z",
    });
    document = reducer(
      document,
      signed(
        actions.reportModelProblem({
          why: "NO_CREDIT",
          status: 402,
          at: "2026-12-18T11:00:00.000Z",
        }),
        SERVER,
      ),
    );
    expect(document.state.global.modelProblem?.why).toBe("NO_CREDIT");
    document = reducer(document, signed(actions.clearModelProblem({}), SERVER));
    expect(document.state.global.modelProblem).toBeNull();
  });

  it("refuses a negative cost and a month that isn't YYYY-MM", () => {
    const negative = reducer(
      team(),
      actions.recordSpending({ month: "2026-12", eur: -0.01 }),
    );
    expect(InvalidAmount.is(last(negative))).toBe(true);
    expect(negative.state.global.spending).toStrictEqual([]);
    expect(
      InvalidAmount.is(
        last(
          reducer(
            team(),
            actions.recordSpending({ month: "December", eur: 1 }),
          ),
        ),
      ),
    ).toBe(true);
  });
});

it("keeps a neutral reminder until a decider confirms erasure", () => {
  const entry = {
    documentId: "doc",
    name: "Personal file 2",
    why: "Request failed",
    deletedAt: "2026-12-01T00:00:00.000Z",
  };
  const add = signed(actions.recordErasureNeeded(entry), SERVER);
  const doc = reducer(
    reducer(team(), add),
    signed(
      actions.recordErasureNeeded({ ...entry, name: "different" }),
      SERVER,
    ),
  );
  expect(doc.state.global.pendingErasures).toEqual([entry]);
  const confirm = actions.confirmErasure({ documentId: "doc" });
  for (const action of [
    confirm,
    signed(confirm, SERVER),
    signed(confirm, BOB),
    signed(confirm, CAROL),
  ]) {
    const rejected = reducer(doc, action);
    expect(NotAllowed.is(last(rejected))).toBe(true);
    expect(rejected.state.global.pendingErasures).toEqual([entry]);
  }
  const two = reducer(
    doc,
    signed(
      actions.recordErasureNeeded({
        ...entry,
        documentId: "doc2",
        name: "original.pdf",
      }),
      SERVER,
    ),
  );
  expect(
    reducer(two, signed(confirm, ALICE)).state.global.pendingErasures,
  ).toEqual([{ ...entry, documentId: "doc2", name: "Personal file" }]);
});

it.each([
  ["Personal file 2", "Personal file 2"],
  ["Osebna datoteka 3", "Osebna datoteka 3"],
  ["Persönliche Datei 12", "Persönliche Datei 12"],
  ["Fichier d'identité 4", "Fichier d'identité 4"],
  ["個人ファイル 5", "個人ファイル 5"],
  ["cv-1", "Personal file"],
  ["cv1", "Personal file"],
  ["CV Ana.pdf", "Personal file"],
  ["passport 2.pdf", "Personal file"],
  ["Personal file", "Personal file"],
  ["7", "Personal file"],
  ["Personal file 1234567", "Personal file"],
  [`${"A".repeat(46)} 1`, `${"A".repeat(46)} 1`],
  [`${"A".repeat(47)} 1`, "Personal file"],
])("keeps the neutral name %j as %j", (name, kept) => {
  const add = actions.recordErasureNeeded({
    documentId: "doc",
    name,
    deletedAt: "2026-12-01T00:00:00.000Z",
    why: "Request failed",
  });
  expect(
    reducer(team(), signed(add, SERVER)).state.global.pendingErasures?.[0]
      ?.name,
  ).toBe(kept);
});

it("treats a settings document from before erasure reminders as an empty list", () => {
  const old = structuredClone(team());
  old.state.global.pendingErasures = null;
  const add = actions.recordErasureNeeded({
    documentId: "old",
    name: "Personal file 1",
    deletedAt: "2026-12-01T00:00:00.000Z",
    why: "Request failed",
  });
  expect(
    reducer(old, signed(add, SERVER)).state.global.pendingErasures,
  ).toHaveLength(1);
  expect(
    reducer(old, signed(actions.confirmErasure({ documentId: "old" }), ALICE))
      .state.global.pendingErasures,
  ).toEqual([]);
});

describe("Grant Settings v1: Clean up's own ask for erasure", () => {
  const asked = {
    documentId: "doc",
    name: "Personal file 2",
    deletedAt: "2026-12-01T00:00:00.000Z",
    why: "The server did not confirm the erasure request.",
  };
  const asking = (document: Doc) =>
    reducer(
      document,
      signed(actions.recordErasureNeeded({ ...asked, asking: true }), SERVER),
    );

  it("keeps the record of an ask that never finished, as a reminder", () => {
    const document = asking(team());
    expect(document.state.global.pendingErasures).toEqual([
      { ...asked, asking: true },
    ]);
    // Asking again, as a retried step does, changes nothing.
    expect(asking(document).state.global.pendingErasures).toEqual([
      { ...asked, asking: true },
    ]);
  });

  it("gives the reason once the job knows the server didn't erase it", () => {
    const document = reducer(
      asking(team()),
      signed(
        actions.recordErasureNeeded({
          ...asked,
          name: "other",
          why: "No erasure connection is configured.",
        }),
        SERVER,
      ),
    );
    expect(document.state.global.pendingErasures).toEqual([
      { ...asked, why: "No erasure connection is configured.", asking: false },
    ]);
    // Now it is an admin's: the job can't take it away.
    const finished = reducer(
      document,
      signed(actions.finishErasureAsk({ documentId: "doc" }), SERVER),
    );
    expect(finished.state.global.pendingErasures).toEqual(
      document.state.global.pendingErasures,
    );
  });

  it("removes only the job's own ask that is still open", () => {
    const admins = reducer(
      asking(team()),
      signed(
        actions.recordErasureNeeded({ ...asked, documentId: "older" }),
        SERVER,
      ),
    );
    const finish = (documentId: string) =>
      reducer(admins, signed(actions.finishErasureAsk({ documentId }), SERVER))
        .state.global.pendingErasures;
    expect(finish("doc")).toEqual([{ ...asked, documentId: "older" }]);
    expect(finish("older")).toEqual(admins.state.global.pendingErasures);
    expect(finish("unknown")).toEqual(admins.state.global.pendingErasures);
  });

  it("finishes nothing on a settings document from before erasure reminders", () => {
    const old = structuredClone(team());
    old.state.global.pendingErasures = null;
    expect(
      reducer(
        old,
        signed(actions.finishErasureAsk({ documentId: "doc" }), SERVER),
      ).state.global.pendingErasures,
    ).toBeNull();
  });
});

describe("Grant Settings v1: the day of the reminder mail", () => {
  const remind = (document: Doc, on: string) =>
    reducer(document, signed(actions.recordReminder({ on }), SERVER));

  it("starts with no day, and keeps the latest one", () => {
    expect(team().state.global.remindedOn).toBeNull();
    const today = remind(team(), "2027-03-01T00:00:00.000Z");
    expect(today.state.global.remindedOn).toBe("2027-03-01T00:00:00.000Z");
    expect(
      remind(today, "2027-02-28T00:00:00.000Z").state.global.remindedOn,
    ).toBe("2027-03-01T00:00:00.000Z");
    expect(
      remind(today, "2027-03-02T00:00:00.000Z").state.global.remindedOn,
    ).toBe("2027-03-02T00:00:00.000Z");
  });

  it("records a day on a settings document from before reminder days", () => {
    const old = structuredClone(team());
    delete (old.state.global as { remindedOn?: unknown }).remindedOn;
    expect(
      remind(old, "2027-03-01T00:00:00.000Z").state.global.remindedOn,
    ).toBe("2027-03-01T00:00:00.000Z");
  });
});
