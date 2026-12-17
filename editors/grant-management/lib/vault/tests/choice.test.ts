import { describe, expect, it } from "vitest";
import { vaultChoice, vaultDrives, type DriveLike } from "../choice.js";

const drive = (
  id: string,
  name: string | null,
  editor: string | null = "knowledge-vault",
): DriveLike => ({
  header: { id, meta: { preferredEditor: editor } },
  state: { global: { name } },
});

const drives = [
  drive("company", "Grant Management", "connect-drive-app"),
  drive("v1", "Knowledge Vault"),
  drive("v2", null),
  drive("other", "Vetra", "vetra-drive-app"),
];

describe("vault choice", () => {
  it("lists the vaults open in this browser, never this drive", () => {
    expect(vaultDrives(drives, "company")).toEqual([
      { id: "v1", name: "Knowledge Vault" },
      { id: "v2", name: "Unnamed vault" },
    ]);
    expect(vaultDrives(undefined, "company")).toEqual([]);
  });

  it("keeps the vault chosen earlier when it is not open in this browser", () => {
    const choice = vaultChoice(drives, "company", "far-away");
    expect(choice.value).toBe("far-away");
    expect(choice.options[0]).toEqual({
      value: "far-away",
      label: "The vault chosen earlier (not found on this switchboard)",
    });
    expect(choice.options).toHaveLength(3);
    expect(choice.placeholder).toBeNull();
    expect(choice.disabled).toBe(false);
  });

  it("asks for a choice while none is made", () => {
    expect(vaultChoice(drives, "company", null)).toMatchObject({
      value: "",
      placeholder: "Choose a vault",
      disabled: false,
    });
    expect(vaultChoice(drives, "company", "  ")).toMatchObject({
      value: "",
      placeholder: "Choose a vault",
    });
  });

  it("says how to add a vault when none is open here", () => {
    expect(vaultChoice(undefined, "company", undefined)).toEqual({
      value: "",
      options: [],
      placeholder: "No vault running on this switchboard",
      disabled: true,
      help: "No knowledge vault is running on this switchboard yet. Start one on the switchboard, then choose it here.",
    });
    const kept = vaultChoice([], "company", "far-away");
    expect(kept).toMatchObject({
      value: "far-away",
      disabled: false,
      options: [
        {
          value: "far-away",
          label: "The vault chosen earlier (not found on this switchboard)",
        },
      ],
    });
  });
});
