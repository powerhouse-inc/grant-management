import { useState } from "react";
import type { FormEvent } from "react";
import { GrantApplication } from "document-models/grant-application";
import { TriangleAlert } from "lucide-react";
import { laterCutOffs, reopenDecideBy } from "../../lib/application/missed.js";
import { fill } from "../../lib/application/text.js";
import type { CallCutOff } from "../../lib/application/types.js";
import {
  dayPart,
  formatDay,
  formatDayTime,
  isDayString,
  toMidnightUtc,
} from "../../lib/dates.js";
import { Button, Callout, Panel } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import type { ScreenContext } from "./context.js";
import { Problem, WhyOff, offText } from "./parts.js";

const t = strings.application;
/** The Call screen says the same things about a missed deadline; the words are shared. */
const words = strings.call;

/** A deadline as a person reads it: the day, with the time when the call gives one. */
const deadlineLabel = (cutOff: CallCutOff): string =>
  cutOff.timeKnown
    ? `${formatDayTime(cutOff.at)} (${cutOff.timeZone})`
    : formatDay(cutOff.at);

/**
 * A missed deadline on the Application screen: why it was missed, said once,
 * and reopening with a later deadline of the call. The Call screen offers the
 * same; this is where the Applications list and Now send a missed application
 * that had a go.
 */
export function MissedPanel({ ctx }: { ctx: ScreenContext }) {
  const { state, allowed } = ctx;
  const [why, setWhy] = useState(state.missedWhy ?? "");
  const later = laterCutOffs(ctx.call, state.cutOff);
  const [pickedId, setPickedId] = useState("");
  // The day a person typed. Until then the usual day for the chosen deadline shows.
  const [typedDay, setTypedDay] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const chosen = later.find((each) => each.dateId === pickedId) ?? later.at(0);
  const day = typedDay ?? dayPart(reopenDecideBy(chosen, ctx.now) ?? ctx.now);
  const explainOff = offText(allowed.explainMissed, "row", state.people);
  const reopenOff = offText(allowed.reopenMissed, "row", state.people);

  async function explain(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    const sent = await ctx.run(
      GrantApplication.actions.explainMissed({ why: why.trim() }),
    );
    if (!sent.ok) setProblem(sent.message);
  }

  async function reopen(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    if (chosen === undefined) return;
    if (!isDayString(day)) {
      setProblem(t.dayInvalid);
      return;
    }
    // Reopened, the application is considered again, so its conditions are checked again too.
    const sent = await ctx.run([
      GrantApplication.actions.setDecideBy({
        cutOff: chosen,
        decideBy: toMidnightUtc(day),
      }),
      GrantApplication.actions.requestRefresh({ at: new Date().toISOString() }),
    ]);
    if (!sent.ok) setProblem(sent.message);
  }

  return (
    <Panel className="gm-stack gm-app-section">
      <Callout
        tone="red"
        role="status"
        icon={<TriangleAlert size={18} aria-hidden />}
        title={t.missedTitle}
      >
        {state.cutOff
          ? fill(words.missedBody, { when: deadlineLabel(state.cutOff) })
          : words.missedBodyNoDate}
      </Callout>

      <form className="gm-stack-sm" onSubmit={(event) => void explain(event)}>
        <h2 id="gm-app-missed" tabIndex={-1}>
          {words.missedWhyHeading}
        </h2>
        {state.missedWhy ? (
          <p className="gm-call-reason">{state.missedWhy}</p>
        ) : (
          <p className="gm-note">{t.missedNoReason}</p>
        )}
        {explainOff === "" && (
          <>
            <label>
              {words.missedWhyLabel}
              <textarea
                rows={2}
                value={why}
                onChange={(event) => setWhy(event.target.value)}
              />
            </label>
            <div className="gm-actions">
              <Button
                type="submit"
                disabled={
                  ctx.busy ||
                  why.trim() === "" ||
                  why.trim() === (state.missedWhy ?? "")
                }
              >
                {words.saveMissedWhy}
              </Button>
            </div>
          </>
        )}
        <WhyOff text={explainOff} />
      </form>

      <form className="gm-stack-sm" onSubmit={(event) => void reopen(event)}>
        <h3>{words.reopenHeading}</h3>
        {ctx.call === null ? (
          <p className="gm-note">{t.callMissing}</p>
        ) : later.length === 0 ? (
          <p className="gm-note">{words.reopenNoLater}</p>
        ) : reopenOff === "" ? (
          <>
            <div className="gm-grid-two">
              <label>
                {words.reopenDeadline}
                <select
                  value={chosen?.dateId ?? ""}
                  onChange={(event) => {
                    setPickedId(event.target.value);
                    setTypedDay(null);
                  }}
                >
                  {later.map((each) => (
                    <option key={each.dateId} value={each.dateId}>
                      {deadlineLabel(each)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {words.decideByLabel}
                <input
                  type="date"
                  value={day}
                  onChange={(event) => setTypedDay(event.target.value)}
                />
              </label>
            </div>
            <p className="gm-note">{words.reopenNote}</p>
            <div className="gm-actions">
              <Button
                type="submit"
                kind="primary"
                disabled={ctx.busy || chosen === undefined}
              >
                {words.reopen}
              </Button>
            </div>
          </>
        ) : (
          <WhyOff text={reopenOff} />
        )}
      </form>
      <Problem message={problem} />
    </Panel>
  );
}
