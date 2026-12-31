import { describe, expect, it } from "vitest";
import { formatUploadTrouble } from "../errors.js";
import {
  classifyEvidenceExpiry,
  deletionNote,
  expiryPhrase,
  proposedDetails,
  readingState,
  sameFileTitles,
  uploadTrouble,
  usedByNames,
  usedByOpenApplication,
  usesOf,
} from "../evidence.js";
import type { ApplicationUse } from "../evidence.js";
import { EVIDENCE_WITHIN_DAYS } from "../../kit/now/needs-person.js";

const NOW = Date.parse("2026-12-17T10:00:00.000Z");
const FILE = { ref: "attachment://v1:abc", name: "extract.pdf" };

describe("the reading of an evidence file", () => {
  it("has nothing to say without a file", () => {
    expect(readingState({ file: null }, NOW)).toEqual({ kind: "NO_FILE" });
  });

  it("is not asked until someone asks", () => {
    expect(readingState({ file: FILE }, NOW)).toEqual({ kind: "NOT_ASKED" });
  });

  it("is reading for an hour, then didn't finish", () => {
    expect(
      readingState(
        { file: FILE, readAskedAt: "2026-12-17T09:00:00.000Z" },
        NOW,
      ),
    ).toEqual({ kind: "READING", askedAt: "2026-12-17T09:00:00.000Z" });
    expect(
      readingState(
        { file: FILE, readAskedAt: "2026-12-17T08:59:59.000Z" },
        NOW,
      ),
    ).toEqual({ kind: "DID_NOT_FINISH", askedAt: "2026-12-17T08:59:59.000Z" });
  });

  it("shows a new request before the last result", () => {
    expect(
      readingState(
        {
          file: FILE,
          pages: 4,
          problem: null,
          readAskedAt: "2026-12-17T09:30:00.000Z",
        },
        NOW,
      ).kind,
    ).toBe("READING");
  });

  it("shows the pages read, or the problem", () => {
    expect(readingState({ file: FILE, pages: 4 }, NOW)).toEqual({
      kind: "READ",
      pages: 4,
    });
    expect(readingState({ file: FILE, pages: 0 }, NOW)).toEqual({
      kind: "READ",
      pages: 0,
    });
    expect(
      readingState(
        { file: FILE, pages: 0, problem: " The file is a scan without text. " },
        NOW,
      ),
    ).toEqual({ kind: "PROBLEM", problem: "The file is a scan without text." });
  });
});

describe("details a job proposed", () => {
  it("are the fields with a value that no person set", () => {
    expect(
      proposedDetails({
        title: "Register extract",
        issuer: "Court register",
        issuedOn: "2026-10-01T00:00:00.000Z",
        validUntil: null,
        signedBy: "",
        setByPerson: ["title"],
      }),
    ).toEqual([
      { field: "issuer", value: "Court register" },
      { field: "issuedOn", value: "2026-10-01T00:00:00.000Z" },
    ]);
  });

  it("are none once a person set every field", () => {
    expect(
      proposedDetails({
        title: "Register extract",
        issuer: "Court register",
        setByPerson: ["title", "issuer", "issuedOn", "validUntil", "signedBy"],
      }),
    ).toEqual([]);
    expect(proposedDetails({})).toEqual([]);
  });
});

describe("expiring evidence", () => {
  const today = "2026-12-17";

  it("warns for the same number of days as the Now list", () => {
    expect(EVIDENCE_WITHIN_DAYS).toBe(30);
    expect(classifyEvidenceExpiry("2027-01-16T00:00:00.000Z", today)).toBe(
      "expiring_soon",
    );
    expect(classifyEvidenceExpiry("2027-01-17T00:00:00.000Z", today)).toBe(
      "valid",
    );
    expect(expiryPhrase("2027-01-16T00:00:00.000Z", today)).toEqual({
      kind: "EXPIRES_IN_DAYS",
      days: 30,
    });
    expect(expiryPhrase("2027-01-17T00:00:00.000Z", today)).toBeNull();
  });

  it("says when in whole days", () => {
    expect(expiryPhrase(null, today)).toBeNull();
    expect(expiryPhrase("2026-12-17T00:00:00.000Z", today)).toEqual({
      kind: "EXPIRES_TODAY",
    });
    expect(expiryPhrase("2026-12-18T00:00:00.000Z", today)).toEqual({
      kind: "EXPIRES_TOMORROW",
    });
    expect(expiryPhrase("2026-12-16T00:00:00.000Z", today)).toEqual({
      kind: "EXPIRED_YESTERDAY",
    });
    expect(expiryPhrase("2026-12-10T00:00:00.000Z", today)).toEqual({
      kind: "EXPIRED_DAYS_AGO",
      days: 7,
    });
  });
});

