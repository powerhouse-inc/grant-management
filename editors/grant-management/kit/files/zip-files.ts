import { unzipSync, zipSync } from "fflate";
import type { Zippable } from "fflate";
import { PROBLEMS } from "./problems.js";
import type { ZipEntry } from "./types.js";

/**
 * The time written on every file in a zip. A zip stores local time, so the
 * date is built from local parts on each call: the bytes then come out the
 * same in every time zone and on every run.
 */
const fixedTime = () => new Date(2000, 0, 1, 0, 0, 0);

/** No single file inside a zip is unpacked past this size, so a small upload can't fill the memory. */
export const MAX_UNPACKED_BYTES = 128 * 1024 * 1024;

function cleanPath(path: string): string {
  const parts = path
    .replace(/\\/g, "/")
    .split("/")
    .filter((part) => part !== "" && part !== ".");
  if (parts.length === 0) throw new Error("A file in a zip needs a name.");
  if (parts.includes(".."))
    throw new Error(`A file in a zip can't have ".." in its path: ${path}`);
  return parts.join("/");
}

/**
 * Packs files into a zip. The same files in the same order always give the
 * same bytes. Two files can't share a path: one would silently replace the
 * other, so that throws.
 */
export function zipFiles(files: ZipEntry[]): Uint8Array {
  const entries: Zippable = {};
  for (const file of files) {
    const path = cleanPath(file.path);
    if (path in entries)
      throw new Error(`Two files in a zip can't share a path: ${path}`);
    entries[path] = file.bytes;
  }
  return zipSync(entries, { mtime: fixedTime(), level: 6 });
}

export type Unzipped =
  | { files: ZipEntry[]; problem: null }
  | { files: []; problem: string };

/**
 * Unpacks a zip. Never throws: a damaged zip gives no files and a problem.
 * @param wanted leaves out every file it returns false for, without unpacking it
 * @param maxBytes the most one wanted file may unpack to
 */
export function unzipFiles(
  bytes: Uint8Array,
  wanted: (path: string) => boolean = () => true,
  maxBytes = MAX_UNPACKED_BYTES,
): Unzipped {
  // An object, so the type checker knows the filter below may change it.
  const seen = { tooBig: false };
  try {
    const unpacked = unzipSync(bytes, {
      filter: (file) => {
        if (!wanted(file.name)) return false;
        if (file.originalSize > maxBytes) seen.tooBig = true;
        return !seen.tooBig;
      },
    });
    if (seen.tooBig) return { files: [], problem: PROBLEMS.zipTooBig };
    const files = Object.entries(unpacked)
      // A folder is stored as an empty entry whose name ends in a slash.
      .filter(([path]) => !path.endsWith("/"))
      .map(([path, content]) => ({ path, bytes: content }));
    return { files, problem: null };
  } catch {
    return { files: [], problem: PROBLEMS.zipDamaged };
  }
}
