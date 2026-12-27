/** What opening Grants loads: not the readers of files, which only a check of a filled-in form needs. */
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { expect, it } from "vitest";

/** The packages and files that `file` imports before anything is clicked. */
function loadedWith(file: string, seen = new Set<string>()): Set<string> {
  if (seen.has(file)) return seen;
  seen.add(file);
  const source = readFileSync(file, "utf8");
  for (const [, from] of source.matchAll(
    /^(?:import|export)\s+(?!type\b)(?:[^"';]*?from\s+)?"([^"]+)"/gm,
  )) {
    if (!from.startsWith(".")) {
      seen.add(from);
      continue;
    }
    const base = resolve(dirname(file), from.replace(/\.js$/, ""));
    const found = [".tsx", ".ts"].map((end) => base + end).find(existsSync);
    if (found) loadedWith(found, seen);
  }
  return seen;
}

it("opening Grants doesn't load what reads files", () => {
  const loaded = loadedWith(resolve(import.meta.dirname, "editor.tsx"));
  expect(loaded).toContain(
    resolve(import.meta.dirname, "components/application/use-packages.ts"),
  );
  expect(loaded).not.toContain("node-html-parser");
  expect(loaded).not.toContain("unpdf");
});
