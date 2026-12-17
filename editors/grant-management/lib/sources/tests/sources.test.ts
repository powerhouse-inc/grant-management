import { describe, expect, it } from "vitest";
import {
  SOURCE_PRESETS,
  isWebAddress,
  presetOf,
  presetsNotAdded,
  sourceDraftProblem,
} from "../presets.js";
import {
  editsNotShown,
  sortSources,
  sourceStatus,
  withEdits,
} from "../status.js";
import type { SourceRow } from "../status.js";

const NOW = Date.parse("2026-12-17T08:00:00.000Z");

function row(values: Partial<SourceRow>): SourceRow {
  return {
    id: "s1",
    title: "Northern Craft Fund",
    url: "https://fund.example/calls",
    reader: "WEB_PAGE",
    gives: "CALLS",
    active: true,
    lastCheckAt: "2026-12-17T05:00:00.000Z",
    lastGoodAt: "2026-12-17T05:00:00.000Z",
    lastGoodCount: 12,
    problem: null,
    ...values,
  };
}

describe("source presets", () => {
  it("offers every public source, each with what reads it", () => {
    expect(SOURCE_PRESETS.map((preset) => preset.id)).toEqual([
      "EU_PORTAL",
      "NLNET",
      "ARIS",
      "INNOSUISSE_CALLS",
      "INNOSUISSE_START_UP",
      "MOZILLA",
      "HORIZON_WINNERS",
    ]);
    for (const preset of SOURCE_PRESETS) {
      expect(
        sourceDraftProblem({
          title: preset.title,
          url: preset.url ?? "",
          reader: preset.reader,
          gives: preset.gives,
        }),
      ).toBeNull();
    }
  });

  it("adds Mozilla by hand, because nothing can read it", () => {
    const mozilla = SOURCE_PRESETS.find((preset) => preset.id === "MOZILLA");
    expect(mozilla?.reader).toBeNull();
    expect(mozilla?.url).toBeNull();
  });

  it("tells a web address from other text", () => {
    expect(isWebAddress("https://fund.example/calls")).toBe(true);
    expect(isWebAddress(" http://fund.example ")).toBe(true);
    expect(isWebAddress("fund.example/calls")).toBe(false);
    expect(isWebAddress("ftp://fund.example")).toBe(false);
    expect(isWebAddress("https://localhost")).toBe(false);
    expect(isWebAddress("javascript:alert(1)")).toBe(false);
  });

  it("says what stops a source from being saved", () => {
    const good = {
      title: "Northern Craft Fund",
      url: "https://fund.example/calls",
      reader: "WEB_PAGE" as const,
      gives: "CALLS" as const,
    };
    expect(sourceDraftProblem(good)).toBeNull();
    expect(sourceDraftProblem({ ...good, title: "  " })).toBe("TITLE_MISSING");
    expect(sourceDraftProblem({ ...good, url: "fund.example" })).toBe(
      "URL_INVALID",
    );
    expect(sourceDraftProblem({ ...good, url: "" })).toBe("URL_MISSING");
    expect(sourceDraftProblem({ ...good, gives: "WINNERS" })).toBe(
      "READER_GIVES_OTHER",
    );
    expect(sourceDraftProblem({ ...good, reader: "CORDIS" })).toBe(
      "READER_GIVES_OTHER",
    );
    // A source added by hand needs no address, and gives calls only: winners
    // are read by the CORDIS reader, so nothing would read them.
    expect(
      sourceDraftProblem({
        title: "Mozilla",
        url: "",
        reader: null,
        gives: "WINNERS",
      }),
    ).toBe("WINNERS_NEED_READER");
    expect(
      sourceDraftProblem({
        title: "Mozilla",
        url: "",
        reader: null,
        gives: "CALLS",
      }),
    ).toBeNull();
  });

  it("stops offering a preset once a source has its address or its title", () => {
    const left = presetsNotAdded(SOURCE_PRESETS, [
      { title: "Anything", url: "http://NLnet.nl/propose" },
      { title: " mozilla ", url: null },
    ]);
    expect(left.map((preset) => preset.id)).not.toContain("NLNET");
    expect(left.map((preset) => preset.id)).not.toContain("MOZILLA");
    expect(left).toHaveLength(SOURCE_PRESETS.length - 2);
  });

  it("finds the preset a listed source is, so its trap stays in view", () => {
    expect(
      presetOf({ title: "My name for it", url: "https://nlnet.nl/propose/" })
        ?.id,
    ).toBe("NLNET");
    expect(presetOf({ title: "Mozilla", url: null })?.id).toBe("MOZILLA");
    // A person may give Mozilla an address later. It is still Mozilla.
    expect(
      presetOf({ title: "Mozilla", url: "https://grants.example/mozilla" })?.id,
    ).toBe("MOZILLA");
    expect(
      presetOf({ title: "Northern Craft Fund", url: "https://fund.example" }),
    ).toBeUndefined();
  });
});

