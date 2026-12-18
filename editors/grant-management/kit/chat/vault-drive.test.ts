import { describe, expect, it } from "vitest";
import { routeVaultCall } from "./vault-drive.js";

const VAULT = "vault-drive-1";
const DRIVE = "drive-1";

describe("routeVaultCall", () => {
  it("reads the vault named in Settings when the call names no drive", () => {
    expect(
      routeVaultCall(
        { query: "eligibility" },
        { vaultDriveId: VAULT, driveId: DRIVE },
      ),
    ).toEqual({
      args: { query: "eligibility", driveId: VAULT },
    });
  });
});

describe("routeVaultCall: a drive named in the call", () => {
  it("refuses another vault the call names: only the vault in Settings is read", () => {
    const route = routeVaultCall(
      { query: "x", driveId: "vault-2" },
      { vaultDriveId: VAULT, driveId: DRIVE },
    );
    expect("refusal" in route ? route.refusal : "").toContain(
      "Leave driveId out",
    );
  });

  it("refuses the vault named by its slug too, since only its id is checked against Settings", () => {
    const route = routeVaultCall(
      { query: "x", driveId: "team-vault" },
      { vaultDriveId: VAULT, driveId: DRIVE },
    );
    expect(route).toHaveProperty("refusal");
  });

  it("reads the vault in Settings when the call names it by its id", () => {
    expect(
      routeVaultCall(
        { query: "x", driveId: VAULT },
        { vaultDriveId: VAULT, driveId: DRIVE },
      ),
    ).toEqual({
      args: { query: "x", driveId: VAULT },
    });
  });

  it("refuses the Grant Management drive, which is not a vault, and says what to use", () => {
    const route = routeVaultCall(
      { query: "x", driveId: DRIVE },
      { vaultDriveId: VAULT, driveId: DRIVE },
    );
    const refusal = "refusal" in route ? route.refusal : "";
    expect(refusal).toContain("getDocument");
    expect(refusal).toContain("getRecentChanges");
    expect(refusal).toContain("getRecordHistory");
  });
});

describe("routeVaultCall: no vault in Settings", () => {
  it.each([null, undefined, ""])(
    "refuses a call that names no drive (%s) and says where to name one",
    (vaultDriveId) => {
      const route = routeVaultCall(
        { query: "x" },
        { vaultDriveId, driveId: DRIVE },
      );
      expect("refusal" in route ? route.refusal : "").toContain("Settings");
    },
  );

  it("reads no vault the call names either", () => {
    expect(
      routeVaultCall(
        { driveId: "vault-2" },
        { vaultDriveId: null, driveId: DRIVE },
      ),
    ).toHaveProperty("refusal");
  });
});
