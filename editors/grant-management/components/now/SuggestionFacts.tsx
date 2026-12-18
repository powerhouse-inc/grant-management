import { Euro } from "lucide-react";
import { fill } from "../../lib/call/text.js";
import { deadlineInfo } from "../../lib/calls/deadline-info.js";
import { formatDay } from "../../lib/dates.js";
import type { SuggestionFacts } from "../../lib/now/suggestion.js";
import { DeadlineDisplay } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";

/** Last time's no-go, shown first on a suggestion that comes back. */
export function LastNoGo({ facts }: { facts: SuggestionFacts | null }) {
  if (facts?.lastNo == null) return null;
  return (
    <p className="gm-note">
      <strong>
        {fill(strings.now.lastNoGo, {
          day: formatDay(facts.lastNo.at),
          reason: facts.lastNo.reason,
        })}
      </strong>
    </p>
  );
}

/** A suggested call's next deadline and the amount it offers. */
export function CallFacts({
  facts,
  now,
}: {
  facts: SuggestionFacts | null;
  now: string;
}) {
  if (facts === null) return null;
  const due =
    facts.cutOff === null && !facts.rolling
      ? null
      : deadlineInfo(
          facts.cutOff ?? { at: null, timeKnown: null, timeZone: null },
          { now, rolling: facts.rolling },
        );
  if (due === null && facts.amount === null) return null;
  return (
    <div className="gm-row gm-wrap-row">
      {due && <DeadlineDisplay deadline={due} compact />}
      {facts.amount && (
        <span className="gm-badge" data-tone="slate">
          <Euro size={14} aria-hidden />
          {facts.amount}
        </span>
      )}
    </div>
  );
}
