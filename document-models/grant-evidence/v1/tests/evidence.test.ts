import { describe, expect, it } from "vitest";
import { GrantEvidenceV1 } from "../../index.js";
import { AlwaysPrivate, ExpiresBeforeIssue, NoFile } from "../errors.js";

const { actions, reducer, utils } = GrantEvidenceV1;
type Doc = ReturnType<typeof utils.createDocument>;

const at = "2026-12-17T09:00:00.000Z";
const later = "2026-12-18T09:00:00.000Z";
const pdf = (hash: string, name = "file.pdf") => ({
  ref: `attachment://v1:${hash}` as const,
  name,
  mimeType: "application/pdf",
});
const last = (document: Doc) => document.operations.global.at(-1);

function withFile(
  kind: Parameters<typeof actions.setFile>[0]["kind"] = "REGISTER_EXTRACT",
  confidential = false,
  personal = false,
): Doc {
  return reducer(
    utils.createDocument(),
    actions.setFile({ file: pdf("aaa"), kind, confidential, personal, at }),
  );
}

describe("Grant Evidence v1 file", () => {
  it("adds a file with its kind and privacy labels in one step", () => {
    const document = withFile();
    expect(document.state.global).toMatchObject({
      file: pdf("aaa"),
      addedAt: at,
      kind: "REGISTER_EXTRACT",
      confidential: false,
      personal: false,
    });
  });

  it("refuses a CV or an employment form that isn't confidential and personal", () => {
    for (const kind of ["CV", "EMPLOYMENT_FORM"] as const) {
      for (const [confidential, personal] of [
        [false, false],
        [true, false],
        [false, true],
      ]) {
        const document = reducer(
          utils.createDocument(),
          actions.setFile({
            file: pdf("aaa"),
            kind,
            confidential,
            personal,
            at,
          }),
        );
        expect(AlwaysPrivate.is(last(document))).toBe(true);
        expect(document.state.global.file).toBeNull();
      }
    }
    expect(withFile("CV", true, true).state.global.kind).toBe("CV");
  });

  it("refuses a personal file that isn't confidential", () => {
    const document = reducer(
      utils.createDocument(),
      actions.setFile({
        file: pdf("aaa"),
        kind: "LETTER",
        confidential: false,
        personal: true,
        at,
      }),
    );
    expect(AlwaysPrivate.is(last(document))).toBe(true);
  });

  it("never lets a CV become another kind, by a new file or by new labels", () => {
    const cv = withFile("CV", true, true);
    const replaced = reducer(
      cv,
      actions.setFile({
        file: pdf("bbb"),
        kind: "OTHER",
        confidential: false,
        personal: false,
        at: later,
      }),
    );
    expect(AlwaysPrivate.is(last(replaced))).toBe(true);
    expect(replaced.state.global.file).toStrictEqual(pdf("aaa"));
    const relabelled = reducer(
      cv,
      actions.setPrivacy({
        kind: "EMPLOYMENT_FORM",
        confidential: true,
        personal: true,
      }),
    );
    expect(AlwaysPrivate.is(last(relabelled))).toBe(true);
    expect(relabelled.state.global.kind).toBe("CV");
  });

  it("empties what was read when a different file arrives, and keeps the first date", () => {
    let document = reducer(withFile(), actions.setFileText({ pages: 3 }));
    document = reducer(
      document,
      actions.setFile({
        file: pdf("aaa", "renamed.pdf"),
        kind: "REGISTER_EXTRACT",
        confidential: true,
        personal: false,
        at: later,
      }),
    );
    expect(document.state.global).toMatchObject({
      pages: 3,
      addedAt: at,
      confidential: true,
    });
    expect(document.state.global.file?.name).toBe("renamed.pdf");
    document = reducer(
      document,
      actions.setFile({
        file: pdf("bbb"),
        kind: "REGISTER_EXTRACT",
        confidential: true,
        personal: false,
        at: later,
      }),
    );
    expect(document.state.global).toMatchObject({
      pages: null,
      problem: null,
      addedAt: at,
    });
  });

  it("asks for a reading and records its pages or its problem", () => {
    let document = reducer(withFile(), actions.requestFileReading({ at }));
    expect(document.state.global.readAskedAt).toBe(at);
    document = reducer(document, actions.setFileText({ pages: 4 }));
    expect(document.state.global).toMatchObject({
      pages: 4,
      problem: null,
      readAskedAt: null,
    });
    document = reducer(document, actions.requestFileReading({ at: later }));
    document = reducer(
      document,
      actions.setFileText({ problem: "A scan without text." }),
    );
    expect(document.state.global).toMatchObject({
      pages: null,
      problem: "A scan without text.",
      readAskedAt: null,
    });
  });

  it("refuses a reading without a file", () => {
    const asked = reducer(
      utils.createDocument(),
      actions.requestFileReading({ at }),
    );
    expect(NoFile.is(last(asked))).toBe(true);
    const text = reducer(
      utils.createDocument(),
      actions.setFileText({ pages: 1 }),
    );
    expect(NoFile.is(last(text))).toBe(true);
  });
});

