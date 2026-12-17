/**
 * What rules this call out for the company we would apply as. The rule is
 * `excludes`. It needs the groups of the other calls we apply to, and those
 * calls live on the server, so the groups come from what the server's
 * index already found for this call and company.
 */
import { excludes } from "../../kit/rules/excludes.js";
import type { RuleStage } from "../../kit/rules/types.js";
import { strings } from "../../ui/strings.js";
import type { GrantsRuledOut } from "../grants-types.js";
import { fill } from "./text.js";
import type { CallState, Role } from "./types.js";

type Company = {
  facts: {
    id: string;
    key: string;
    value: string;
    year?: number | null;
    confirmedBy?: string | null;
  }[];
  awards: { id: string; programme: string; project: string }[];
};

export type ShownExclusion = {
  key: string;
  kind: "SAME_GROUP" | "PAST_AWARD";
  /** One plain sentence. */
  text: string;
  /** The other application of the same group, to open it. */
  applicationId: string | null;
  /** The condition that forbids a past award. */
  conditionId: string | null;
};

export function exclusionsFor(input: {
  callId: string;
  call: Pick<CallState, "conditions">;
  company: Company;
  role: Role;
  /** What the index found for this call, for every company of the drive. */
  ruledOut: readonly GrantsRuledOut[];
  companyId: string;
  /** The stage of an application in this drive, when the browser has it. */
  stageOf: (applicationId: string) => RuleStage | undefined;
}): ShownExclusion[] {
  const others = input.ruledOut
    .filter(
      (row) =>
        row.kind === "SAME_GROUP" &&
        row.companyId === input.companyId &&
        row.group !== null &&
        row.otherApplicationId !== null &&
        row.otherCallId !== null,
    )
    .map((row) => ({
      applicationId: row.otherApplicationId as string,
      callId: row.otherCallId as string,
      groups: [row.group as string],
      // The index listed it because we apply there. The browser's copy is newer when it has one.
      stage: input.stageOf(row.otherApplicationId as string) ?? "PREPARING",
    }));

  const found = excludes({
    call: { id: input.callId, conditions: input.call.conditions },
    company: input.company,
    others,
    role: input.role,
  });

  return found.map((exclusion) => {
    if (exclusion.kind === "SAME_GROUP") {
      return {
        key: `group:${exclusion.group}:${exclusion.applicationId}`,
        kind: "SAME_GROUP",
        text: fill(strings.call.excludedSameGroup, { group: exclusion.group }),
        applicationId: exclusion.applicationId,
        conditionId: null,
      };
    }
    const condition = input.call.conditions.find(
      (each) => each.id === exclusion.conditionId,
    );
    const awards = input.company.awards
      .filter((award) => exclusion.awardIds.includes(award.id))
      .map((award) => `${award.programme} (${award.project})`);
    return {
      key: `award:${exclusion.conditionId}`,
      kind: "PAST_AWARD",
      text: fill(
        awards.length > 0
          ? strings.call.excludedPastAward
          : strings.call.excludedNoAward,
        { number: condition?.number ?? "", awards: awards.join(", ") },
      ),
      applicationId: null,
      conditionId: exclusion.conditionId,
    };
  });
}
