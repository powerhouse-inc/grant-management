import { describe, expect, it } from "vitest";
import { recordTitle } from "./record-name.js";

describe("recordTitle: the name a grant record goes by", () => {
  it("reads the title of a call and a source", () => {
    expect(
      recordTitle("grant-management/call", {
        global: { title: " Coastal pilot " },
      }),
    ).toBe("Coastal pilot");
    expect(
      recordTitle("grant-management/source", {
        global: { title: "Regional funder" },
      }),
    ).toBe("Regional funder");
  });

  it("reads an evidence title, falling back to its file name", () => {
    expect(
      recordTitle("grant-management/evidence", {
        global: {
          title: " Registration extract ",
          file: { name: "register.pdf" },
        },
      }),
    ).toBe("Registration extract");
    expect(
      recordTitle("grant-management/evidence", {
        global: { title: null, file: { name: "register.pdf" } },
      }),
    ).toBe("register.pdf");
  });

  it("reads an application's brief name and a company's NAME fact", () => {
    expect(
      recordTitle("grant-management/application", {
        global: { brief: { name: "Workshop upgrade" } },
      }),
    ).toBe("Workshop upgrade");
    expect(
      recordTitle("grant-management/company", {
        global: {
          facts: [
            { key: "SIZE", value: "SMALL" },
            { key: "NAME", value: " Northlight " },
          ],
        },
      }),
    ).toBe("Northlight");
  });

  it("returns null when a kind has no title or it is still empty", () => {
    expect(
      recordTitle("grant-management/settings", { global: { name: "x" } }),
    ).toBeNull();
    expect(
      recordTitle("grant-management/call", { global: { title: "  " } }),
    ).toBeNull();
    expect(
      recordTitle("grant-management/company", { global: { facts: "no" } }),
    ).toBeNull();
    expect(
      recordTitle("grant-management/company", { global: { facts: [] } }),
    ).toBeNull();
    expect(recordTitle("grant-management/call", { global: null })).toBeNull();
    expect(recordTitle("grant-management/call", undefined)).toBeNull();
    expect(recordTitle(undefined, { global: { name: "x" } })).toBeNull();
  });
});