describe("source status", () => {
  it("shows a source that works with its last check and count", () => {
    expect(sourceStatus(row({}), NOW)).toEqual({
      kind: "WORKING",
      lastCheckAt: "2026-12-17T05:00:00.000Z",
      count: 12,
    });
  });

  it("shows a failing source with the last time it worked", () => {
    expect(
      sourceStatus(
        row({
          problem: "UNREACHABLE",
          lastCheckAt: "2026-12-17T05:00:00.000Z",
          lastGoodAt: "2026-12-10T05:00:00.000Z",
          lastGoodCount: 9,
        }),
        NOW,
      ),
    ).toEqual({
      kind: "FAILED",
      problem: "UNREACHABLE",
      lastGoodAt: "2026-12-10T05:00:00.000Z",
      lastGoodCount: 9,
      neverWorked: false,
    });
  });

  it("shows an empty source as failed, never as no new calls", () => {
    const recorded = sourceStatus(
      row({ problem: "EMPTY", lastGoodAt: null, lastGoodCount: null }),
      NOW,
    );
    expect(recorded).toMatchObject({
      kind: "FAILED",
      problem: "EMPTY",
      neverWorked: true,
    });
    // A clean check that found nothing is not a failure, and not good news:
    // it says it found nothing.
    const unrecorded = sourceStatus(row({ lastGoodCount: 0 }), NOW);
    expect(unrecorded).toEqual({
      kind: "FOUND_NOTHING",
      lastCheckAt: row({}).lastCheckAt,
    });
  });

  it("keeps a problem it has no words for as a failure", () => {
    expect(sourceStatus(row({ problem: "SOMETHING_NEW" }), NOW)).toMatchObject({
      kind: "FAILED",
      problem: null,
    });
  });

  it("tells off, by hand, not checked and late apart", () => {
    expect(sourceStatus(row({ active: false, problem: "EMPTY" }), NOW)).toEqual(
      { kind: "OFF" },
    );
    expect(sourceStatus(row({ reader: null, lastCheckAt: null }), NOW)).toEqual(
      { kind: "BY_HAND" },
    );
    expect(
      sourceStatus(
        row({ lastCheckAt: null, lastGoodAt: null, lastGoodCount: null }),
        NOW,
      ),
    ).toEqual({ kind: "NOT_CHECKED" });
    // Exactly 26 hours is still in time. A minute more is late.
    expect(
      sourceStatus(row({ lastCheckAt: "2026-12-16T06:00:00.000Z" }), NOW).kind,
    ).toBe("WORKING");
    expect(
      sourceStatus(row({ lastCheckAt: "2026-12-16T05:59:00.000Z" }), NOW).kind,
    ).toBe("LATE");
  });

  it("lists failed sources first, then late ones, and off ones last", () => {
    const sorted = sortSources(
      [
        row({ id: "off", title: "A", active: false }),
        row({ id: "ok-b", title: "b" }),
        row({ id: "ok-a", title: "A" }),
        row({ id: "late", title: "Z", lastCheckAt: "2026-12-01T05:00:00Z" }),
        row({ id: "failed", title: "Z", problem: "REFUSED" }),
      ],
      NOW,
    );
    expect(sorted.map((each) => each.id)).toEqual([
      "failed",
      "late",
      "ok-a",
      "ok-b",
      "off",
    ]);
  });
});

describe("a person's own writes to sources", () => {
  it("lays a write over the list until the index shows it", () => {
    const rows = [row({ id: "s1", active: true })];
    const edits = [{ id: "s1", active: false }];
    expect(withEdits(rows, edits)[0].active).toBe(false);
    expect(editsNotShown(rows, edits)).toEqual(edits);
    expect(editsNotShown([row({ id: "s1", active: false })], edits)).toEqual(
      [],
    );
  });

  it("shows a source just added before the index knows it", () => {
    const added = {
      id: "new",
      title: "NLnet",
      url: "https://nlnet.nl/propose/",
      reader: "WEB_PAGE" as const,
      gives: "CALLS" as const,
      active: true,
    };
    const merged = withEdits([row({})], [added]);
    expect(merged).toHaveLength(2);
    expect(merged[1]).toMatchObject({
      id: "new",
      title: "NLnet",
      lastCheckAt: null,
      problem: null,
    });
    expect(editsNotShown([row({})], [added])).toEqual([added]);
    expect(
      editsNotShown(
        [row({}), row({ ...added, lastCheckAt: null, lastGoodAt: null })],
        [added],
      ),
    ).toEqual([]);
  });

  it("applies two writes to one source in the order they were made", () => {
    const merged = withEdits(
      [row({})],
      [
        { id: "s1", title: "First" },
        { id: "s1", title: "Second", active: false },
      ],
    );
    expect(merged[0]).toMatchObject({ title: "Second", active: false });
  });
});
