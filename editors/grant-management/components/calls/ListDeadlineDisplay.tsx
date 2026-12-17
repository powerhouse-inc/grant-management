import { Clock3 } from "lucide-react";
import {
  sharedDeadlineTime,
  type ListDeadline,
} from "../../lib/calls/deadline-info.js";
import { daysText } from "../../lib/now/wording.js";
import { DeadlineDisplay } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

export function ListDeadlineDisplay({ deadline }: { deadline: ListDeadline }) {
  const shared = sharedDeadlineTime(deadline);
  if (!shared) return <DeadlineDisplay deadline={deadline} compact />;

  const days = deadline.daysLeft;
  return (
    <div className="gm-deadline gm-deadline-compact">
      <div className="gm-deadline-times">
        <span>
          {shared}
          {deadline.kind === "no_time" && (
            <em> · {strings.common.timeNotGiven}</em>
          )}
        </span>
      </div>
      {days !== undefined && (
        <span
          className="gm-badge"
          data-tone={days < 0 ? "red" : days <= 14 ? "amber" : "blue"}
        >
          <Clock3 size={14} aria-hidden />
          {daysText(days)}
        </span>
      )}
    </div>
  );
}
