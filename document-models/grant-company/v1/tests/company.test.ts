import { describe, expect, it } from "vitest";
import { ALICE, signed } from "../../../../tests/support/signed.js";
import { GrantCompanyV1 } from "../../index.js";
import {
  AwardNotFound,
  ConfirmedFactDiffers,
  FactNotFound,
  InvalidAmount,
  NoSigner,
  SignerNotFound,
  WrongValueType,
} from "../errors.js";

const { actions, reducer, utils } = GrantCompanyV1;
type Doc = ReturnType<typeof utils.createDocument>;
type FactInput = Parameters<typeof actions.setFact>[0];

const seenAt = "2026-12-17T09:00:00.000Z";
const person = { kind: "PERSON" as const, seenAt };
const evidence = {
  kind: "EVIDENCE" as const,
  documentId: "evidence-1",
  page: 2,
  quote: "Registered on 3 March 2025",
  seenAt,
};
const last = (document: Doc) => document.operations.global.at(-1);
const fact = (over: Partial<FactInput>): FactInput => ({
  id: "f-1",
  key: "NAME",
  value: "Example Labs d.o.o.",
  source: person,
  ...over,
});
const set = (document: Doc, over: Partial<FactInput>) =>
  reducer(document, actions.setFact(fact(over)));

describe("Grant Company v1 facts", () => {
  it("adds a fact with its source, unconfirmed", () => {
    const document = set(utils.createDocument(), {
      key: "REGISTERED_ON",
      value: " 2025-03-03 ",
      source: evidence,
    });
    expect(document.state.global.facts).toStrictEqual([
      {
        id: "f-1",
        key: "REGISTERED_ON",
        label: null,
        year: null,
        value: "2025-03-03",
        source: { ...evidence, fileId: null, url: null },
        confirmedBy: null,
        madeBy: "MODEL",
        edited: false,
      },
    ]);
  });

  it("marks who found a fact: a person's source or word makes it a person's", () => {
    let document = set(utils.createDocument(), {});
    expect(document.state.global.facts[0]).toMatchObject({
      madeBy: "PERSON",
      edited: false,
    });
    document = set(document, {
      id: "f-2",
      key: "COUNTRY",
      value: "SI",
      source: evidence,
      madeBy: "PERSON",
    });
    expect(document.state.global.facts[1].madeBy).toBe("PERSON");
  });

  it("keeps a model's mark when a person changes its value, and marks it edited", () => {
    let document = set(utils.createDocument(), {
      key: "EMPLOYEES",
      value: "3",
      source: evidence,
    });
    document = set(document, {
      key: "EMPLOYEES",
      value: "4",
      source: evidence,
      madeBy: "PERSON",
    });
    expect(document.state.global.facts[0]).toMatchObject({
      value: "4",
      madeBy: "MODEL",
      edited: true,
      source: { kind: "EVIDENCE", documentId: "evidence-1", page: 2 },
    });
    // A later change keeps both marks.
    document = set(document, {
      key: "EMPLOYEES",
      value: "5",
      source: person,
      madeBy: "PERSON",
    });
    expect(document.state.global.facts[0]).toMatchObject({
      madeBy: "MODEL",
      edited: true,
    });
  });

  it("reads an older fact without a maker by its source", () => {
    let document = set(utils.createDocument(), {
      key: "EMPLOYEES",
      value: "3",
      source: evidence,
    });
    document.state.global.facts[0].madeBy = null;
    document.state.global.facts[0].edited = null;
    document = set(document, {
      key: "EMPLOYEES",
      value: "4",
      source: person,
    });
    expect(document.state.global.facts[0]).toMatchObject({
      madeBy: "MODEL",
      edited: true,
    });
  });

  it("keeps the edited mark when a job sets an edited fact again, and reads an older person's fact as the person's", () => {
    let document = set(utils.createDocument(), {
      key: "EMPLOYEES",
      value: "3",
      source: evidence,
    });
    document = set(document, {
      key: "EMPLOYEES",
      value: "4",
      madeBy: "PERSON",
    });
    document = set(document, {
      key: "EMPLOYEES",
      value: "5",
      source: evidence,
    });
    expect(document.state.global.facts[0]).toMatchObject({
      madeBy: "MODEL",
      edited: true,
    });

    let older = set(utils.createDocument(), { key: "COUNTRY", value: "SI" });
    older.state.global.facts[0].madeBy = null;
    older = set(older, { key: "COUNTRY", value: "HR", source: evidence });
    expect(older.state.global.facts[0]).toMatchObject({
      madeBy: "MODEL",
      edited: false,
    });
  });

  it("replaces a confirmed fact in one step, keeping a model's mark", () => {
    let document = set(utils.createDocument(), {
      key: "SIZE",
      value: "SMALL",
      source: evidence,
    });
    document = reducer(
      document,
      signed(actions.confirmFact({ id: "f-1" }), ALICE),
    );
    document = set(document, {
      id: "f-2",
      key: "SIZE",
      value: "MICRO",
      source: evidence,
      madeBy: "PERSON",
      replaces: "f-1",
    });
    expect(last(document)?.error).toBeUndefined();
    expect(document.state.global.facts).toHaveLength(1);
    expect(document.state.global.facts[0]).toMatchObject({
      id: "f-2",
      value: "MICRO",
      confirmedBy: null,
      madeBy: "MODEL",
      edited: true,
    });
  });

  it("replaces a person's fact as the person's, and refuses a fact that isn't there", () => {
    let document = set(utils.createDocument(), { key: "SIZE", value: "SMALL" });
    document = set(document, {
      id: "f-2",
      key: "SIZE",
      value: "MEDIUM",
      madeBy: "PERSON",
      replaces: "f-1",
    });
    expect(document.state.global.facts).toHaveLength(1);
    expect(document.state.global.facts[0]).toMatchObject({
      id: "f-2",
      madeBy: "PERSON",
      edited: false,
    });
    const missing = set(document, { id: "f-3", replaces: "f-9" });
    expect(FactNotFound.is(last(missing))).toBe(true);
    expect(missing.state.global.facts).toHaveLength(1);
  });

  it("still refuses a replacement that differs from another confirmed fact", () => {
    let document = set(utils.createDocument(), { key: "SIZE", value: "SMALL" });
    document = reducer(
      document,
      signed(actions.confirmFact({ id: "f-1" }), ALICE),
    );
    document = set(document, {
      id: "f-2",
      key: "OTHER",
      label: "Patents",
      value: "2",
    });
    const clash = set(document, {
      id: "f-3",
      key: "SIZE",
      value: "MICRO",
      replaces: "f-2",
    });
    expect(ConfirmedFactDiffers.is(last(clash))).toBe(true);
    expect(clash.state.global.facts).toHaveLength(2);
  });

  it("accepts a fitting value for every checked key", () => {
    const good: [FactInput["key"], string][] = [
      ["PARTICIPANT_CODE", "123456789"],
      ["COUNTRY", "SI"],
      ["REGISTERED_ON", "2025-01-01"],
      ["SIZE", "MICRO"],
      ["EMPLOYEES", "2.5"],
      ["RESEARCH_STAFF", "0"],
      ["TURNOVER", "125000.40"],
      ["BALANCE_SHEET_TOTAL", "90000"],
      ["SHARE_CAPITAL", "7500"],
      ["OTHER", "anything at all"],
    ];
    let document = utils.createDocument();
    good.forEach(([key, value], index) => {
      document = set(document, { id: `f-${index}`, key, value, label: key });
      expect(last(document)?.error).toBeUndefined();
    });
    expect(document.state.global.facts).toHaveLength(good.length);
  });

  it("refuses a value that doesn't fit its key", () => {
    const bad: [FactInput["key"], string][] = [
      ["NAME", "   "],
      ["PARTICIPANT_CODE", "12345"],
      ["COUNTRY", "Slovenia"],
      ["REGISTERED_ON", "3 March 2025"],
      ["REGISTERED_ON", "2025-13-01"],
      ["SIZE", "TINY"],
      ["EMPLOYEES", "-1"],
      ["TURNOVER", "about a million"],
    ];
    for (const [key, value] of bad) {
      const document = set(utils.createDocument(), { key, value });
      expect(WrongValueType.is(last(document))).toBe(true);
      expect(document.state.global.facts).toStrictEqual([]);
    }
  });

  it("changes an unconfirmed fact and keeps it unconfirmed", () => {
    let document = set(utils.createDocument(), {
      key: "EMPLOYEES",
      year: 2025,
      value: "3",
    });
    document = set(document, {
      key: "EMPLOYEES",
      year: 2025,
      value: "4",
      source: evidence,
    });
    expect(document.state.global.facts).toHaveLength(1);
    expect(document.state.global.facts[0]).toMatchObject({
      value: "4",
      confirmedBy: null,
      source: { kind: "EVIDENCE" },
    });
  });

  it("records who confirmed from the signature, and refuses an unsigned confirmation", () => {
    const document = set(utils.createDocument(), {});
    const unsigned = reducer(document, actions.confirmFact({ id: "f-1" }));
    expect(NoSigner.is(last(unsigned))).toBe(true);
    expect(unsigned.state.global.facts[0].confirmedBy).toBeNull();
    const confirmed = reducer(
      document,
      signed(actions.confirmFact({ id: "f-1" }), ALICE),
    );
    expect(confirmed.state.global.facts[0].confirmedBy).toBe(ALICE);
    const missing = reducer(
      document,
      signed(actions.confirmFact({ id: "f-9" }), ALICE),
    );
    expect(FactNotFound.is(last(missing))).toBe(true);
  });

  it("keeps a confirmed fact exactly as it was confirmed", () => {
    let document = set(utils.createDocument(), { key: "SIZE", value: "SMALL" });
    document = reducer(
      document,
      signed(actions.confirmFact({ id: "f-1" }), ALICE),
    );
    const before = document.state.global.facts[0];

    const differs = set(document, { key: "SIZE", value: "MICRO" });
    expect(ConfirmedFactDiffers.is(last(differs))).toBe(true);
    expect(differs.state.global.facts).toStrictEqual([before]);

    const rekeyed = set(document, { key: "LEGAL_FORM", value: "SMALL" });
    expect(ConfirmedFactDiffers.is(last(rekeyed))).toBe(true);

    const same = set(document, {
      key: "SIZE",
      value: "SMALL",
      source: evidence,
    });
    expect(last(same)?.error).toBeUndefined();
    expect(same.state.global.facts).toStrictEqual([before]);
  });

  it("refuses a different value for a confirmed fact under another id", () => {
    let document = set(utils.createDocument(), {
      key: "TURNOVER",
      year: 2025,
      value: "100000",
    });
    document = reducer(
      document,
      signed(actions.confirmFact({ id: "f-1" }), ALICE),
    );

    const job = set(document, {
      id: "f-2",
      key: "TURNOVER",
      year: 2025,
      value: "90000",
      source: evidence,
    });
    expect(ConfirmedFactDiffers.is(last(job))).toBe(true);
    expect(job.state.global.facts).toHaveLength(1);

    const sameValue = set(document, {
      id: "f-2",
      key: "TURNOVER",
      year: 2025,
      value: "100000",
      source: evidence,
    });
    expect(sameValue.state.global.facts).toHaveLength(2);
    expect(sameValue.state.global.facts[1].confirmedBy).toBeNull();

    const otherYear = set(document, {
      id: "f-3",
      key: "TURNOVER",
      year: 2024,
      value: "50000",
    });
    expect(otherYear.state.global.facts).toHaveLength(2);
  });

  it("tells OTHER facts apart by their label", () => {
    let document = set(utils.createDocument(), {
      key: "OTHER",
      label: "Patents",
      value: "2",
    });
    document = reducer(
      document,
      signed(actions.confirmFact({ id: "f-1" }), ALICE),
    );
    const otherLabel = set(document, {
      id: "f-2",
      key: "OTHER",
      label: "Offices",
      value: "1",
    });
    expect(otherLabel.state.global.facts).toHaveLength(2);
    const sameLabel = set(document, {
      id: "f-3",
      key: "OTHER",
      label: "Patents",
      value: "3",
    });
    expect(ConfirmedFactDiffers.is(last(sameLabel))).toBe(true);
    // An OTHER fact without a label is about something else again.
    const unlabelled = set(document, { id: "f-4", key: "OTHER", value: "9" });
    expect(unlabelled.state.global.facts).toHaveLength(2);
    const confirmedUnlabelled = reducer(
      unlabelled,
      signed(actions.confirmFact({ id: "f-4" }), ALICE),
    );
    expect(
      ConfirmedFactDiffers.is(
        last(set(confirmedUnlabelled, { id: "f-5", key: "OTHER", value: "8" })),
      ),
    ).toBe(true);
  });

  it("lets a person correct a confirmed fact by removing it first", () => {
    let document = set(utils.createDocument(), { key: "SIZE", value: "SMALL" });
    document = reducer(
      document,
      signed(actions.confirmFact({ id: "f-1" }), ALICE),
    );
    document = reducer(document, actions.removeFact({ id: "f-1" }));
    document = set(document, { key: "SIZE", value: "MICRO" });
    expect(document.state.global.facts).toHaveLength(1);
    expect(document.state.global.facts[0]).toMatchObject({
      value: "MICRO",
      confirmedBy: null,
    });
    const missing = reducer(document, actions.removeFact({ id: "f-9" }));
    expect(FactNotFound.is(last(missing))).toBe(true);
  });

  it("shows that facts are being looked for, until the job finishes", () => {
    let document = reducer(
      utils.createDocument(),
      actions.requestFacts({ at: seenAt }),
    );
    expect(document.state.global.factsAskedAt).toBe(seenAt);
    document = reducer(document, actions.finishFacts({}));
    expect(document.state.global.factsAskedAt).toBeNull();
    expect(document.state.global.factsOutcome).toBeNull();
  });

  it("keeps how the search ended, and forgets it when asked again", () => {
    let document = reducer(
      utils.createDocument(),
      actions.requestFacts({ at: seenAt }),
    );
    document = reducer(
      document,
      actions.finishFacts({
        at: "2026-12-17T09:05:00.000Z",
        outcome: "STOPPED",
        reason: "SPENDING_LIMIT",
      }),
    );
    expect(document.state.global.factsOutcome).toStrictEqual({
      at: "2026-12-17T09:05:00.000Z",
      outcome: "STOPPED",
      count: null,
      reason: "SPENDING_LIMIT",
    });
    document = reducer(
      document,
      actions.finishFacts({ at: seenAt, outcome: "FOUND", count: 2 }),
    );
    expect(document.state.global.factsOutcome).toMatchObject({
      outcome: "FOUND",
      count: 2,
      reason: null,
    });
    document = reducer(document, actions.requestFacts({ at: seenAt }));
    expect(document.state.global.factsOutcome).toBeNull();
    // An outcome without its time stays unknown.
    document = reducer(
      document,
      actions.finishFacts({ outcome: "NOTHING_FOUND" }),
    );
    expect(document.state.global.factsOutcome).toBeNull();
  });
});

