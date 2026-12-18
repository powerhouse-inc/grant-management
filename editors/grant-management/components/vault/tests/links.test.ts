import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { inAppTarget } from "../links.js";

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
