import { describe, expect, it } from "vitest";
import { routeVaultCall } from "./vault-drive.js";

const VAULT = "vault-drive-1";
const DRIVE = "drive-1";

describe("routeVaultCall", () => {
  it("reads the vault named in Settings when the call names no drive", () => {
    expect(routeVaultCall({ query: "eligibility" }, { vaultDriveId: VAULT, driveId: DRIVE })).toEqual({
      args: { query: "eligibility", driveId: VAULT },
    });
  });
});

describe("routeVaultCall: a drive named in the call", () => {
  it("keeps another vault the call names", () => {
    expect(
      routeVaultCall({ query: "x", driveId: "vault-2" }, { vaultDriveId: VAULT, driveId: DRIVE }),
    ).toEqual({ args: { query: "x", driveId: "vault-2" } });
  });

  it("refuses the Grant Management drive, which is not a vault, and says what to use", () => {
    const route = routeVaultCall({ query: "x", driveId: DRIVE }, { vaultDriveId: VAULT, driveId: DRIVE });
    const refusal = "refusal" in route ? route.refusal : "";
    expect(refusal).toContain("getDocument");
    expect(refusal).toContain("getRecentChanges");
    expect(refusal).toContain("getRecordHistory");
  });
});

describe("routeVaultCall: no vault in Settings", () => {
  it.each([null, undefined, ""])("refuses a call that names no drive (%s) and says where to name one", (vaultDriveId) => {
    const route = routeVaultCall({ query: "x" }, { vaultDriveId, driveId: DRIVE });
    expect("refusal" in route ? route.refusal : "").toContain("Settings");
  });

  it("still reads a vault the call names", () => {
    expect(routeVaultCall({ driveId: "vault-2" }, { vaultDriveId: null, driveId: DRIVE })).toEqual({
      args: { driveId: "vault-2" },
    });
  });
});
