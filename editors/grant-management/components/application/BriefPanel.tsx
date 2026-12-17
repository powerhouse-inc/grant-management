import { useState } from "react";
import type { FormEvent } from "react";
import { GrantApplication } from "document-models/grant-application";
import { CircleCheck, FilePenLine, GraduationCap } from "lucide-react";
import { earlierLessons } from "../../lib/application/after.js";
import { fill, formatAmount, parseAmount } from "../../lib/application/text.js";
import type { ApplicationState } from "../../lib/application/types.js";
import { formatDay } from "../../lib/dates.js";
import type { GrantsLesson } from "../../lib/grants-types.js";
import { readNumber } from "../../lib/numbers.js";
import {
  Button,
  Callout,
  ConfirmationMarker,
  Dialog,
  Panel,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import type { ScreenContext } from "./context.js";
import {
  LaptopOnly,
  PasteReminder,
  Problem,
  WhyOff,
  offText,
} from "./parts.js";

const t = strings.application;

type Brief = NonNullable<ApplicationState["brief"]>;

/** A brief of another application in the drive, to copy from. */
export type EarlierBrief = { applicationId: string; brief: Brief };

function nameOf(ctx: ScreenContext, address: string | null | undefined) {
  if (!address) return undefined;
  const signer = address.toLowerCase();
  return (
    ctx.state.people.find((each) => each.address.toLowerCase() === signer)
      ?.name ?? address
  );
}

/** The name of the brief this one was copied from, while that application is still in the drive. */
function copiedName(
  earlierBriefs: readonly EarlierBrief[],
  applicationId: string,
): string | null {
  return (
    earlierBriefs.find((each) => each.applicationId === applicationId)?.brief
      .name ?? null
  );
}

export function BriefPanel({
  ctx,
  earlierBriefs,
}: {
  ctx: ScreenContext;
  earlierBriefs: readonly EarlierBrief[];
}) {
  const { state, allowed, run } = ctx;
  const brief = state.brief ?? null;
  const [editing, setEditing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const confirmed = brief?.confirmedBy != null;
  const editOff = offText(allowed.editBrief, "editBrief", state.people);

  async function confirm() {
    setProblem(null);
    const result = await run(GrantApplication.actions.confirmBrief({}));
    if (!result.ok) setProblem(result.message);
  }

  return (
    <Panel
      className="gm-stack gm-app-section"
      unconfirmed={brief !== null && !confirmed}
    >
      <div className="gm-between">
        <h2 id="gm-app-brief" tabIndex={-1}>
          {t.briefHeading}
        </h2>
        {brief !== null && (
          <ConfirmationMarker
            confirmed={confirmed}
            confirmedBy={nameOf(ctx, brief.confirmedBy)}
            unconfirmedLabel={t.briefUnconfirmed}
          />
        )}
      </div>

      {brief === null ? (
        <p className="gm-note">{t.briefEmpty}</p>
      ) : (
        <>
          <h3>{brief.name}</h3>
          <dl className="gm-properties">
            <div>
              <dt>{t.briefProblem}</dt>
              <dd>{brief.problem}</dd>
            </div>
            <div>
              <dt>{t.briefWork}</dt>
              <dd>{brief.work}</dd>
            </div>
            <div>
              <dt>{t.briefResult}</dt>
              <dd>{brief.result}</dd>
            </div>
            <div>
              <dt>{t.briefMonths}</dt>
              <dd>
                {brief.months == null
                  ? t.notSet
                  : fill(t.briefMonthsValue, { months: brief.months })}
              </dd>
            </div>
            <div>
              <dt>{t.briefCost}</dt>
              <dd className="gm-money">
                {brief.cost == null
                  ? t.notSet
                  : formatAmount(brief.cost, ctx.call?.currency)}
              </dd>
            </div>
          </dl>
          {brief.copiedFrom != null && (
            <p className="gm-note">
              {copiedName(earlierBriefs, brief.copiedFrom) === null
                ? t.briefCopied
                : fill(t.briefCopiedFrom, {
                    name: copiedName(earlierBriefs, brief.copiedFrom) ?? "",
                  })}
            </p>
          )}
        </>
      )}

      <Problem message={problem} />

      <div className="gm-actions">
        <LaptopOnly>
          <Button
            disabled={editOff !== "" || ctx.busy}
            onClick={() => setEditing(true)}
          >
            <FilePenLine size={15} aria-hidden />
            {brief === null ? t.briefWrite : t.briefEdit}
          </Button>
        </LaptopOnly>
        {brief !== null && !confirmed && (
          <Button
            kind="primary"
            disabled={ctx.busy || allowed.confirmBrief !== null}
            onClick={() => void confirm()}
          >
            <CircleCheck size={15} aria-hidden />
            {t.briefConfirm}
          </Button>
        )}
      </div>
      <WhyOff text={editOff} />
      {brief !== null && !confirmed && (
        <p className="gm-note">{t.briefConfirmNote}</p>
      )}

      <LessonsList
        lessons={earlierLessons(ctx.lessons, ctx.applicationId)}
        funder={ctx.call?.funder ?? null}
      />

      {editing && (
        <BriefDialog
          ctx={ctx}
          brief={brief}
          earlierBriefs={earlierBriefs}
          close={() => setEditing(false)}
        />
      )}
    </Panel>
  );
}

/** What we learned from earlier decisions of this funder, before the brief is settled. */
function LessonsList({
  lessons,
  funder,
}: {
  lessons: readonly GrantsLesson[];
  funder: string | null;
}) {
  if (lessons.length === 0) return null;
  return (
    <Callout
      tone="blue"
      icon={<GraduationCap size={18} aria-hidden />}
      title={
        funder === null
          ? t.lessonsEarlier
          : fill(t.lessonsEarlierFunder, { funder })
      }
    >
      <ul className="gm-app-list">
        {lessons.map((lesson) => (
          <li key={lesson.id}>
            {lesson.text}{" "}
            <span className="gm-note">
              {[
                lesson.callTitle,
                lesson.funded === null
                  ? null
                  : lesson.funded
                    ? t.resultFunded
                    : t.resultNotFunded,
                formatDay(lesson.decidedOn) || null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </li>
        ))}
      </ul>
    </Callout>
  );
}

function BriefDialog({
  ctx,
  brief,
  earlierBriefs,
  close,
}: {
  ctx: ScreenContext;
  brief: Brief | null;
  earlierBriefs: readonly EarlierBrief[];
  close: () => void;
}) {
  const [name, setName] = useState(brief?.name ?? "");
  const [problemText, setProblemText] = useState(brief?.problem ?? "");
  const [work, setWork] = useState(brief?.work ?? "");
  const [result, setResult] = useState(brief?.result ?? "");
  const [months, setMonths] = useState(
    brief?.months == null ? "" : String(brief.months),
  );
  const [cost, setCost] = useState(
    brief?.cost == null ? "" : String(brief.cost),
  );
  const [copiedFrom, setCopiedFrom] = useState<string | null>(
    brief?.copiedFrom ?? null,
  );
  const [error, setError] = useState<string | null>(null);

  function copy(applicationId: string) {
    // "Don't copy" keeps what is written and forgets where it came from.
    if (applicationId === "") {
      setCopiedFrom(null);
      return;
    }
    const found = earlierBriefs.find(
      (each) => each.applicationId === applicationId,
    );
    if (found === undefined) return;
    setName(found.brief.name);
    setProblemText(found.brief.problem);
    setWork(found.brief.work);
    setResult(found.brief.result);
    setMonths(found.brief.months == null ? "" : String(found.brief.months));
    setCost(found.brief.cost == null ? "" : String(found.brief.cost));
    setCopiedFrom(applicationId);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (
      [name, problemText, work, result].some((value) => value.trim() === "")
    ) {
      setError(t.briefIncomplete);
      return;
    }
    const readMonths = readNumber(months, "WHOLE");
    const wholeMonths = readMonths.ok ? readMonths.value : null;
    if (!readMonths.ok || (wholeMonths !== null && wholeMonths <= 0)) {
      setError(t.briefMonthsInvalid);
      return;
    }
    const amount = cost.trim() === "" ? null : parseAmount(cost);
    if (cost.trim() !== "" && amount === null) {
      setError(t.amountInvalid);
      return;
    }
    const sent = await ctx.run(
      GrantApplication.actions.setBrief({
        name: name.trim(),
        problem: problemText.trim(),
        work: work.trim(),
        result: result.trim(),
        ...(wholeMonths === null ? {} : { months: wholeMonths }),
        ...(amount === null ? {} : { cost: amount }),
        ...(copiedFrom === null ? {} : { copiedFrom }),
      }),
    );
    if (sent.ok) close();
    else setError(sent.message);
  }

  return (
    <Dialog title={brief === null ? t.briefWrite : t.briefEdit} close={close}>
      <form className="gm-stack" onSubmit={(event) => void save(event)}>
        {ctx.aiRule === "BANNED" && <PasteReminder />}
        {brief?.confirmedBy != null && (
          <p className="gm-note">{t.briefEditUnconfirms}</p>
        )}
        {earlierBriefs.length > 0 && (
          <label>
            {t.briefCopyFrom}
            <select
              value={copiedFrom ?? ""}
              onChange={(event) => copy(event.target.value)}
            >
              <option value="">{t.briefCopyNone}</option>
              {earlierBriefs.map((each) => (
                <option key={each.applicationId} value={each.applicationId}>
                  {each.brief.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {t.briefName}
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label>
          {t.briefProblem}
          <textarea
            rows={3}
            value={problemText}
            onChange={(event) => setProblemText(event.target.value)}
          />
        </label>
        <label>
          {t.briefWork}
          <textarea
            rows={3}
            value={work}
            onChange={(event) => setWork(event.target.value)}
          />
        </label>
        <label>
          {t.briefResult}
          <textarea
            rows={3}
            value={result}
            onChange={(event) => setResult(event.target.value)}
          />
        </label>
        <div className="gm-grid-two">
          <label>
            {t.briefMonthsLabel}
            <input
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={months}
              onChange={(event) => setMonths(event.target.value)}
            />
          </label>
          <label>
            {t.briefCostLabel}
            <input
              type="text"
              inputMode="decimal"
              value={cost}
              onChange={(event) => setCost(event.target.value)}
            />
          </label>
        </div>
        <Problem message={error} />
        <div className="gm-actions">
          <Button onClick={close}>{strings.common.cancel}</Button>
          <Button type="submit" kind="primary" disabled={ctx.busy}>
            {ctx.busy ? strings.common.saving : strings.common.save}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
