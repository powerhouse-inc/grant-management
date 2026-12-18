import { describe, expect, it } from "vitest";
import { asNode, DRIVE_TREE_QUERY, serverDriveFrom } from "./server-drive.js";

describe("asNode", () => {
  it("reads a drive node and drops malformed ones", () => {
    expect(
      asNode({
        id: "n1",
        name: "Grant Settings",
        kind: "file",
        parentFolder: "f1",
        documentType: "grant-management/settings",
        extra: true,
      }),
    ).toEqual({
      id: "n1",
      name: "Grant Settings",
      kind: "file",
      parentFolder: "f1",
      documentType: "grant-management/settings",
    });
    expect(asNode({ id: "n1", name: "x", kind: "file" })).toEqual({
      id: "n1",
      name: "x",
      kind: "file",
      parentFolder: null,
    });
    expect(asNode(null)).toBeUndefined();
    expect(asNode({ id: "x", name: "x" })).toBeUndefined();
  });
});

describe("serverDriveFrom", () => {
  it("reads the tree and icon from a good answer", () => {
    expect(DRIVE_TREE_QUERY).toContain("document(idOrSlug: $id)");
    expect(
      serverDriveFrom(200, {
        data: {
          document: {
            document: {
              state: {
                global: {
                  nodes: [
                    { id: "f1", name: "Companies", kind: "folder" },
                    { bad: true },
                  ],
                  icon: "data:image/svg+xml,abc",
                },
              },
            },
          },
        },
      }),
    ).toEqual({
      drive: {
        nodes: [
          { id: "f1", name: "Companies", kind: "folder", parentFolder: null },
        ],
        icon: "data:image/svg+xml,abc",
      },
    });
  });

  it("reads an absent icon as null", () => {
    const result = serverDriveFrom(200, {
      data: { document: { document: { state: { global: { nodes: [] } } } } },
    });
    expect("drive" in result && result.drive.icon).toBeNull();
  });

  it("reports the server's error", () => {
    const refused = serverDriveFrom(401, null);
    expect("problem" in refused && refused.problem.length > 0).toBe(true);
    expect(
      serverDriveFrom(200, { errors: [{ message: "No access" }] }),
    ).toEqual({
      problem: "No access",
    });
  });

  it("reports a missing tree", () => {
    const missing = serverDriveFrom(200, { data: {} });
    expect("problem" in missing && missing.problem.length > 0).toBe(true);
  });
});