describe("Grant Company v1 awards and signers", () => {
  const award = {
    id: "a-1",
    programme: "Example Start-up Fund 2025",
    project: "A pilot",
    awardedOn: "2025-06-01T00:00:00.000Z",
    source: {
      kind: "WEB" as const,
      url: "https://fund.example/winners",
      seenAt,
    },
  };

  it("adds, changes and removes an award", () => {
    let document = reducer(utils.createDocument(), actions.setAward(award));
    expect(document.state.global.awards[0]).toMatchObject({
      amount: null,
      currency: null,
    });
    document = reducer(
      document,
      actions.setAward({ ...award, amount: 0, currency: "EUR" }),
    );
    expect(document.state.global.awards).toHaveLength(1);
    expect(document.state.global.awards[0]).toMatchObject({
      amount: 0,
      currency: "EUR",
    });
    document = reducer(
      document,
      actions.setAward({
        ...award,
        source: {
          kind: "EVIDENCE",
          documentId: "evidence-1",
          fileId: "file-1",
          page: 1,
          quote: "awarded",
          seenAt,
        },
      }),
    );
    expect(document.state.global.awards[0].source).toMatchObject({
      kind: "EVIDENCE",
      fileId: "file-1",
      page: 1,
    });
    document = reducer(document, actions.removeAward({ id: "a-1" }));
    expect(document.state.global.awards).toStrictEqual([]);
  });

  it("refuses a negative amount and a missing award", () => {
    const negative = reducer(
      utils.createDocument(),
      actions.setAward({ ...award, amount: -5 }),
    );
    expect(InvalidAmount.is(last(negative))).toBe(true);
    expect(negative.state.global.awards).toStrictEqual([]);
    const missing = reducer(
      utils.createDocument(),
      actions.removeAward({ id: "a-9" }),
    );
    expect(AwardNotFound.is(last(missing))).toBe(true);
  });

  it("adds, changes and removes a signer", () => {
    let document = reducer(
      utils.createDocument(),
      actions.setSigner({ id: "s-1", name: "Ana Example" }),
    );
    document = reducer(
      document,
      actions.setSigner({ id: "s-1", name: "Ana Example", role: "Director" }),
    );
    expect(document.state.global.signers).toStrictEqual([
      { id: "s-1", name: "Ana Example", role: "Director" },
    ]);
    const missing = reducer(document, actions.removeSigner({ id: "s-9" }));
    expect(SignerNotFound.is(last(missing))).toBe(true);
    document = reducer(document, actions.removeSigner({ id: "s-1" }));
    expect(document.state.global.signers).toStrictEqual([]);
  });
});

describe("Grant Company v1: what it does, in English", () => {
  const english = {
    from: "sl",
    text: "We build pilot lines for small makers",
    basis: "0badc0de",
    at: seenAt,
  };

  it("keeps a translation, in place of an earlier one", () => {
    let document = utils.createDocument();
    document = reducer(
      document,
      actions.setCompanyEnglish({ ...english, text: "Old", basis: "1" }),
    );
    document = reducer(document, actions.setCompanyEnglish(english));
    expect(document.state.global.english).toStrictEqual(english);
  });

  it("refuses one without what it translates, or without a language", () => {
    for (const bad of [
      { ...english, basis: "" },
      { ...english, from: "SL" },
    ]) {
      const document = reducer(
        utils.createDocument(),
        actions.setCompanyEnglish(bad),
      );
      expect(last(document)?.error).toBe(
        "A translation needs the fingerprint of what it translates and a two-letter language.",
      );
      expect(document.state.global.english).toBeNull();
    }
  });
});
