import { describe, expect, it } from "vitest";
import { NOTHING_BLOCKS } from "../../call/requests.js";
import type { GrantsNowItem } from "../../grants-types.js";
import { lastScan, nothingFits, scanText } from "../scan.js";
import type { ScanSource } from "../scan.js";

const AT = "2026-12-18T06:04:00.000Z";
const source = (id: string, more: Partial<ScanSource> = {}): ScanSource => ({
  id,
  active: true,
  reader: "HARBOUR_LIST",
  gives: "CALLS",
  lastCheckAt: AT,
  lastGoodCount: 10,
  problem: null,
  ...more,
});

describe("the last scan", () => {
  it("counts what the watched sources listed and the calls new in the day up to it", () => {
    const scan = lastScan(
      [
        source("s1"),
        source("s2", {
          lastCheckAt: "2026-12-18T06:01:00.000Z",
          lastGoodCount: 4,
        }),
        // Failed: its old count isn't what it listed today.
        source("s3", { problem: { kind: "UNREACHABLE" }, lastGoodCount: 30 }),
        // Not read by the morning.
        source("s4", {
          active: false,
          lastCheckAt: "2026-12-18T09:00:00.000Z",
        }),
        source("s5", { reader: null }),
        source("s6", { gives: "RESULTS" }),
        source("s7", { lastCheckAt: null, lastGoodCount: null }),
      ],
      [
        { sourceId: "s1", createdAt: "2026-12-18T06:02:00.000Z" },
        { sourceId: "s2", createdAt: "2026-12-17T07:00:00.000Z" },
        // A day or more before, after the scan, another source, by hand.
        { sourceId: "s1", createdAt: "2026-12-17T06:04:00.000Z" },
        { sourceId: "s1", createdAt: "2026-12-18T08:00:00.000Z" },
        { sourceId: "s4", createdAt: "2026-12-18T06:00:00.000Z" },
        { sourceId: null, createdAt: "2026-12-18T06:00:00.000Z" },
      ],
    );
    expect(scan).toStrictEqual({ at: AT, sources: 4, listed: 14, found: 2 });
  });

  it("is null before any watched source was read", () => {
    expect(lastScan([source("s1", { lastCheckAt: null })], [])).toBeNull();
    expect(lastScan([], [])).toBeNull();
  });
});

describe("whether Now may say nothing fits", () => {
  const scan = { at: AT, sources: 1, listed: 3, found: 0 };
  const base = {
    suggesting: true,
    scan,
    items: [] as GrantsNowItem[],
    blocking: NOTHING_BLOCKS,
    stopped: 0,
  };
  const item = (kind: string, text: string | null = null) =>
    ({ kind, text }) as GrantsNowItem;

  it("says so when suggestions are on, a scan ran and none waits", () => {
    expect(nothingFits(base)).toBe(true);
    expect(nothingFits({ ...base, items: [item("DEADLINE")] })).toBe(true);
    expect(
      nothingFits({ ...base, items: [item("DECISION_OVERDUE", null)] }),
    ).toBe(true);
  });

  it("doesn't while a suggestion waits, even a late one", () => {
    expect(nothingFits({ ...base, items: [item("SUGGESTION", "Fits")] })).toBe(
      false,
    );
    expect(
      nothingFits({ ...base, items: [item("DECISION_OVERDUE", "Fits")] }),
    ).toBe(false);
  });

  it("doesn't when it couldn't know: off, never scanned, or the jobs stopped", () => {
    expect(nothingFits({ ...base, suggesting: false })).toBe(false);
    expect(nothingFits({ ...base, scan: null })).toBe(false);
    expect(nothingFits({ ...base, stopped: 1 })).toBe(false);
    expect(
      nothingFits({ ...base, blocking: { ...NOTHING_BLOCKS, runtime: "OFF" } }),
    ).toBe(false);
    expect(
      nothingFits({
        ...base,
        blocking: { ...NOTHING_BLOCKS, items: [item("AI_NOT_WORKING")] },
      }),
    ).toBe(false);
    expect(
      nothingFits({
        ...base,
        blocking: {
          ...NOTHING_BLOCKS,
          problems: [
            {
              kind: "RUNS_FAILING",
              workflows: ["Grants: morning"],
              detail: null,
            },
          ],
        },
      }),
    ).toBe(false);
  });
});

describe("the last scan in words", () => {
  it("says when, what the sources listed and how many were new", () => {
    expect(scanText({ at: AT, sources: 3, listed: 42, found: 2 })).toBe(
      "Last scan 18 Dec 2026, 07:04: 3 watched sources listed 42 calls, 2 new.",
    );
    expect(scanText({ at: AT, sources: 1, listed: 1, found: 0 })).toBe(
      "Last scan 18 Dec 2026, 07:04: the watched source listed 1 call, 0 new.",
    );
  });
});
