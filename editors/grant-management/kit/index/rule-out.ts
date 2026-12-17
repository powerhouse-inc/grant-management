/**
 * Why a company can't apply to a call: a condition it fails, another call of
 * the same group it already applies to, or a past award. The index asks this
 * for every call and every company, so a list can leave the call out or say
 * why.
 *
 * The index doesn't know the role yet, so it judges as if we applied alone.
 * A condition only for partners rules nothing out here.
 */
import { excludes } from "../rules/excludes.js";
import { testCondition } from "../rules/test-condition.js";
import { appliesToRole } from "../rules/types.js";
import type {
  RuleAward,
  RuleCondition,
  RuleFact,
  RuleRole,
  RuleStage,
} from "../rules/types.js";

export type RuledOutKind = "FAILED_CONDITION" | "SAME_GROUP" | "PAST_AWARD";

export type RuledOut = {
  kind: RuledOutKind;
  /** Tells two reasons of one kind apart: a condition, or a group and an application. */
  ref: string;
  conditionId: string | null;
  conditionNumber: string | null;
  group: string | null;
  otherCallId: string | null;
  otherApplicationId: string | null;
  awardIds: string[];
  factIds: string[];
};

export type OtherApplication = {
  applicationId: string;
  callId: string;
  groups: string[];
  stage: RuleStage;
};

export function ruledOut(input: {
  call: { id: string; conditions: RuleCondition[] };
  company: { facts: RuleFact[]; awards: RuleAward[] };
  others: OtherApplication[];
  role?: RuleRole;
}): RuledOut[] {
  const role = input.role ?? "ALONE";
  const numbers = new Map(
    input.call.conditions.map((condition) => [condition.id, condition.number]),
  );
  const found: RuledOut[] = [];

  for (const condition of input.call.conditions) {
    if (condition.gone || !appliesToRole(condition.appliesTo, role)) continue;
    // A past award is an exclusion, and `excludes` reports it below.
    if (condition.test == null || condition.test.fact === "EARLIER_AWARD")
      continue;
    const result = testCondition(condition, input.company);
    if (result?.outcome !== "NOT_MET") continue;
    found.push({
      kind: "FAILED_CONDITION",
      ref: condition.id,
      conditionId: condition.id,
      conditionNumber: condition.number,
      group: null,
      otherCallId: null,
      otherApplicationId: null,
      awardIds: [],
      factIds: result.factIds,
    });
  }

  for (const exclusion of excludes({ ...input, role })) {
    if (exclusion.kind === "SAME_GROUP") {
      found.push({
        kind: "SAME_GROUP",
        ref: `${exclusion.group}:${exclusion.applicationId}`,
        conditionId: null,
        conditionNumber: null,
        group: exclusion.group,
        otherCallId: exclusion.callId,
        otherApplicationId: exclusion.applicationId,
        awardIds: [],
        factIds: [],
      });
    } else {
      found.push({
        kind: "PAST_AWARD",
        ref: exclusion.conditionId,
        conditionId: exclusion.conditionId,
        conditionNumber: numbers.get(exclusion.conditionId) ?? null,
        group: null,
        otherCallId: null,
        otherApplicationId: null,
        awardIds: exclusion.awardIds,
        factIds: [],
      });
    }
  }
  return found;
}
