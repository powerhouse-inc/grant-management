import type { PageRef } from "../../lib/call/judgements.js";
import type { CallState } from "../../lib/call/types.js";
import { Panel } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { QuoteBlock } from "./shared.js";

const text = strings.call;

type Point = NonNullable<CallState["points"]>[number];

/** The order a person weighs them in: what the funder wants, then how it chooses, then whom it chose. */
const KINDS: readonly Point["kind"][] = [
  "AIM",
  "FUNDED",
  "NOT_FUNDED",
  "HOW_DECIDED",
  "TECHNOLOGY",
  "PAST_WINNER",
];

/**
 * What the funder wants beside its numbered items, by kind. Each point reads
 * on its own, and the funder's words open under it.
 */
export function PointsPanel({
  call,
  callId,
  onOpenPage,
}: {
  call: Pick<CallState, "points" | "files">;
  callId: string;
  onOpenPage: (page: PageRef, words: string) => void;
}) {
  const points = call.points ?? [];
  if (points.length === 0) return null;
  return (
    <Panel className="gm-stack gm-call-points">
      <div>
        <h2>{text.pointsHeading}</h2>
        <p className="gm-note">{text.pointsNote}</p>
      </div>
      {KINDS.map((kind) => {
        const ofKind = points.filter((point) => point.kind === kind);
        return (
          ofKind.length > 0 && (
            <section className="gm-stack-sm" key={kind}>
              <h3>{text.pointKinds[kind]}</h3>
              <ul className="gm-points">
                {ofKind.map((point) => (
                  <li key={point.text}>
                    <details>
                      <summary>{point.text}</summary>
                      <QuoteBlock
                        quote={point.source}
                        files={call.files}
                        callId={callId}
                        onOpenPage={onOpenPage}
                      />
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          )
        );
      })}
    </Panel>
  );
}
