import { describe, expect, it } from "vitest";
import {
  fill,
  formatAmount,
  momentInZone,
  parseAmount,
  safeFileName,
  slug,
} from "../text.js";

describe("fill", () => {
  it("puts values into a sentence", () => {
    expect(fill("{count} of {total} done", { count: 2, total: 5 })).toBe(
      "2 of 5 done",
    );
  });

  it("leaves a placeholder it has no value for", () => {
    expect(fill("Due {day}", {})).toBe("Due {day}");
  });

  it("never reads a value from the prototype", () => {
    expect(fill("{toString}", {})).toBe("{toString}");
  });
});

describe("parseAmount", () => {
  it("reads the ways people write an amount", () => {
    expect(parseAmount("12500")).toBe(12500);
    expect(parseAmount("12 500,50")).toBe(12500.5);
    expect(parseAmount("12.500,50")).toBe(12500.5);
    expect(parseAmount("12,500.50")).toBe(12500.5);
    expect(parseAmount("0,5")).toBe(0.5);
    expect(parseAmount("7.25")).toBe(7.25);
  });

  it("reads a lone separator before three digits as thousands", () => {
    expect(parseAmount("12,500")).toBe(12500);
    expect(parseAmount("12.500")).toBe(12500);
    expect(parseAmount("1.250.000")).toBe(1250000);
  });

  it("refuses what isn't an amount", () => {
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-5")).toBeNull();
    expect(parseAmount("12,5000")).toBeNull();
    expect(parseAmount("12.")).toBeNull();
    expect(parseAmount("€100")).toBeNull();
  });
});

describe("formatAmount", () => {
  it("writes cents only when there are some", () => {
    expect(formatAmount(12500, "EUR")).toBe("€12,500");
    expect(formatAmount(12500.5, "EUR")).toBe("€12,500.50");
  });

  it("falls back to euros when the call names no currency", () => {
    expect(formatAmount(10, null)).toBe("€10");
    expect(formatAmount(10)).toBe("€10");
  });

  it("writes a code the runtime doesn't know as the call gave it", () => {
    expect(formatAmount(10, "not a code")).toBe("10 NOT A CODE");
  });
});

describe("momentInZone", () => {
  it("turns a day and a time where the funder is into a moment", () => {
    // Brussels is two hours ahead of UTC in summer and one in winter.
    expect(momentInZone("2026-07-01", "17:00", "Europe/Brussels")).toBe(
      "2026-07-01T15:00:00.000Z",
    );
    expect(momentInZone("2026-12-01", "17:00", "Europe/Brussels")).toBe(
      "2026-12-01T16:00:00.000Z",
    );
    expect(momentInZone("2026-12-01", "00:00", "UTC")).toBe(
      "2026-12-01T00:00:00.000Z",
    );
  });

  it("is null for a day, a time or a zone it can't read", () => {
    expect(momentInZone("1 Dec 2026", "17:00", "UTC")).toBeNull();
    expect(momentInZone("2026-12-01", "5pm", "UTC")).toBeNull();
    expect(momentInZone("2026-12-01", "24:00", "UTC")).toBeNull();
    expect(momentInZone("2026-13-41", "10:00", "UTC")).toBeNull();
    expect(momentInZone("2026-12-01", "17:00", "Nowhere/Town")).toBeNull();
  });
});

describe("slug and safeFileName", () => {
  it("makes a short name that is safe in a path", () => {
    expect(slug("2.1 Čas & denar!")).toBe("2.1-cas-denar");
    expect(slug("../..")).toBe("");
    expect(slug("a".repeat(60), 10)).toBe("aaaaaaaaaa");
  });

  it("drops folders and characters a file name can't have", () => {
    expect(safeFileName("../../etc/passwd", "file-1")).toBe("passwd");
    expect(safeFileName("C:\\Users\\me\\offer?.pdf", "file-1")).toBe(
      "offer.pdf",
    );
    expect(safeFileName("tab\there.txt", "file-1")).toBe("tabhere.txt");
  });

  it("uses the fallback when nothing is left", () => {
    expect(safeFileName("", "file-1")).toBe("file-1");
    expect(safeFileName("..", "file-1")).toBe("file-1");
    expect(safeFileName("???", "file-1")).toBe("file-1");
  });
});
