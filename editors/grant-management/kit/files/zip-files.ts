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
export const MAX_TOTAL_UNPACKED_BYTES = 200 * 1024 * 1024;
export const MAX_ZIP_ENTRIES = 500;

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
  { files: ZipEntry[]; problem: null } | { files: []; problem: string };

/**
 * Unpacks a zip. Never throws: a damaged zip gives no files and a problem.
 * @param wanted leaves out every file it returns false for, without unpacking it
 * @param maxBytes the most one wanted file may unpack to
 * @param maxTotalBytes the most all wanted files may unpack to
 */
export function unzipFiles(
  bytes: Uint8Array,
  wanted: (path: string) => boolean = () => true,
  maxBytes = MAX_UNPACKED_BYTES,
  maxTotalBytes = MAX_TOTAL_UNPACKED_BYTES,
): Unzipped {
  // An object, so the type checker knows the filter below may change it.
  const seen = { problem: null as string | null, count: 0, total: 0 };
  try {
    const unpacked = unzipSync(bytes, {
      filter: (file) => {
        if (seen.problem !== null) return false;
        if (++seen.count > MAX_ZIP_ENTRIES) {
          seen.problem = PROBLEMS.zipTooManyFiles;
          return false;
        }
        if (file.name.endsWith("/") || !wanted(file.name)) return false;
        const size = file.compression === 0 ? file.size : file.originalSize;
        seen.total += size;
        if (size > maxBytes || seen.total > maxTotalBytes)
          seen.problem = PROBLEMS.zipTooBig;
        return seen.problem === null;
      },
    });
    if (seen.problem !== null) return { files: [], problem: seen.problem };
    const files = Object.entries(unpacked)
      // A folder is stored as an empty entry whose name ends in a slash.
      .filter(([path]) => !path.endsWith("/"))
      .map(([path, content]) => ({ path, bytes: content }));
    return { files, problem: null };
  } catch {
    return { files: [], problem: PROBLEMS.zipDamaged };
  }
}
