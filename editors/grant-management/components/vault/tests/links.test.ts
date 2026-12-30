import type { useDrives } from "@powerhousedao/reactor-browser";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  documentHref,
  filesIn,
  inAppTarget,
} from "../links.js";

beforeEach(() => {
  vi.stubGlobal("window", { location: { origin: "https://connect.example" } });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a link that opens in this window", () => {
  it("reads the drive and the document from a link in this Connect", () => {
    expect(inAppTarget("https://connect.example/d/team-vault/note-a")).toEqual({
      driveSlug: "team-vault",
      nodeSlug: "note-a",
    });
    expect(inAppTarget("/d/team%20vault/note-a")).toEqual({
      driveSlug: "team vault",
      nodeSlug: "note-a",
    });
  });

  it("leaves other places to the browser", () => {
    expect(inAppTarget("https://elsewhere.example/d/vault/note-a")).toBe(
      undefined,
    );
    expect(inAppTarget("https://connect.example/d/vault")).toBe(undefined);
    expect(inAppTarget("https://connect.example/settings")).toBe(undefined);
    expect(inAppTarget("http://[bad")).toBe(undefined);
    expect(inAppTarget("/d/%E0%A4%A/note-a")).toBe(undefined);
  });
});

const [ACCOUNT, VAULT, NOTE] = ["account-1", "vault-1", "note-a"];
const [FILE, KIND] = ["file", "powerhouse/note"];
type Drives = NonNullable<ReturnType<typeof useDrives>>;

it("links into a drive that has no nodes, such as an account, by the document's id", () => {
  const nodes = [{ id: NOTE, name: NOTE, kind: FILE, documentType: KIND }];
  const drive = (id: string, global: object) => ({
    header: { id, slug: id, name: id },
    state: { global },
  });
  const drives = [
    drive(ACCOUNT, { name: ACCOUNT }),
    drive(VAULT, { nodes }),
  ] as unknown as Drives;
  expect(filesIn(drives[0])).toEqual([]);
  expect(filesIn(drives[1])).toHaveLength(1);
  expect(filesIn(undefined)).toEqual([]);
  expect(documentHref(drives, ACCOUNT, NOTE)).toContain(NOTE);
  expect(documentHref(drives, VAULT, NOTE)).toContain(NOTE);
});
