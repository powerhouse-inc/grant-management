import { describe, expect, it } from "vitest";
import { isIndexedDrive } from "../indexed-drive.js";

describe("the drives the server works for", () => {
  it("is every drive made for this app, whatever its slug", () => {
    expect(
      isIndexedDrive({ meta: { preferredEditor: "grant-management" } }),
    ).toBe(true);
  });

  it("tells a drive made for another app apart", () => {
    expect(isIndexedDrive({ meta: { preferredEditor: "power-bd" } })).toBe(
      false,
    );
    expect(isIndexedDrive({})).toBe(false);
    expect(isIndexedDrive(null)).toBe(false);
  });

  it("waits while the drive loads", () => {
    expect(isIndexedDrive(undefined)).toBe(true);
  });
});
