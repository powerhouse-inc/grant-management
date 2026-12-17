import { Sparkles } from "lucide-react";
import { fill } from "../../lib/application/text.js";
import { formatDayTime } from "../../lib/dates.js";
import { strings } from "../../ui/strings.js";
import type { ScreenContext } from "./context.js";
import { itemLine } from "./labels.js";

const t = strings.application;

/**
 * Every use of an AI model on the application, the newest first: when, what
 * for, which model and which item. The log never shows a cost, because the
 * application doesn't store one; the month's spending is in Settings.
 */
export function AiUses({ ctx }: { ctx: ScreenContext }) {
  const uses = [...ctx.state.aiUses].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <details className="gm-app-details">
      <summary>
        <Sparkles size={14} aria-hidden />{" "}
        {fill(t.aiUsesCount, { count: uses.length })}
      </summary>
      <div className="gm-stack-sm">
        <p className="gm-note">{t.aiUsesNote}</p>
        {uses.length === 0 ? (
          <p className="gm-note">{t.aiUsesNone}</p>
        ) : (
          <div className="gm-app-table-wrap">
            <table className="gm-app-table" aria-label={t.aiUsesHeading}>
              <thead>
                <tr>
                  <th scope="col">{t.aiUseWhen}</th>
                  <th scope="col">{t.aiUseWhat}</th>
                  <th scope="col">{t.aiUseModel}</th>
                  <th scope="col">{t.aiUseItem}</th>
                </tr>
              </thead>
              <tbody>
                {uses.map((use) => {
                  const item =
                    use.rowId == null
                      ? undefined
                      : ctx.items.find((each) => each.row.id === use.rowId);
                  return (
                    <tr key={use.id}>
                      <td data-label={t.aiUseWhen}>{formatDayTime(use.at)}</td>
                      <td data-label={t.aiUseWhat}>
                        {t.aiPurposes[use.purpose]}
                      </td>
                      <td data-label={t.aiUseModel}>{use.model}</td>
                      <td data-label={t.aiUseItem}>
                        {item === undefined
                          ? t.aiUseWholeApplication
                          : itemLine(item)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </details>
  );
}
