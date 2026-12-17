import { CircleMinus, CirclePlus, PenLine } from "lucide-react";
import type { Change } from "../../lib/call/changes.js";
import { strings } from "../../ui/strings.js";

const text = strings.call;

const ICONS = {
  ADDED: CirclePlus,
  CHANGED: PenLine,
  GONE: CircleMinus,
} as const;

const LABELS: Record<Change["what"], string> = {
  ADDED: text.changeAdded,
  CHANGED: text.changeChanged,
  GONE: text.changeGone,
};

/** What changed in the call, one plain sentence each, with the words before and after. */
export function ChangeList({ changes }: { changes: readonly Change[] }) {
  if (changes.length === 0) return null;
  return (
    <ul className="gm-call-changes">
      {changes.map((change) => {
        const Icon = ICONS[change.what];
        return (
          <li key={change.key}>
            <span className="gm-row">
              <Icon size={15} aria-hidden />
              <span>
                <span className="gm-call-sr">{LABELS[change.what]}: </span>
                {change.text}
              </span>
            </span>
            {change.before !== null &&
              change.after !== null &&
              change.before !== change.after && (
                <dl className="gm-call-before-after">
                  <div>
                    <dt>{text.changeBefore}</dt>
                    <dd>{change.before}</dd>
                  </div>
                  <div>
                    <dt>{text.changeAfter}</dt>
                    <dd>{change.after}</dd>
                  </div>
                </dl>
              )}
          </li>
        );
      })}
    </ul>
  );
}
