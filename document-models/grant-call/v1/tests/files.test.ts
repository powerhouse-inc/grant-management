import { describe, expect, it } from "vitest";
import { ALICE, signed } from "../../../../tests/support/signed.js";
import { DuplicateId, FileNotFound, NoFile } from "../errors.js";
import {
  COPY_A,
  COPY_B,
  MONDAY,
  TUESDAY,
  WEDNESDAY,
  actions,
  guide,
  last,
  nothingRead,
  readCall,
  run,
  utils,
} from "./fixtures.js";

const upload = { id: "file-upload", name: "Scanned call.pdf", copy: COPY_A };
const annex = {
  id: "file-annex",
  name: "Annex",
  url: "https://northwind.example/calls/open-tools-3/annex.pdf",
};

describe("Grant Call v1 files", () => {
  it("adds a file by its link or as an uploaded copy", () => {
    const document = run(
      actions.addCallFile(guide),
      actions.addCallFile(upload),
    );
    expect(document.state.global.files).toStrictEqual([
      { ...guide, copy: null, copiedAt: null, pages: null, problem: null },
      { ...upload, url: null, copiedAt: null, pages: null, problem: null },
    ]);
    expect(document.state.global.version).toBe(0);
  });

  it("refuses a file without a link or a copy, and a repeated id", () => {
    const empty = run(actions.addCallFile({ id: "file-1", name: "Nothing" }));
    expect(NoFile.is(last(empty))).toBe(true);
    expect(empty.state.global.files).toStrictEqual([]);

    const twice = run(
      actions.addCallFile(guide),
      actions.addCallFile({ ...upload, id: guide.id }),
    );
    expect(DuplicateId.is(last(twice))).toBe(true);
    expect(last(twice)?.error).toBe(
      "A file of the call already has id file-guide.",
    );
    expect(twice.state.global.files).toHaveLength(1);
  });

  it("records the copy a fetch brought", () => {
    const document = run(
      actions.addCallFile(guide),
      actions.setFileCopy({
        id: guide.id,
        copy: COPY_A,
        pages: 12,
        copiedAt: MONDAY,
      }),
    );
    expect(document.state.global.files).toStrictEqual([
      { ...guide, copy: COPY_A, copiedAt: MONDAY, pages: 12, problem: null },
    ]);
    expect(document.state.global.readAskedAt).toBeNull();
  });

  it("records the pages of an uploaded copy and a problem with it", () => {
    const document = run(
      actions.addCallFile(upload),
      actions.setFileCopy({
        id: upload.id,
        copy: COPY_A,
        problem: "A scan without text.",
        copiedAt: MONDAY,
      }),
    );
    expect(document.state.global.files[0]).toStrictEqual({
      ...upload,
      url: null,
      copiedAt: MONDAY,
      pages: null,
      problem: "A scan without text.",
    });
  });

  it("keeps the copy we hold when a later fetch fails", () => {
    const copied = run(
      actions.addCallFile(guide),
      actions.setFileCopy({
        id: guide.id,
        copy: COPY_A,
        pages: 12,
        copiedAt: MONDAY,
      }),
    );
    const failed = run(
      copied,
      actions.setFileCopy({
        id: guide.id,
        problem: "The funder's site didn't answer.",
        copiedAt: TUESDAY,
      }),
    );
    expect(failed.state.global.files[0]).toStrictEqual({
      ...guide,
      copy: COPY_A,
      copiedAt: MONDAY,
      pages: 12,
      problem: "The funder's site didn't answer.",
    });

    const nothing = run(
      failed,
      actions.setFileCopy({ id: guide.id, copiedAt: WEDNESDAY }),
    );
    expect(nothing.state.global).toStrictEqual(failed.state.global);

    const again = run(
      nothing,
      actions.setFileCopy({
        id: guide.id,
        copy: COPY_A,
        pages: 12,
        copiedAt: WEDNESDAY,
      }),
    );
    expect(again.state.global.files[0]).toMatchObject({
      copiedAt: WEDNESDAY,
      problem: null,
    });
  });

  it("refuses a copy for a file the call lacks", () => {
    const document = run(
      actions.setFileCopy({ id: "file-none", copy: COPY_A, copiedAt: MONDAY }),
    );
    expect(FileNotFound.is(last(document))).toBe(true);
    expect(last(document)?.error).toBe("No file of the call has id file-none.");
  });

  it("asks for a new reading when a read call gets a different copy", () => {
    const read = readCall();
    expect(read.state.global.reading).toBe("READ");
    expect(read.state.global.readAskedAt).toBeNull();

    const changed = run(
      read,
      actions.setFileCopy({
        id: guide.id,
        copy: COPY_B,
        pages: 14,
        copiedAt: TUESDAY,
      }),
    );
    expect(changed.state.global.readAskedAt).toBe(TUESDAY);
    expect(changed.state.global.reading).toBe("READ");
    expect(changed.state.global.version).toBe(read.state.global.version);
    expect(changed.state.global.files[0]).toMatchObject({
      copy: COPY_B,
      pages: 14,
      copiedAt: TUESDAY,
    });
  });

  it("asks for a new reading when a read call gets a file's first copy", () => {
    const document = run(
      readCall(),
      actions.addCallFile(annex),
      actions.setFileCopy({ id: annex.id, copy: COPY_B, copiedAt: TUESDAY }),
    );
    expect(document.state.global.readAskedAt).toBe(TUESDAY);
  });

  it("does nothing when a read call gets the copy it already has", () => {
    const read = readCall();
    const same = run(
      read,
      actions.setFileCopy({
        id: guide.id,
        copy: COPY_A,
        pages: 12,
        copiedAt: MONDAY,
      }),
    );
    expect(last(same)?.error).toBeUndefined();
    expect(same.state.global).toStrictEqual(read.state.global);

    const fetchedAgain = run(
      read,
      actions.setFileCopy({
        id: guide.id,
        copy: COPY_A,
        pages: 12,
        copiedAt: TUESDAY,
      }),
    );
    expect(fetchedAgain.state.global.readAskedAt).toBeNull();
    expect(fetchedAgain.state.global.reading).toBe("READ");
    expect(fetchedAgain.state.global.version).toBe(read.state.global.version);
  });

  it("asks for no reading when the call hasn't been read", () => {
    const document = run(
      actions.addCallFile(guide),
      actions.setFileCopy({ id: guide.id, copy: COPY_A, copiedAt: MONDAY }),
      actions.setFileCopy({ id: guide.id, copy: COPY_B, copiedAt: TUESDAY }),
    );
    expect(document.state.global.readAskedAt).toBeNull();
    expect(document.state.global.files[0].copy).toBe(COPY_B);
  });

  it("waits for every file that has a link once a fetch is asked for", () => {
    const document = run(
      actions.addCallFile(guide),
      actions.addCallFile(annex),
      actions.addCallFile(upload),
      actions.requestFetch({ at: MONDAY }),
    );
    expect(last(document)?.error).toBeUndefined();
    expect(document.state.global.fetchAskedAt).toBe(MONDAY);
    expect(document.state.global.fetchWaitsFor).toStrictEqual([
      guide.id,
      annex.id,
    ]);
  });

  it("closes the request to fetch once the last file has arrived or failed", () => {
    const asked = run(
      actions.addCallFile(guide),
      actions.addCallFile(annex),
      actions.addCallFile(upload),
      actions.requestFetch({ at: MONDAY }),
    );
    const notAwaited = run(
      asked,
      actions.setFileCopy({ id: upload.id, copy: COPY_A, copiedAt: TUESDAY }),
    );
    expect(notAwaited.state.global.fetchAskedAt).toBe(MONDAY);
    expect(notAwaited.state.global.fetchWaitsFor).toHaveLength(2);

    const one = run(
      notAwaited,
      actions.setFileCopy({
        id: annex.id,
        problem: "The funder's site didn't answer.",
        copiedAt: TUESDAY,
      }),
    );
    expect(one.state.global.fetchAskedAt).toBe(MONDAY);
    expect(one.state.global.fetchWaitsFor).toStrictEqual([guide.id]);

    const sameFileAgain = run(
      one,
      actions.setFileCopy({ id: annex.id, copy: COPY_B, copiedAt: TUESDAY }),
    );
    expect(sameFileAgain.state.global.fetchAskedAt).toBe(MONDAY);
    expect(sameFileAgain.state.global.fetchWaitsFor).toStrictEqual([guide.id]);

    const both = run(
      sameFileAgain,
      actions.setFileCopy({ id: guide.id, copy: COPY_A, copiedAt: TUESDAY }),
    );
    expect(both.state.global.fetchAskedAt).toBeNull();
    expect(both.state.global.fetchWaitsFor).toStrictEqual([]);
  });

  it("keeps a request to fetch open while a file has not answered", () => {
    const stalled = run(
      actions.addCallFile(guide),
      actions.addCallFile(annex),
      actions.requestFetch({ at: MONDAY }),
      actions.setFileCopy({ id: guide.id, copy: COPY_A, copiedAt: MONDAY }),
      actions.setFileCopy({ id: "file-none", copy: COPY_A, copiedAt: MONDAY }),
    );
    expect(FileNotFound.is(last(stalled))).toBe(true);
    expect(stalled.state.global.fetchAskedAt).toBe(MONDAY);
    expect(stalled.state.global.fetchWaitsFor).toStrictEqual([annex.id]);
  });

  it("starts the wait over when a fetch is asked for again", () => {
    const again = run(
      actions.addCallFile(guide),
      actions.addCallFile(annex),
      actions.requestFetch({ at: MONDAY }),
      actions.setFileCopy({ id: guide.id, copy: COPY_A, copiedAt: MONDAY }),
      actions.requestFetch({ at: WEDNESDAY }),
    );
    expect(again.state.global.fetchAskedAt).toBe(WEDNESDAY);
    expect(again.state.global.fetchWaitsFor).toStrictEqual([
      guide.id,
      annex.id,
    ]);
  });

  it("doesn't wait for a file added after the fetch was asked for", () => {
    const document = run(
      actions.addCallFile(guide),
      actions.requestFetch({ at: MONDAY }),
      actions.addCallFile(annex),
      actions.setFileCopy({ id: guide.id, copy: COPY_A, copiedAt: MONDAY }),
    );
    expect(document.state.global.fetchAskedAt).toBeNull();
    expect(document.state.global.files[1].copy).toBeNull();
  });

  it("asks for no reading when a fetched copy brings no new text", () => {
    const read = readCall();
    const same = run(
      read,
      actions.setFileCopy({
        id: guide.id,
        copy: COPY_B,
        pages: 12,
        copiedAt: TUESDAY,
        newText: false,
      }),
    );
    expect(same.state.global.readAskedAt).toBeNull();
    expect(same.state.global.files[0]).toMatchObject({
      copy: COPY_B,
      copiedAt: TUESDAY,
    });

    const empty = run(
      read,
      actions.addCallFile(annex),
      actions.setFileCopy({
        id: annex.id,
        copy: COPY_B,
        pages: 0,
        problem: "A scan without text.",
        copiedAt: TUESDAY,
        newText: false,
      }),
    );
    expect(empty.state.global.readAskedAt).toBeNull();
  });

  it("asks again when new text arrives while a reading is asked for or under way", () => {
    const asked = run(
      actions.addCallFile(guide),
      actions.setFileCopy({
        id: guide.id,
        copy: COPY_A,
        pages: 12,
        copiedAt: MONDAY,
        newText: true,
      }),
      actions.requestReading({ at: MONDAY }),
      actions.startReading({ askedAt: MONDAY, run: "run-1" }),
    );
    const changed = run(
      asked,
      actions.setFileCopy({
        id: guide.id,
        copy: COPY_B,
        pages: 14,
        copiedAt: TUESDAY,
        newText: true,
      }),
    );
    expect(changed.state.global.readAskedAt).toBe(TUESDAY);
    // The run that read the old copy answers its own request; the new one stays open.
    const answered = run(
      changed,
      actions.recordReading({ ...nothingRead, askedAt: MONDAY }),
    );
    expect(answered.state.global.readAskedAt).toBe(TUESDAY);

    // An older report, without newText, does what it always did.
    const older = run(
      asked,
      actions.setFileCopy({
        id: guide.id,
        copy: COPY_B,
        pages: 14,
        copiedAt: TUESDAY,
      }),
    );
    expect(older.state.global.readAskedAt).toBe(MONDAY);
  });

  it("asks for a reading when an uploaded copy's pages first arrive on a call already read", () => {
    const uploaded = run(
      readCall(),
      actions.addCallFile({ ...upload, copy: COPY_B }),
    );
    const report = {
      id: upload.id,
      copy: COPY_B,
      pages: 4,
      copiedAt: TUESDAY,
    };
    expect(
      run(uploaded, actions.setFileCopy({ ...report, newText: true })).state
        .global.readAskedAt,
    ).toBe(TUESDAY);
    expect(
      run(uploaded, actions.setFileCopy(report)).state.global.readAskedAt,
    ).toBeNull();
  });

  it("asks for one reading when the same report arrives twice", () => {
    const report = actions.setFileCopy({
      id: guide.id,
      copy: COPY_B,
      pages: 14,
      copiedAt: TUESDAY,
      newText: true,
    });
    const once = run(readCall(), report);
    expect(once.state.global.readAskedAt).toBe(TUESDAY);
    const readAgain = run(
      once,
      actions.recordReading({ ...nothingRead, askedAt: TUESDAY }),
    );
    expect(readAgain.state.global.readAskedAt).toBeNull();
    expect(run(readAgain, report).state.global.readAskedAt).toBeNull();
  });

  it("keeps a person's mark when the copy brings no new text, and forgets it for new text", () => {
    const marked = run(
      readCall(),
      signed(actions.markFileRead({ fileId: guide.id, at: TUESDAY }), ALICE),
    );
    const report = {
      id: guide.id,
      copy: COPY_B,
      pages: 12,
      copiedAt: WEDNESDAY,
    };
    expect(
      run(marked, actions.setFileCopy({ ...report, newText: false })).state
        .global.filesReadByHand,
    ).toHaveLength(1);
    expect(
      run(marked, actions.setFileCopy({ ...report, newText: true })).state
        .global.filesReadByHand,
    ).toStrictEqual([]);
  });

  it("refuses a request to fetch when no file has a link", () => {
    const none = run(actions.requestFetch({ at: MONDAY }));
    expect(NoFile.is(last(none))).toBe(true);
    expect(none.state.global).toStrictEqual(
      utils.createDocument().state.global,
    );

    const uploadsOnly = run(
      actions.addCallFile(upload),
      actions.requestFetch({ at: MONDAY }),
    );
    expect(NoFile.is(last(uploadsOnly))).toBe(true);
    expect(last(uploadsOnly)?.error).toBe(
      "The call has no file with a link to fetch it from.",
    );
  });
});