describe("Grant Evidence v1 details", () => {
  it("takes a job's proposal, skipping what it leaves out", () => {
    const document = reducer(
      withFile(),
      actions.proposeDetails({
        title: "Register extract",
        issuer: "Example Register",
        issuedOn: "2026-11-01T00:00:00.000Z",
        validUntil: "2027-02-01T00:00:00.000Z",
      }),
    );
    expect(document.state.global).toMatchObject({
      title: "Register extract",
      issuer: "Example Register",
      signedBy: null,
      setByPerson: [],
    });
    // The Date scalar takes a full ISO date-time, so a day is stored at midnight UTC.
    expect(document.state.global.issuedOn).toBe("2026-11-01T00:00:00.000Z");
    expect(document.state.global.validUntil).toBe("2027-02-01T00:00:00.000Z");
  });

  it("records which file a job read, and only when the job says", () => {
    const read = reducer(
      withFile(),
      actions.proposeDetails({ readFrom: pdf("aaa").ref }),
    );
    expect(read.state.global.detailsReadFrom).toBe(pdf("aaa").ref);
    expect(read.state.global.title).toBeNull();
    // A proposal without it, as one stored before it existed, leaves it alone.
    const again = reducer(read, actions.proposeDetails({ title: "Extract" }));
    expect(again.state.global.detailsReadFrom).toBe(pdf("aaa").ref);
    // A refused proposal records nothing.
    const refused = reducer(
      withFile(),
      actions.proposeDetails({
        issuedOn: "2027-02-01T00:00:00.000Z",
        validUntil: "2026-11-01T00:00:00.000Z",
        readFrom: pdf("aaa").ref,
      }),
    );
    expect(refused.state.global.detailsReadFrom).toBeNull();
  });

  it("keeps a person's fields when a job proposes again", () => {
    let document = reducer(
      withFile(),
      actions.setDetails({
        title: "Extract from the register",
        signedBy: null,
      }),
    );
    expect(document.state.global.setByPerson).toStrictEqual([
      "title",
      "signedBy",
    ]);
    document = reducer(
      document,
      actions.proposeDetails({
        title: "extract.pdf",
        issuer: "Example Register",
        signedBy: "A. Clerk",
      }),
    );
    expect(document.state.global).toMatchObject({
      title: "Extract from the register",
      issuer: "Example Register",
      signedBy: null,
    });
    document = reducer(document, actions.setDetails({ title: "Extract" }));
    expect(document.state.global.setByPerson).toStrictEqual([
      "title",
      "signedBy",
    ]);
    expect(document.state.global.title).toBe("Extract");
  });

  it("refuses an expiry before the issue date, from a person or a job", () => {
    const person = reducer(
      withFile(),
      actions.setDetails({
        issuedOn: "2026-11-01T00:00:00.000Z",
        validUntil: "2026-10-31T00:00:00.000Z",
      }),
    );
    expect(ExpiresBeforeIssue.is(last(person))).toBe(true);
    expect(person.state.global.setByPerson).toStrictEqual([]);
    const issued = reducer(
      withFile(),
      actions.setDetails({ issuedOn: "2026-11-01T00:00:00.000Z" }),
    );
    const job = reducer(
      issued,
      actions.proposeDetails({
        title: "T",
        validUntil: "2026-01-01T00:00:00.000Z",
      }),
    );
    expect(ExpiresBeforeIssue.is(last(job))).toBe(true);
    expect(job.state.global.title).toBeNull();
    const sameDay = reducer(
      issued,
      actions.setDetails({ validUntil: "2026-11-01T00:00:00.000Z" }),
    );
    expect(last(sameDay)?.error).toBeUndefined();
  });

  it("changes the privacy labels of an ordinary file, within the rules", () => {
    const document = reducer(
      withFile(),
      actions.setPrivacy({
        kind: "CONTRACT",
        confidential: true,
        personal: false,
      }),
    );
    expect(document.state.global).toMatchObject({
      kind: "CONTRACT",
      confidential: true,
    });
    const toCv = reducer(
      withFile(),
      actions.setPrivacy({ kind: "CV", confidential: true, personal: false }),
    );
    expect(AlwaysPrivate.is(last(toCv))).toBe(true);
    const personalOpen = reducer(
      withFile(),
      actions.setPrivacy({
        kind: "LETTER",
        confidential: false,
        personal: true,
      }),
    );
    expect(AlwaysPrivate.is(last(personalOpen))).toBe(true);
  });
});
