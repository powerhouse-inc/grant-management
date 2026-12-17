import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name === "tests" || name === "tests-fixtures" ? [] : sources(path);
    }
    return /\.(ts|tsx)$/.test(name) && !name.endsWith(".test.ts")
      ? [path]
      : [];
  });
}

describe("Grant Management keeps documents on the server only", () => {
  const files = sources(root).filter(
    (path) => !path.endsWith("kit/live-drive/live-drive.ts"),
  );

  it("never creates a document or folder in Connect's local copy", () => {
    for (const path of files) {
      const text = readFileSync(path, "utf8");
      expect(text, path).not.toMatch(/(?<!\.)\baddDocument\s*\(/);
      expect(text, path).not.toMatch(/\bdispatchActions\b/);
      expect(text, path).not.toMatch(/\buseDispatch\b/);
      if (path.endsWith("serverWrites.ts")) continue;
      expect(text, path).not.toMatch(/(?<!\.)\baddFolder\s*\(/);
    }
  });

  it("never reads a drive through Connect's synced copies", () => {
    for (const path of files) {
      const text = readFileSync(path, "utf8");
      expect(text, path).not.toMatch(/\buseDocumentsInSelectedDrive\b/);
      expect(text, path).not.toMatch(/\buseNodesInSelectedDrive\b/);
    }
  });

  it("has no Connect fallback in the drive backend", () => {
    const text = readFileSync(join(root, "components/data/driveData.tsx"), "utf8");
    expect(text).not.toMatch(/kind:\s*["']connect["']/);
    expect(text).not.toMatch(/dispatchActions/);
    expect(text).not.toMatch(/addDocument/);
  });

  it("writes every screen record directly on the server", () => {
    const text = readFileSync(join(root, "components/serverWrites.ts"), "utf8");
    expect(text).toContain("client.execute(id, \"main\"");
    expect(text).toContain("client.create(document, driveId)");
    expect(text).toContain("setDriveIcon({ icon })");
  });
});
