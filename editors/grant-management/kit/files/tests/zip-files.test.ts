import { strToU8, unzipSync, zipSync } from "fflate";
import { afterEach, describe, expect, it } from "vitest";
import { PROBLEMS, unzipFiles, zipFiles } from "../index.js";
import { MAX_ZIP_ENTRIES, MAX_UNPACKED_BYTES } from "../zip-files.js";
import { utf8 } from "./fixtures.js";

const files = [
  { path: "answers/1-summary.txt", bytes: utf8("We build harbour sensors.") },
  { path: "budget.csv", bytes: utf8("Staff;12500\n") },
  { path: "empty.txt", bytes: new Uint8Array(0) },
];

describe("zipFiles", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  it("packs files a zip reader can unpack again", () => {
    const unpacked = unzipSync(zipFiles(files));
    expect(Object.keys(unpacked)).toStrictEqual([
      "answers/1-summary.txt",
      "budget.csv",
      "empty.txt",
    ]);
    expect(unpacked["budget.csv"]).toStrictEqual(files[1].bytes);
    expect(unpacked["empty.txt"]).toHaveLength(0);
  });

  it("gives the same bytes for the same files, on every run and in every time zone", () => {
    process.env.TZ = "UTC";
    const first = zipFiles(files);
    process.env.TZ = "Pacific/Auckland";
    const second = zipFiles(files);
    process.env.TZ = "America/Los_Angeles";
    const third = zipFiles(files);
    expect(second).toStrictEqual(first);
    expect(third).toStrictEqual(first);
    expect(zipFiles([files[1], files[0], files[2]])).not.toStrictEqual(first);
  });

  it("tidies paths, and refuses one that is empty or climbs out", () => {
    const zip = zipFiles([
      { path: "\\folder\\.\\a.txt", bytes: utf8("a") },
      { path: "/b.txt", bytes: utf8("b") },
    ]);
    expect(Object.keys(unzipSync(zip))).toStrictEqual([
      "folder/a.txt",
      "b.txt",
    ]);
    expect(() => zipFiles([{ path: "/", bytes: utf8("a") }])).toThrow(
      "needs a name",
    );
    expect(() =>
      zipFiles([{ path: "a/../../b.txt", bytes: utf8("a") }]),
    ).toThrow('".."');
  });

  it("refuses two files with one path, so neither replaces the other in silence", () => {
    expect(() =>
      zipFiles([
        { path: "form.pdf", bytes: utf8("a") },
        { path: "./form.pdf", bytes: utf8("b") },
      ]),
    ).toThrow("can't share a path: form.pdf");
  });

  it("packs no files into an empty zip", () => {
    expect(unzipFiles(zipFiles([]))).toStrictEqual({
      files: [],
      problem: null,
    });
  });
});

describe("unzipFiles", () => {
  it("unpacks what zipFiles packed, without folder entries", () => {
    expect(unzipFiles(zipFiles(files))).toStrictEqual({ files, problem: null });
    const withFolder = zipSync({
      "folder/": new Uint8Array(0),
      "folder/a.txt": strToU8("a"),
    });
    expect(unzipFiles(withFolder).files.map((file) => file.path)).toStrictEqual(
      ["folder/a.txt"],
    );
  });

  it("unpacks only the files that are wanted", () => {
    const wanted = unzipFiles(zipFiles(files), (path) => path.endsWith(".csv"));
    expect(wanted.files.map((file) => file.path)).toStrictEqual(["budget.csv"]);
  });

  it("says so when the zip is damaged, and never throws", () => {
    const zip = zipFiles(files);
    expect(unzipFiles(zip.slice(0, zip.length - 30))).toStrictEqual({
      files: [],
      problem: PROBLEMS.zipDamaged,
    });
    expect(unzipFiles(utf8("not a zip")).problem).toBe(PROBLEMS.zipDamaged);
    expect(unzipFiles(new Uint8Array(0)).problem).toBe(PROBLEMS.zipDamaged);
  });

  it("limits the combined size of unpacked files", () => {
    const zip = zipFiles(files);
    expect(unzipFiles(zip, () => true, 100, 30)).toStrictEqual({
      files: [],
      problem: PROBLEMS.zipTooBig,
    });
  });

  it("limits the number of entries even when they are skipped", () => {
    const zip = zipSync(
      Object.fromEntries(
        Array.from({ length: MAX_ZIP_ENTRIES + 1 }, (_, index) => [
          `file-${index}.txt`,
          new Uint8Array(),
        ]),
      ),
    );
    expect(unzipFiles(zip, () => false)).toStrictEqual({
      files: [],
      problem: PROBLEMS.zipTooManyFiles,
    });
  });

  it("refuses a file that would unpack past the limit", () => {
    const zip = zipFiles([
      { path: "small.txt", bytes: utf8("small") },
      { path: "huge.txt", bytes: utf8("x".repeat(64)) },
    ]);
    expect(unzipFiles(zip, () => true, 63)).toStrictEqual({
      files: [],
      problem: PROBLEMS.zipTooBig,
    });
    expect(unzipFiles(zip, () => true, 64).files).toHaveLength(2);
    expect(
      unzipFiles(zip, (path) => path === "small.txt", 63).files,
    ).toHaveLength(1);
    expect(MAX_UNPACKED_BYTES).toBeGreaterThan(50 * 1024 * 1024);
  });
});
