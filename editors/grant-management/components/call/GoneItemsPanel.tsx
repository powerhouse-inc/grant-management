import { ArchiveRestore, CircleMinus } from "lucide-react";
import type { GoneItem } from "../../lib/call/gone.js";
import { fill } from "../../lib/call/text.js";
import type { ItemKind } from "../../lib/call/types.js";
import { Button } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { Refused } from "./shared.js";
import type { Run } from "./shared.js";

const text = strings.call;

const KIND_NAMES: Record<ItemKind, string> = {
  CONDITION: text.itemCondition,
  REQUIREMENT: text.itemRequirement,
  CRITERION: text.itemCriterion,
};

/**
 * The conditions, required items and criteria the call no longer has. They
 * are folded away and muted, but a wrong drop can be seen and restored.
 */
export function GoneItemsPanel({
  items,
  run,
  disabledWhy,
  onRestore,
}: {
  items: readonly GoneItem[];
  run: Run;
  /** Why restoring is off, such as being signed out. Undefined when it is on. */
  disabledWhy: string | undefined;
  onRestore: (item: GoneItem) => void;
}) {
  if (items.length === 0) return null;
  return (
    <details className="gm-condition gm-call-gone">
      <summary className="gm-call-summary">
        <CircleMinus size={16} aria-hidden />
        <span className="gm-call-grow">
          {fill(text.goneItemsHeading, { count: items.length })}
        </span>
      </summary>
      <div className="gm-stack-sm">
        <p className="gm-note">{text.goneItemsNote}</p>
        <Refused message={run.error} />
        {disabledWhy && <p className="gm-note">{disabledWhy}</p>}
        <ul className="gm-call-list">
          {items.map((item) => (
            <li key={item.id} className="gm-between">
              <div className="gm-stack-sm">
                <span>
                  <span className="gm-num">{item.number}</span>{" "}
                  {item.text}
                </span>
                <span className="gm-row gm-wrap-row">
                  <span className="gm-badge" data-tone="slate">
                    {KIND_NAMES[item.kind]}
                  </span>
                  <span className="gm-badge" data-tone="slate">
                    {text.itemGoneBadge}
                  </span>
                </span>
              </div>
              <Button
                kind="quiet"
                disabled={run.busy || disabledWhy !== undefined}
                aria-label={fill(text.restoreItemOf, {
                  name: KIND_NAMES[item.kind],
                  number: item.number,
                })}
                onClick={() => onRestore(item)}
              >
                <ArchiveRestore size={15} aria-hidden />
                {text.restoreItem}
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}
