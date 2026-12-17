import { it, expect } from "vitest";
import { toCheckFindings } from "../finding-id.js";

it("keeps the original screen ids for repeated, accented and application-wide findings", () => {
  const row = { check: "text", rowId: "answer", text: "č š ž", blocks: false };
  const all = { ...row, rowId: null, text: "Missing" };
  expect(toCheckFindings([row, all, row]).map((item) => item.id)).toEqual([
    "code-text-answer-f10f98fd",
    "code-text-all-3d94d6a7",
    "code-text-answer-f10f98fd-2",
  ]);
});
