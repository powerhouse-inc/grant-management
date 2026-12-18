/**
 * A deadline in the words the deadline display takes. The rule is
 * `deadline` in `kit/rules`: this only turns its answer into text.
 */
import { deadline } from "../../kit/rules/index.js";
import type { RuleCutOff } from "../../kit/rules/index.js";
import type { DeadlineInfo } from "../../ui/components.js";
import { formatDay, viewerZone } from "../dates.js";

/** `ourZone` is where the viewer is, unless a caller names another zone. */
export function deadlineInfo(
  cutOff: RuleCutOff | null | undefined,
  now: string,
  ourZone: string = viewerZone(),
): DeadlineInfo {
  const due = deadline(cutOff, { now, ourZone });
  if (due.kind === "NONE") return { kind: "no_deadline" };
  if (!due.timeGiven) {
    return {
      kind: "no_time",
      dateOnly: formatDay(due.funder.day),
      funderZone: due.funder.zone,
      ourZone: due.ours.zone,
      daysLeft: due.daysLeft,
    };
  }
  return {
    kind: "dated",
    funderTime: `${formatDay(due.funder.day)}, ${due.funder.time ?? ""} (${due.funder.zone})`,
    ourTime: `${formatDay(due.ours.day)}, ${due.ours.time ?? ""} (${due.ours.zone})`,
    daysLeft: due.daysLeft,
  };
}

/** True once the deadline has passed, by the rule that also marks an application missed. */
export function deadlinePassed(
  cutOff: RuleCutOff | null | undefined,
  now: string,
): boolean {
  const due = deadline(cutOff, { now });
  return due.kind === "DATED" && due.passed;
}
