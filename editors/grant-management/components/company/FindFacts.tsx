import { Clock3, Info, Search } from "lucide-react";
import { fill } from "../../lib/call/text.js";
import { factsOutcomeSentence, missingFactKeys } from "../../lib/companies.js";
import type { CompanyFact, FactsOutcome } from "../../lib/companies.js";
import { formatDayTime, requestState } from "../../lib/dates.js";
import { Button, Callout } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { factKeys } from "../../ui/vocabulary.js";

const text = strings.company;

type FindFactsProps = {
  facts: readonly CompanyFact[];
  factsAskedAt: string | null | undefined;
  /** How the last search ended. Unknown for searches before it was kept. */
  factsOutcome: FactsOutcome | null | undefined;
  nowMs: number;
  onAsk: () => void;
};

/**
 * What is still missing, and a way to have a job look for it. A search that
 * hasn't answered within the hour shows as not finished, and can be asked
 * for again.
 */
export function FindFacts({
  facts,
  factsAskedAt,
  factsOutcome,
  nowMs,
  onAsk,
}: FindFactsProps) {
  const missing = missingFactKeys(facts);
  const asked = requestState(factsAskedAt, nowMs);
  const ended = asked === "NONE" ? factsOutcomeSentence(factsOutcome) : null;
  const unconfirmed = facts.filter((fact) => fact.confirmedBy == null).length;

  return (
    <div className="gm-list-item gm-stack-sm">
      <div className="gm-between">
        <p>
          <strong>{text.missingFactsLabel}:</strong>{" "}
          {missing.length === 0
            ? text.noMissingFacts
            : missing.map((key) => factKeys[key]).join(", ")}
        </p>
        <Button
          disabled={asked === "WAITING" || missing.length === 0}
          onClick={onAsk}
        >
          <Search size={15} aria-hidden />
          {text.findFacts}
        </Button>
      </div>

      {asked === "WAITING" && (
        <p className="gm-note" role="status">
          {fill(text.findFactsLooking, { when: formatDayTime(factsAskedAt) })}
        </p>
      )}
      {asked === "LATE" && (
        <Callout
          tone="amber"
          role="status"
          icon={<Clock3 size={17} aria-hidden />}
        >
          {fill(text.findFactsDidNotFinish, {
            when: formatDayTime(factsAskedAt),
          })}
        </Callout>
      )}
      {ended && (
        <Callout
          tone={ended.tone}
          role="status"
          icon={<Info size={17} aria-hidden />}
        >
          {ended.text}
        </Callout>
      )}
      {asked === "NONE" && missing.length > 0 && (
        <p className="gm-note">{text.findFactsNote}</p>
      )}

      {unconfirmed > 0 && (
        <p className="gm-note">
          {unconfirmed === 1
            ? text.unconfirmedFactsOne
            : fill(text.unconfirmedFactsMany, { n: unconfirmed })}
        </p>
      )}
    </div>
  );
}
