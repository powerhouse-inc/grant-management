import { describe, expect, it } from "vitest";
import * as vocabulary from "../vocabulary.js";

const lists = {
  applicationStages: vocabulary.applicationStages,
  rowStates: vocabulary.rowStates,
  conditionOutcomes: vocabulary.conditionOutcomes,
  makers: vocabulary.makers,
  aiRules: vocabulary.aiRules,
  findingStates: vocabulary.findingStates,
  callStatuses: vocabulary.callStatuses,
  sourceProblems: vocabulary.sourceProblems,
  roles: vocabulary.roles,
  requirementKinds: vocabulary.requirementKinds,
  evidenceKinds: vocabulary.evidenceKinds,
  companySizes: vocabulary.companySizes,
};

const labels = {
  ...Object.fromEntries(
    Object.entries(lists).map(([name, list]) => [
      name,
      Object.values(list).map(([label]) => label),
    ]),
  ),
  factKeys: Object.values(vocabulary.factKeys),
  sourceKinds: Object.values(vocabulary.sourceKinds),
};

describe("vocabulary", () => {
  // The words come from the strings file, so a translation that leaves one out shows as a gap.
  it.each(Object.entries(lists))(
    "says what every value of %s is",
    (_, list) => {
      for (const [label, , , description] of Object.values(list)) {
        expect(label.trim()).not.toBe("");
        expect(description.trim()).not.toBe("");
      }
    },
  );

  // A filter or a picker shows the labels, so two values with one label can't be told apart.
  it.each(Object.entries(labels))(
    "gives each value of %s its own label",
    (_, words) => {
      expect(words.every((word) => word.trim() !== "")).toBe(true);
      expect(new Set(words).size).toBe(words.length);
    },
  );
});
