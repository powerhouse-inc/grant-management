import { describe, expect, it } from "vitest";
import {
  FOLDER_NAMES,
  SINGLETONS,
  planDriveSetup,
  topFolderId,
  type NodeLike,
} from "./drive-plan.js";

const folder = (
  name: string,
  parentFolder: string | null = null,
): NodeLike => ({
  id: `f-${name}-${parentFolder ?? "root"}`,
  name,
  kind: "folder",
  parentFolder,
});
const file = (
  documentType: string,
  parentFolder: string | null = null,
): NodeLike => ({
  id: `d-${documentType}-${Math.random()}`,
  name: "x",
  kind: "file",
  documentType,
  parentFolder,
});

describe("planDriveSetup", () => {
  it("asks for every singleton on an empty drive", () => {
    const plan = planDriveSetup([]);
    expect(plan.folders).toEqual([...FOLDER_NAMES]);
    expect(plan.singletons.map((s) => s.documentType)).toEqual(
      SINGLETONS.map((s) => s.documentType),
    );
  });

  it("asks for nothing on a complete drive", () => {
    const nodes = [
      ...FOLDER_NAMES.map((n) => folder(n)),
      ...SINGLETONS.map((s) => file(s.documentType)),
    ];
    expect(planDriveSetup(nodes)).toEqual({ folders: [], singletons: [] });
  });

  it("asks only for what is missing", () => {
    expect(planDriveSetup([file("grant-management/settings")])).toEqual({
      folders: [],
      singletons: [],
    });
    expect(planDriveSetup([file("grant-management/company")])).toEqual({
      folders: [],
      singletons: SINGLETONS.map((s) => s),
    });
  });

  it("matches folders ignoring case and spaces", () => {
    const custom: NodeLike[] = [
      { id: "1", name: "  Leads ", kind: "FOLDER", parentFolder: null },
    ];
    expect(planDriveSetup(custom).folders).not.toContain("  Leads ");
  });

  it("leaves company folders to the company dialog", () => {
    const nested = planDriveSetup([folder("Companies", "other")]);
    expect(nested.folders).toEqual([]);
  });

  it("finds a singleton wherever it sits", () => {
    const plan = planDriveSetup([
      file("grant-management/settings", "somewhere"),
    ]);
    expect(plan.singletons.map((s) => s.documentType)).not.toContain(
      "grant-management/settings",
    );
  });

  it("does not take a file for a folder", () => {
    const f: NodeLike = {
      id: "1",
      name: "Companies",
      kind: "file",
      documentType: "x",
    };
    const plan = planDriveSetup([f]);
    expect(plan.folders).toEqual([]);
    expect(plan.singletons).toHaveLength(1);
  });
});

describe("topFolderId", () => {
  const nodes = [
    { id: "f1", name: " leads ", kind: "folder", parentFolder: null },
    { id: "f2", name: "Leads", kind: "folder", parentFolder: "f1" },
  ];
  it("finds a top-level folder by name in any letter case", () => {
    expect(topFolderId(nodes, "Leads")).toBe("f1");
  });
  it("is undefined when the folder is missing", () => {
    expect(topFolderId(nodes, "Decisions")).toBeUndefined();
  });
});