function application(values: Partial<ApplicationUse>): ApplicationUse {
  return {
    id: "a1",
    name: "Northern Craft Fund 2026",
    closedOn: null,
    keepFilesUntil: null,
    result: null,
    rows: [{ evidenceIds: ["cv"] }, { evidenceIds: [] }, {}],
    ...values,
  };
}

describe("when a personal file is due for deletion", () => {
  const cv = { personal: true, addedAt: "2026-03-10T09:00:00.000Z" };
  const today = "2026-12-17";

  it("finds the applications that used a file", () => {
    const uses = usesOf("cv", [
      application({ id: "a1" }),
      application({ id: "a2", rows: [{ evidenceIds: ["other"] }] }),
      application({
        id: "a3",
        closedOn: "2026-06-01T00:00:00.000Z",
        result: { funded: true },
        keepFilesUntil: "2031-06-01T00:00:00.000Z",
      }),
    ]);
    expect(uses).toEqual([
      {
        applicationId: "a1",
        closedOn: null,
        funded: false,
        keepFilesUntil: null,
      },
      {
        applicationId: "a3",
        closedOn: "2026-06-01T00:00:00.000Z",
        funded: true,
        keepFilesUntil: "2031-06-01T00:00:00.000Z",
      },
    ]);
  });

  it("counts every way an application points at a file, as the Clean up job does", () => {
    const quoted = application({
      id: "quoted",
      rows: [{ statements: [{ sources: [{ documentId: "cv" }] }] }],
    });
    const judged = application({
      id: "judged",
      rows: [],
      judgements: [{ sources: [{ documentId: "cv" }, {}] }],
    });
    const packed = application({
      id: "packed",
      rows: [],
      packages: [{ personalFileIds: ["cv"] }],
    });
    const letter = application({
      id: "letter",
      rows: [],
      result: { funded: false, letterId: "cv" },
    });
    const none = application({ id: "none", rows: [] });
    expect(
      usesOf("cv", [quoted, judged, packed, letter, none]).map(
        (use) => use.applicationId,
      ),
    ).toEqual(["quoted", "judged", "packed", "letter"]);
    expect(usedByNames("cv", [quoted, none])).toEqual([quoted.name]);
  });

  it("counts an application as open while its stage says so, whatever its closing day", () => {
    const [use] = usesOf("cv", [
      application({ stage: "SUBMITTED", closedOn: "2026-06-01T00:00:00.000Z" }),
    ]);
    expect(use.closedOn).toBeNull();
    const [closed] = usesOf("cv", [
      application({ stage: "DECIDED", closedOn: "2026-06-01T00:00:00.000Z" }),
    ]);
    expect(closed.closedOn).toBe("2026-06-01T00:00:00.000Z");
  });

  it("says nothing for a file that is not personal", () => {
    expect(deletionNote({ ...cv, personal: false }, [], today)).toEqual({
      kind: "NOT_PERSONAL",
    });
  });

  it("goes 12 months after it was added when no application used it", () => {
    expect(deletionNote(cv, [], today)).toEqual({
      kind: "DUE",
      day: "2027-03-10",
      now: false,
      why: "NEVER_USED",
    });
  });

  it("is due now once its day has come", () => {
    expect(deletionNote(cv, [], "2027-03-10")).toMatchObject({ now: true });
    expect(deletionNote(cv, [], "2027-03-09")).toMatchObject({ now: false });
  });

  it("is kept while an application that used it is open", () => {
    expect(
      deletionNote(cv, usesOf("cv", [application({ id: "open" })]), today),
    ).toEqual({ kind: "KEPT_WHILE_OPEN", applicationId: "open" });
  });

  it("goes 12 months after the last application that used it closed", () => {
    const uses = usesOf("cv", [
      application({ id: "a1", closedOn: "2026-02-01T00:00:00.000Z" }),
      application({ id: "a2", closedOn: "2026-09-15T00:00:00.000Z" }),
    ]);
    expect(deletionNote(cv, uses, today)).toEqual({
      kind: "DUE",
      day: "2027-09-15",
      now: false,
      why: "LAST_CLOSED",
    });
  });

  it("asks for the contract date after a win without one", () => {
    const uses = usesOf("cv", [
      application({
        id: "won",
        closedOn: "2026-09-15T00:00:00.000Z",
        result: { funded: true },
      }),
    ]);
    expect(deletionNote(cv, uses, today)).toEqual({
      kind: "ASK_CONTRACT_DATE",
      applicationId: "won",
    });
  });

  it("keeps it as long as the grant contract requires", () => {
    const uses = usesOf("cv", [
      application({
        id: "won",
        closedOn: "2026-09-15T00:00:00.000Z",
        result: { funded: true },
        keepFilesUntil: "2031-12-31T00:00:00.000Z",
      }),
    ]);
    expect(deletionNote(cv, uses, today)).toEqual({
      kind: "DUE",
      day: "2031-12-31",
      now: false,
      why: "CONTRACT",
    });
  });

  it("tells whether an open application uses a file", () => {
    expect(usedByOpenApplication("cv", [application({})])).toBe(true);
    expect(
      usedByOpenApplication("cv", [
        application({ closedOn: "2026-09-15T00:00:00.000Z" }),
      ]),
    ).toBe(false);
    expect(usedByOpenApplication("other", [application({})])).toBe(false);
  });
});

