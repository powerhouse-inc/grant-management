import { describe, expect, it } from "vitest";
import { fileUseOf, filesUsedBy } from "../files-used-by.js";

describe("the files an application uses", () => {
  it("counts rows, statement and judgement sources, packages and the result's letter", () => {
    const used = filesUsedBy({
      rows: [
        {
          evidenceIds: ["row-file"],
          statements: [{ sources: [{ documentId: "quoted" }, {}] }, {}],
        },
        {},
      ],
      judgements: [{ sources: [{ documentId: "judged" }] }, {}],
      packages: [{ personalFileIds: ["packed"] }, {}],
      result: { letterId: "letter" },
    });
    expect([...used].toSorted()).toEqual([
      "judged",
      "letter",
      "packed",
      "quoted",
      "row-file",
    ]);
    expect(filesUsedBy({ rows: [] }).size).toBe(0);
  });

  it("counts an application as open while its stage or a missing closing day says so", () => {
    const closedOn = "2026-06-01T00:00:00.000Z";
    expect(fileUseOf({ id: "a", stage: "ANSWERING", closedOn })).toEqual({
      applicationId: "a",
      closedOn: null,
      funded: false,
      keepFilesUntil: null,
    });
    expect(
      fileUseOf({
        id: "b",
        stage: "DECIDED",
        closedOn,
        result: { funded: true },
        keepFilesUntil: "2030-01-01T00:00:00.000Z",
      }),
    ).toEqual({
      applicationId: "b",
      closedOn,
      funded: true,
      keepFilesUntil: "2030-01-01T00:00:00.000Z",
    });
    expect(fileUseOf({ id: "c" }).closedOn).toBeNull();
  });
});
