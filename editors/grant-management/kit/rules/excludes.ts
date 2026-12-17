/**
 * What rules a call out for a company: another application to a call of the
 * same group, or a past award that a condition forbids. A condition the
 * company fails for another reason is a judgement, not an exclusion.
 */
import { testCondition } from "./test-condition.js";
import { appliesToRole } from "./types.js";
import type {
  RuleAward,
  RuleCondition,
  RuleFact,
  RuleRole,
  RuleStage,
} from "./types.js";

export type Exclusion =
  | { kind: "SAME_GROUP"; group: string; applicationId: string; callId: string }
  | { kind: "PAST_AWARD"; conditionId: string; awardIds: string[] };

/** Stages in which we have applied, or are about to. */
const APPLYING: readonly RuleStage[] = [
  "PREPARING",
  "SUBMITTED",
  "ANSWERING",
  "DECIDED",
];

export function excludes(input: {
  call: { id: string; conditions: RuleCondition[] };
  company: { facts: RuleFact[]; awards: RuleAward[] };
  /** The same company's other applications, each with the groups of its call. */
  others: {
    applicationId: string;
    callId: string;
    groups: string[];
    stage: RuleStage;
  }[];
  role?: RuleRole;
}): Exclusion[] {
  const role = input.role ?? "ALONE";
  const conditions = input.call.conditions.filter(
    (condition) => !condition.gone && appliesToRole(condition.appliesTo, role),
  );
  const groups = [
    ...new Set(
      conditions.flatMap((condition) =>
        condition.group ? [condition.group] : [],
      ),
    ),
  ];
  const found: Exclusion[] = [];

  for (const other of input.others) {
    if (other.callId === input.call.id || !APPLYING.includes(other.stage))
      continue;
    for (const group of groups) {
      if (other.groups.includes(group)) {
        found.push({
          kind: "SAME_GROUP",
          group,
          applicationId: other.applicationId,
          callId: other.callId,
        });
      }
    }
  }

  for (const condition of conditions) {
    if (condition.test?.fact !== "EARLIER_AWARD") continue;
    const result = testCondition(condition, input.company);
    if (result?.outcome === "NOT_MET") {
      found.push({
        kind: "PAST_AWARD",
        conditionId: condition.id,
        awardIds: result.awardIds,
      });
    }
  }
  return found;
}
