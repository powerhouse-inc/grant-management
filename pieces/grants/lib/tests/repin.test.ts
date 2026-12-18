import { describe, expect, it } from "vitest";
import { outdatedWorkflows, PIECES, repinActions } from "../workflows.js";

const AT = "2026-12-18T10:00:00.000Z";
const step = (id: string, pieceName: string, pieceVersion: string) => ({
  id,
  pieceName,
  pieceVersion,
});

describe("moving workflows onto the grants piece the server holds", () => {
  it("updates every old grants step and publishes again", () => {
    const steps = [
      step("a", PIECES.grants, "0.0.1"),
      step("b", PIECES.core, "0.0.1"),
      step("c", PIECES.grants, "0.0.2"),
    ];
    expect(repinActions({ steps, published: { steps } }, "0.0.2", AT)).toEqual([
      { type: "UPDATE_STEP", input: { id: "a", pieceVersion: "0.0.2" } },
      { type: "PUBLISH_WORKFLOW", input: { publishedAt: AT } },
    ]);
  });

  it("does nothing when every step already names the version", () => {
    const steps = [step("a", PIECES.grants, "0.0.2")];
    expect(repinActions({ steps, published: { steps } }, "0.0.2", AT)).toEqual(
      [],
    );
    expect(repinActions({}, "0.0.2", AT)).toEqual([]);
  });

  it("publishes again when only the published snapshot is old", () => {
    expect(
      repinActions(
        {
          steps: [step("a", PIECES.grants, "0.0.2")],
          published: { steps: [step("a", PIECES.grants, "0.0.1")] },
        },
        "0.0.2",
        AT,
      ),
    ).toEqual([{ type: "PUBLISH_WORKFLOW", input: { publishedAt: AT } }]);
  });

  it("leaves an unpublished draft unpublished", () => {
    expect(
      repinActions(
        { steps: [step("a", PIECES.grants, "0.0.1")], published: null },
        "0.0.2",
        AT,
      ),
    ).toEqual([
      { type: "UPDATE_STEP", input: { id: "a", pieceVersion: "0.0.2" } },
    ]);
  });
});

describe("finding workflows that run another version", () => {
  const on = (name: string, version: string, status = "ENABLED") => ({
    name,
    status,
    steps: [{ pieceName: PIECES.grants, pieceVersion: "0.0.9" }],
    published: {
      steps: [
        { pieceName: PIECES.core, pieceVersion: "6.3.0" },
        { pieceName: PIECES.grants, pieceVersion: version },
      ],
    },
  });

  it("names the switched-on ones whose published grants steps pin another version", () => {
    expect(
      outdatedWorkflows(
        [
          on("Grants: draft", "0.0.1"),
          on("Grants: review", "0.0.2"),
          on("Grants: watch", "0.0.0"),
          on("Grants: remind", "0.0.1", "DISABLED"),
        ],
        "0.0.2",
      ),
    ).toEqual({
      names: ["Grants: draft", "Grants: watch"],
      pinned: ["0.0.0", "0.0.1"],
    });
  });

  it("reads the draft when nothing is published, and finds nothing when all match", () => {
    expect(
      outdatedWorkflows(
        [
          {
            name: "Grants: draft",
            status: "ENABLED",
            steps: [{ pieceName: PIECES.grants, pieceVersion: "0.0.1" }],
          },
        ],
        "0.0.2",
      ).names,
    ).toEqual(["Grants: draft"]);
    expect(outdatedWorkflows([on("Grants: draft", "0.0.2")], "0.0.2")).toEqual({
      names: [],
      pinned: [],
    });
  });
});