describe("uploading the same file twice", () => {
  it("names the evidence that already holds the file", () => {
    const kept = [
      { ref: "attachment://v1:abc", title: "Register extract" },
      { ref: "attachment://v1:def", title: "Tax certificate" },
      { ref: null, title: "Empty" },
    ];
    expect(sameFileTitles(kept, "attachment://v1:abc")).toEqual([
      "Register extract",
    ]);
    expect(sameFileTitles(kept, "attachment://v1:zzz")).toEqual([]);
  });

  it("takes bytes the server already holds as no trouble, and uses their reference", () => {
    const already = Object.assign(new Error("Attachment already exists"), {
      name: "AttachmentAlreadyExists",
      hash: "abc",
      ref: "attachment://v1:abc",
    });
    const trouble = uploadTrouble(already);
    expect(trouble).toEqual({
      kind: "ALREADY_STORED",
      ref: "attachment://v1:abc",
    });
    expect(formatUploadTrouble(trouble)).toBe("");
  });

  it("shows any other 409 as a real conflict", () => {
    const trouble = uploadTrouble(
      new Error("Reservation create failed: 409 Conflict"),
    );
    expect(trouble).toEqual({ kind: "CONFLICT" });
    expect(formatUploadTrouble(trouble)).toMatch(/isn't finished yet/);
  });

  it("tells the other failures apart", () => {
    const named = (name: string, message = "failed") =>
      Object.assign(new Error(message), { name });
    expect(uploadTrouble(named("UploadTooLarge")).kind).toBe("TOO_LARGE");
    expect(uploadTrouble(new Error("Upload failed: 413")).kind).toBe(
      "TOO_LARGE",
    );
    expect(uploadTrouble(named("HashMismatch")).kind).toBe(
      "CHANGED_ON_THE_WAY",
    );
    expect(uploadTrouble(named("SizeMismatch")).kind).toBe(
      "CHANGED_ON_THE_WAY",
    );
    expect(uploadTrouble(named("AbortError")).kind).toBe("CANCELLED");
    expect(uploadTrouble(new Error("Reservation create failed: 500"))).toEqual({
      kind: "OTHER",
      message: "Reservation create failed: 500",
    });
    expect(uploadTrouble("plain text")).toEqual({
      kind: "OTHER",
      message: "plain text",
    });
    // A number that only contains 409 is not a conflict.
    expect(uploadTrouble(new Error("Sent 14090 bytes, then failed")).kind).toBe(
      "OTHER",
    );
  });

  it("says each failure in plain words", () => {
    expect(formatUploadTrouble({ kind: "TOO_LARGE" })).toMatch(/too large/);
    expect(formatUploadTrouble({ kind: "CHANGED_ON_THE_WAY" })).toMatch(
      /changed while/,
    );
    expect(formatUploadTrouble({ kind: "CANCELLED" })).toMatch(/stopped/);
    expect(formatUploadTrouble({ kind: "OTHER", message: "No route" })).toBe(
      "We couldn't upload this file. Please try again.",
    );
    expect(formatUploadTrouble({ kind: "OTHER", message: "" })).toBe(
      "The change was not saved.",
    );
  });
});
