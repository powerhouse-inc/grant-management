import { describe, expect, it } from "vitest";
import {
  classifyEvidenceExpiry,
  daysUntilExpiry,
  isAlwaysPrivateKind,
  isNeutralPersonalFileName,
  needsPersonalFileName,
  nextPersonalFileName,
  privacyLabelsChanged,
  privacyLabelsForKind,
  privacyLabelsForPersonal,
} from "../evidence.js";

describe("evidence helpers", () => {
  it("classifies expired, expiring within 30 days, valid and no-expiry files", () => {
    const today = "2026-12-17";
    expect(classifyEvidenceExpiry(null, today)).toBe("none");
    expect(classifyEvidenceExpiry("2026-12-16T00:00:00.000Z", today)).toBe(
      "expired",
    );
    expect(classifyEvidenceExpiry("2026-12-17T00:00:00.000Z", today)).toBe(
      "expiring_soon",
    );
    expect(classifyEvidenceExpiry("2027-01-16T00:00:00.000Z", today)).toBe(
      "expiring_soon",
    );
    expect(classifyEvidenceExpiry("2027-01-17T00:00:00.000Z", today)).toBe(
      "valid",
    );
    expect(daysUntilExpiry("2026-12-20T00:00:00.000Z", today)).toBe(3);
    expect(daysUntilExpiry("2026-12-10T00:00:00.000Z", today)).toBe(-7);
    expect(daysUntilExpiry(undefined, today)).toBeNull();
  });

  it("identifies always-private kinds", () => {
    expect(isAlwaysPrivateKind("CV")).toBe(true);
    expect(isAlwaysPrivateKind("EMPLOYMENT_FORM")).toBe(true);
    expect(isAlwaysPrivateKind("TAX_CERTIFICATE")).toBe(false);
    expect(isAlwaysPrivateKind(null)).toBe(false);
  });

  it("picks the next neutral personal-file name", () => {
    expect(nextPersonalFileName([])).toBe("Personal file 1");
    expect(nextPersonalFileName(["Tax clearance", "Annual accounts"])).toBe(
      "Personal file 1",
    );
    expect(nextPersonalFileName(["Personal file 1", "Personal file 2"])).toBe(
      "Personal file 3",
    );
    expect(nextPersonalFileName(["Personal file 1", "personal file 5"])).toBe(
      "Personal file 6",
    );
    expect(isNeutralPersonalFileName("Personal file 3")).toBe(true);
    expect(isNeutralPersonalFileName(" tax clearance ")).toBe(false);
    expect(needsPersonalFileName(true, "Linden tax clearance")).toBe(true);
    expect(needsPersonalFileName(true, "Personal file 3")).toBe(false);
    expect(needsPersonalFileName(false, "Linden tax clearance")).toBe(false);
  });

  it("numbers personal files whatever language their names are in", () => {
    const slovene = "Osebna datoteka {n}";
    expect(
      nextPersonalFileName(["Personal file 4", "Osebna datoteka 7"], slovene),
    ).toBe("Osebna datoteka 8");
    expect(isNeutralPersonalFileName("Osebna datoteka 2", slovene)).toBe(true);
    // An English name made before the language changed still counts as neutral.
    expect(isNeutralPersonalFileName("Personal file 2", slovene)).toBe(true);
    expect(isNeutralPersonalFileName("CV Ana.pdf", slovene)).toBe(false);
    expect(
      isNeutralPersonalFileName("Datoteka (1) 2", "Datoteka (1) {n}"),
    ).toBe(true);
  });

  it("forces the always-private marks when the kind becomes a CV or employment form", () => {
    expect(
      privacyLabelsForKind("CV", { confidential: false, personal: false }),
    ).toEqual({
      kind: "CV",
      confidential: true,
      personal: true,
    });
    expect(
      privacyLabelsForKind("EMPLOYMENT_FORM", {
        confidential: false,
        personal: false,
      }),
    ).toEqual({
      kind: "EMPLOYMENT_FORM",
      confidential: true,
      personal: true,
    });
    expect(
      privacyLabelsForKind("TAX_CERTIFICATE", {
        confidential: false,
        personal: false,
      }),
    ).toEqual({
      kind: "TAX_CERTIFICATE",
      confidential: false,
      personal: false,
    });
    expect(
      privacyLabelsForKind("OFFER", { confidential: true, personal: false }),
    ).toEqual({ kind: "OFFER", confidential: true, personal: false });
  });

  it("keeps a personal file confidential and reports only real label changes", () => {
    expect(privacyLabelsForPersonal(true, false)).toEqual({
      confidential: true,
      personal: true,
    });
    expect(privacyLabelsForPersonal(false, true)).toEqual({
      confidential: true,
      personal: false,
    });
    expect(privacyLabelsForPersonal(false, false)).toEqual({
      confidential: false,
      personal: false,
    });
    const saved = { kind: "OFFER", confidential: true, personal: false };
    expect(privacyLabelsChanged(saved, { ...saved })).toBe(false);
    expect(privacyLabelsChanged(saved, { ...saved, personal: true })).toBe(
      true,
    );
    expect(privacyLabelsChanged(saved, { ...saved, confidential: false })).toBe(
      true,
    );
    expect(privacyLabelsChanged(saved, { ...saved, kind: "CONTRACT" })).toBe(
      true,
    );
  });
});
