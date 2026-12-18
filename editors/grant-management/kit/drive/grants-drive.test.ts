import { describe, expect, it } from "vitest";
import { GRANTS_EDITOR_ID, isGrantsDrive } from "./grants-drive.js";
import { GrantManagement } from "../../module.js";

describe("isGrantsDrive", () => {
  it("is this app's editor id", () => {
    expect(GrantManagement.config.id).toBe(GRANTS_EDITOR_ID);
  });

  it("knows a drive by its preferred editor, whatever its slug", () => {
    expect(
      isGrantsDrive({ meta: { preferredEditor: "grant-management" } }),
    ).toBe(true);
    expect(isGrantsDrive({ meta: { preferredEditor: "power-bd" } })).toBe(
      false,
    );
  });

  it("is false without a header, meta or preferred editor", () => {
    expect(isGrantsDrive(undefined)).toBe(false);
    expect(isGrantsDrive(null)).toBe(false);
    expect(isGrantsDrive({})).toBe(false);
    expect(isGrantsDrive({ meta: null })).toBe(false);
    expect(isGrantsDrive({ meta: { preferredEditor: null } })).toBe(false);
  });
});
