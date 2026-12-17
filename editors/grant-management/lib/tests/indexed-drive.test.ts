import { describe, expect, it } from "vitest";
import { CALLS_DRIVE_SLUG as filesSlug } from "../../../../processors/grants-files/factory.js";
import { CALLS_DRIVE_SLUG as indexSlug } from "../../../../processors/grants-index/factory.js";
import { CALLS_DRIVE_SLUG as subgraphSlug } from "../../../../subgraphs/grants/host.js";
import { INDEXED_DRIVE_SLUG, isIndexedDrive } from "../indexed-drive.js";

describe("the drive the server works for", () => {
  it("is the one the processors and the subgraph name", () => {
    expect(INDEXED_DRIVE_SLUG).toBe(indexSlug);
    expect(INDEXED_DRIVE_SLUG).toBe(filesSlug);
    expect(INDEXED_DRIVE_SLUG).toBe(subgraphSlug);
  });

  it("tells another drive apart, and waits while the slug is unknown", () => {
    expect(isIndexedDrive("grant-management")).toBe(true);
    expect(isIndexedDrive("acme-grants")).toBe(false);
    expect(isIndexedDrive(undefined)).toBe(true);
    expect(isIndexedDrive(null)).toBe(true);
  });
});
