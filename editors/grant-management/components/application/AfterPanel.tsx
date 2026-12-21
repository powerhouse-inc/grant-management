import { useState } from "react";
import type { FormEvent } from "react";
import { generateId } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import {
  CircleCheck,
  GraduationCap,
  Mail,
  Pencil,
  Plus,
  Search,
  Trash2,
  Trophy,
} from "lucide-react";
import { OUR_ZONE } from "../../kit/rules/index.js";
import { inZone } from "../../kit/rules/zones.js";
import {
  receivedDay as dayReceived,
  requestTimes,
  resultInput,
} from "../../lib/application/after.js";
import type {
  RequestProblem,
  ResultForm,
  ResultProblem,
} from "../../lib/application/after.js";
import { deadlineInfo } from "../../lib/application/deadline.js";
import { rowsHoldAiText } from "../../lib/application/ai.js";
import {
  fill,
  formatAmount,
  momentInZone,
} from "../../lib/application/text.js";
import type {
  ApplicationState,
  FunderRequest,
  Lesson,
} from "../../lib/application/types.js";
import {
  dayPart,
  formatDay,
  formatDayTime,
  isDayString,
  toMidnightUtc,
} from "../../lib/dates.js";
import {
  Button,
  Callout,
  DeadlineDisplay,
  Dialog,
  MakerBadge,
  Panel,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import type { ScreenContext } from "./context.js";
import { evidenceTitle, itemLine, signerName } from "./labels.js";
import { Problem, WhyOff, offText } from "./parts.js";

const t = strings.application;

type Reason = NonNullable<NonNullable<ApplicationState["result"]>["reason"]>;
const REASONS: Reason[] = [
  "INCOMPLETE",
  "NOT_ELIGIBLE",
  "BELOW_THRESHOLD",
  "OUT_OF_MONEY",
  "OTHER",
];

/** A web address is shown as a link only when it is one. It comes from a page a job read. */
const isWebLink = (url: string) => /^https?:\/\//i.test(url);

type Open =
  | { kind: "REQUEST"; request: FunderRequest | null }
  | { kind: "REMOVE_REQUEST"; request: FunderRequest }
  | { kind: "ANSWERED"; request: FunderRequest }
  | { kind: "RESULT"; fromProposal: boolean }
  | { kind: "REJECT_PROPOSED" }
  | { kind: "TAKE_BACK_RESULT" }
  | { kind: "LESSON"; lesson: Lesson | null }
  | { kind: "REMOVE_LESSON"; lesson: Lesson };

/**
 * What happens after the submission: the funder's requests, the result, and
 * what we learned. An application that closed before it was sent shows only
 * its lessons, which can be kept in every stage.
 */
export function AfterPanel({
  ctx,
  lessonsOnly = false,
}: {
  ctx: ScreenContext;
  lessonsOnly?: boolean;
}) {
  const { state, allowed, run } = ctx;
  const [open, setOpen] = useState<Open | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const requestOff = offText(
    allowed.recordRequest,
    "recordRequest",
    state.people,
  );
  const resultOff = offText(allowed.recordResult, "recordResult", state.people);
  const takeBackOff = offText(allowed.undoResult, "undoResult", state.people);
  const requests = [...state.requests].sort((a, b) =>
    a.dueAt.localeCompare(b.dueAt),
  );
  const proposed = state.proposedResult ?? null;
  const result = state.result ?? null;
  const close = () => {
    setOpen(null);
    setProblem(null);
  };

  async function send(action: Parameters<typeof run>[0]) {
    setProblem(null);
    const sent = await run(action);
    if (sent.ok) setOpen(null);
    else setProblem(sent.message);
  }

  return (
    <Panel className="gm-stack gm-app-section">
      <h2 id="gm-app-after" tabIndex={-1}>
        {lessonsOnly ? t.lessonsHeading : t.afterHeading}
      </h2>
      <WhyOff text={offText(allowed.person, "row", state.people)} />

      {!lessonsOnly && (
        <>
          <section className="gm-stack-sm">
            <div className="gm-between">
              <h3>{t.requestsHeading}</h3>
              {allowed.recordRequest !== "STAGE" && (
                <Button
                  disabled={allowed.recordRequest !== null || ctx.busy}
                  onClick={() => setOpen({ kind: "REQUEST", request: null })}
                >
                  <Mail size={15} aria-hidden />
                  {t.recordFunderRequest}
                </Button>
              )}
            </div>
            {requests.length === 0 && (
              <p className="gm-note">{t.requestsNone}</p>
            )}
            {requests.length === 0 && state.stage !== "SUBMITTED" && (
              <WhyOff text={requestOff} />
            )}
            {requests.map((request) => (
              <RequestCard
                key={request.id}
                ctx={ctx}
                request={request}
                onCorrect={() => setOpen({ kind: "REQUEST", request })}
                onRemove={() => setOpen({ kind: "REMOVE_REQUEST", request })}
                onAnswered={() => setOpen({ kind: "ANSWERED", request })}
              />
            ))}
          </section>

          <section className="gm-stack-sm">
            <h3>{t.resultHeading}</h3>
            {proposed !== null && result === null && !proposed.rejected && (
              <Callout
                tone="amber"
                icon={<Search size={18} aria-hidden />}
                title={t.proposedTitle}
              >
                <div className="gm-stack-sm">
                  <div className="gm-row gm-wrap-row">
                    <MakerBadge value="CODE" />
                    <span className="gm-badge" data-tone="amber">
                      {t.proposedUnconfirmed}
                    </span>
                  </div>
                  <p>
                    {fill(t.proposedBody, {
                      company: proposed.company,
                      amount:
                        proposed.amount == null
                          ? t.notSet
                          : formatAmount(proposed.amount, ctx.call?.currency),
                      at: formatDayTime(proposed.foundAt),
                    })}
                  </p>
                  <p className="gm-note gm-app-break">
                    {isWebLink(proposed.url) ? (
                      <a href={proposed.url} target="_blank" rel="noreferrer">
                        {proposed.url}
                      </a>
                    ) : (
                      proposed.url
                    )}
                    {proposed.page != null
                      ? ` · ${strings.common.pageLabel} ${proposed.page}`
                      : ""}
                  </p>
                  <p className="gm-note">{t.proposedNote}</p>
                  <div className="gm-actions">
                    <Button
                      disabled={ctx.busy || ctx.allowed.person !== null}
                      onClick={() => setOpen({ kind: "REJECT_PROPOSED" })}
                    >
                      {t.proposedReject}
                    </Button>
                    <Button
                      kind="primary"
                      disabled={resultOff !== "" || ctx.busy}
                      onClick={() =>
                        setOpen({ kind: "RESULT", fromProposal: true })
                      }
                    >
                      {t.proposedAccept}
                    </Button>
                  </div>
                  <WhyOff text={resultOff} />
                </div>
              </Callout>
            )}
            {proposed?.rejected === true && result === null && (
              <p className="gm-note">{t.proposedRejected}</p>
            )}

            {result === null ? (
              <>
                <p className="gm-note">{t.resultNone}</p>
                {allowed.recordResult !== "STAGE" && (
                  <>
                    <div className="gm-actions">
                      <Button
                        kind="primary"
                        disabled={resultOff !== "" || ctx.busy}
                        onClick={() =>
                          setOpen({ kind: "RESULT", fromProposal: false })
                        }
                      >
                        <Trophy size={16} aria-hidden />
                        {t.recordResult}
                      </Button>
                    </div>
                    {(proposed === null || proposed.rejected) && (
                      <WhyOff text={resultOff} />
                    )}
                  </>
                )}
              </>
            ) : (
              <ResultView
                ctx={ctx}
                takeBackOff={takeBackOff}
                onTakeBack={() => setOpen({ kind: "TAKE_BACK_RESULT" })}
              />
            )}
          </section>

          {result?.funded === true && <KeepFiles ctx={ctx} />}
        </>
      )}

      <section className="gm-stack-sm">
        <div className="gm-between">
          {lessonsOnly ? <span /> : <h3>{t.lessonsHeading}</h3>}
          <Button
            disabled={ctx.busy || ctx.allowed.person !== null}
            onClick={() => setOpen({ kind: "LESSON", lesson: null })}
          >
            <Plus size={15} aria-hidden />
            {t.lessonAdd}
          </Button>
        </div>
        <p className="gm-note">{t.lessonsNote}</p>
        {state.lessons.length === 0 ? (
          <p className="gm-note">{t.lessonsNone}</p>
        ) : (
          <ul className="gm-app-plain gm-stack-sm">
            {state.lessons.map((lesson) => (
              <li key={lesson.id} className="gm-list-item gm-between">
                <div className="gm-stack-sm">
                  <span className="gm-row">
                    <GraduationCap size={15} aria-hidden />
                    {lesson.text}
                  </span>
                  <span className="gm-note">{lessonAbout(ctx, lesson)}</span>
                </div>
                <div className="gm-row">
                  <Button
                    iconOnly
                    kind="quiet"
                    aria-label={t.lessonEdit}
                    title={t.lessonEdit}
                    disabled={ctx.busy || ctx.allowed.person !== null}
                    onClick={() => setOpen({ kind: "LESSON", lesson })}
                  >
                    <Pencil size={15} aria-hidden />
                  </Button>
                  <Button
                    iconOnly
                    kind="quiet"
                    aria-label={t.lessonRemove}
                    title={t.lessonRemove}
                    disabled={ctx.busy || ctx.allowed.person !== null}
                    onClick={() => setOpen({ kind: "REMOVE_LESSON", lesson })}
                  >
                    <Trash2 size={15} aria-hidden />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {open === null && <Problem message={problem} />}

      {open?.kind === "REQUEST" && (
        <RequestDialog ctx={ctx} request={open.request} close={close} />
      )}
      {open?.kind === "ANSWERED" && (
        <AnsweredDialog ctx={ctx} request={open.request} close={close} />
      )}
      {open?.kind === "RESULT" && (
        <ResultDialog
          ctx={ctx}
          fromProposal={open.fromProposal}
          close={close}
        />
      )}
      {open?.kind === "LESSON" && (
        <LessonDialog ctx={ctx} lesson={open.lesson} close={close} />
      )}
      {open?.kind === "REMOVE_REQUEST" && (
        <ConfirmDialog
          title={t.requestRemoveTitle}
          body={t.requestRemoveBody}
          action={t.requestRemove}
          problem={problem}
          busy={ctx.busy}
          close={close}
          confirm={() =>
            void send(
              GrantApplication.actions.removeRequest({ id: open.request.id }),
            )
          }
        />
      )}
      {open?.kind === "REJECT_PROPOSED" && (
        <ConfirmDialog
          title={t.proposedRejectTitle}
          body={t.proposedRejectBody}
          action={t.proposedReject}
          problem={problem}
          busy={ctx.busy}
          close={close}
          confirm={() =>
            void send(GrantApplication.actions.rejectProposedResult({}))
          }
        />
      )}
      {open?.kind === "TAKE_BACK_RESULT" && (
        <ConfirmDialog
          title={t.resultTakeBack}
          body={t.resultTakeBackBody}
          action={t.resultTakeBack}
          problem={problem}
          busy={ctx.busy}
          close={close}
          confirm={() => void send(GrantApplication.actions.undoResult({}))}
        />
      )}
      {open?.kind === "REMOVE_LESSON" && (
        <ConfirmDialog
          title={t.lessonRemove}
          body={open.lesson.text}
          action={strings.common.remove}
          problem={problem}
          busy={ctx.busy}
          close={close}
          confirm={() =>
            void send(
              GrantApplication.actions.removeLesson({ id: open.lesson.id }),
            )
          }
        />
      )}
    </Panel>
  );
}

function lessonAbout(ctx: ScreenContext, lesson: Lesson): string {
  if (lesson.requirementId != null) {
    const asked = ctx.call?.requirements.find(
      (each) => each.id === lesson.requirementId,
    );
    return fill(t.lessonAboutItem, {
      item: asked?.number || asked?.text || t.itemUnknown,
    });
  }
  if (lesson.criterionId != null) {
    const scored = ctx.call?.criteria.find(
      (each) => each.id === lesson.criterionId,
    );
    return fill(t.lessonAboutCriterion, {
      criterion: scored?.name || scored?.number || t.criterionUnknown,
    });
  }
  return t.lessonAboutAll;
}

function ConfirmDialog({
  title,
  body,
  action,
  problem,
  busy,
  close,
  confirm,
}: {
  title: string;
  body: string;
  action: string;
  problem: string | null;
  busy: boolean;
  close: () => void;
  confirm: () => void;
}) {
  return (
    <Dialog title={title} close={close}>
      <div className="gm-stack">
        <p>{body}</p>
        <Problem message={problem} />
        <div className="gm-actions">
          <Button onClick={close}>{strings.common.cancel}</Button>
          <Button kind="danger" disabled={busy} onClick={confirm}>
            {action}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

function RequestCard({
  ctx,
  request,
  onCorrect,
  onRemove,
  onAnswered,
}: {
  ctx: ScreenContext;
  request: FunderRequest;
  onCorrect: () => void;
  onRemove: () => void;
  onAnswered: () => void;
}) {
  const answered = request.answeredAt != null;
  const named = ctx.items.filter((each) =>
    request.rowIds.includes(each.row.id),
  );
  const waiting = named.filter(
    (each) => each.row.state !== "CONFIRMED" && each.row.state !== "NOT_NEEDED",
  ).length;
  const hasAnswerPackage = ctx.state.packages.some(
    (each) => each.purpose === "ANSWER",
  );
  const answeredWith =
    request.packageId == null
      ? undefined
      : ctx.state.packages.find((each) => each.id === request.packageId);
  return (
    <article className="gm-list-item gm-stack-sm" data-answered={answered}>
      <div className="gm-between">
        <span className="gm-row gm-wrap-row">
          <strong>
            {fill(t.requestReceived, { day: formatDay(dayReceived(request)) })}
          </strong>
          {answered ? (
            <span className="gm-badge" data-tone="green">
              <CircleCheck size={14} aria-hidden />
              {fill(t.requestAnsweredOn, {
                at: formatDayTime(request.answeredAt),
              })}
            </span>
          ) : (
            <span className="gm-badge" data-tone="amber">
              <Mail size={14} aria-hidden />
              {t.requestOpen}
            </span>
          )}
        </span>
      </div>
      {!answered && (
        <DeadlineDisplay
          deadline={deadlineInfo(
            { at: request.dueAt, timeKnown: true, timeZone: request.timeZone },
            ctx.now,
          )}
        />
      )}
      <p className="gm-app-pre-wrap">{request.text}</p>
      {answeredWith !== undefined && (
        <p className="gm-note">
          {fill(t.requestAnsweredWith, {
            file: answeredWith.file.name,
            at: formatDayTime(answeredWith.builtAt),
          })}
        </p>
      )}
      <ul className="gm-app-list">
        {named.map((each) => (
          <li key={each.row.id}>
            <button
              type="button"
              className="gm-app-jump"
              onClick={() => ctx.showRow(each.row.id)}
            >
              {itemLine(each)}
            </button>
          </li>
        ))}
      </ul>
      {request.letterId != null && (
        <p className="gm-note">
          {fill(t.requestLetter, {
            file: evidenceTitle(
              ctx.evidence.find((each) => each.id === request.letterId),
            ),
          })}
        </p>
      )}
      {!answered && (
        <>
          <div className="gm-actions">
            <Button
              kind="quiet"
              disabled={ctx.busy || ctx.allowed.person !== null}
              onClick={onRemove}
            >
              {t.requestRemove}
            </Button>
            <Button
              disabled={ctx.busy || ctx.allowed.person !== null}
              onClick={onCorrect}
            >
              {t.requestCorrect}
            </Button>
            <Button
              kind="primary"
              disabled={
                !hasAnswerPackage || ctx.busy || ctx.allowed.person !== null
              }
              onClick={onAnswered}
            >
              {t.requestMarkAnswered}
            </Button>
          </div>
          {!hasAnswerPackage && (
            <p className="gm-note gm-app-why">
              {waiting > 0
                ? fill(t.requestRowsWaiting, { count: waiting })
                : t.requestNeedsPackage}
            </p>
          )}
        </>
      )}
    </article>
  );
}

const REQUEST_PROBLEMS: Record<RequestProblem, string> = {
  TEXT: t.requestTextRequired,
  ROWS: t.requestRowsRequired,
  DAYS: t.dayInvalid,
  ZONE: t.zoneInvalid,
  DUE_BEFORE_RECEIVED: t.requestDueBeforeReceived,
};

/** Records a funder's request, or corrects one that is not answered yet. */
function RequestDialog({
  ctx,
  request,
  close,
}: {
  ctx: ScreenContext;
  request: FunderRequest | null;
  close: () => void;
}) {
  const zoneAtStart =
    request?.timeZone ?? ctx.state.cutOff?.timeZone ?? OUR_ZONE;
  const dueAtStart =
    request === null ? null : inZone(request.dueAt, request.timeZone);
  const [text, setText] = useState(request?.text ?? "");
  const [receivedDay, setReceivedDay] = useState(
    request === null ? inZone(ctx.now, zoneAtStart).day : dayReceived(request),
  );
  const [dueDay, setDueDay] = useState(dueAtStart?.day ?? "");
  const [dueTime, setDueTime] = useState(dueAtStart?.time ?? "");
  const [timeZone, setTimeZone] = useState(zoneAtStart);
  const [rowIds, setRowIds] = useState<string[]>(() => [
    ...(request?.rowIds ?? []),
  ]);
  const [letterId, setLetterId] = useState(request?.letterId ?? "");
  const [problem, setProblem] = useState<string | null>(null);

  function toggle(rowId: string, on: boolean) {
    setRowIds((before) =>
      on ? [...before, rowId] : before.filter((each) => each !== rowId),
    );
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    const times = requestTimes({
      receivedDay,
      dueDay,
      dueTime,
      timeZone: timeZone.trim(),
      text,
      rowIds,
    });
    if (!times.ok) {
      setProblem(REQUEST_PROBLEMS[times.problem]);
      return;
    }
    const shared = {
      ...times.value,
      timeZone: timeZone.trim(),
      text: text.trim(),
      rowIds,
    };
    const sent = await ctx.run(
      request === null
        ? GrantApplication.actions.recordRequest({
            id: generateId(),
            ...shared,
            ...(letterId === "" ? {} : { letterId }),
          })
        : GrantApplication.actions.correctRequest({
            id: request.id,
            ...shared,
            letterId: letterId === "" ? null : letterId,
          }),
    );
    if (sent.ok) close();
    else setProblem(sent.message);
  }

  return (
    <Dialog
      title={request === null ? t.recordFunderRequest : t.requestCorrect}
      close={close}
    >
      <form className="gm-stack" onSubmit={(event) => void save(event)}>
        {ctx.state.aiRule === "BANNED" && rowsHoldAiText(ctx.state.rows) && (
          <Callout tone="red" role="alert">
            {t.requestBanWarning}
          </Callout>
        )}
        <label>
          {t.funderRequestPrompt}
          <textarea
            rows={4}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <div className="gm-grid-two">
          <label>
            {t.requestReceivedDay}
            <input
              type="date"
              value={receivedDay}
              onChange={(event) => setReceivedDay(event.target.value)}
            />
          </label>
          <label>
            {t.requestZone}
            <input
              type="text"
              value={timeZone}
              onChange={(event) => setTimeZone(event.target.value)}
            />
          </label>
        </div>
        <div className="gm-grid-two">
          <label>
            {t.funderRequestDeadline}
            <input
              type="date"
              value={dueDay}
              onChange={(event) => setDueDay(event.target.value)}
            />
          </label>
          <label>
            {t.requestDueTime}
            <input
              type="time"
              value={dueTime}
              onChange={(event) => setDueTime(event.target.value)}
            />
          </label>
        </div>
        <p className="gm-note">{t.requestDueTimeNote}</p>
        <fieldset className="gm-fieldset">
          <legend>{t.requestRows}</legend>
          {ctx.items.length === 0 && <p className="gm-note">{t.rowsNone}</p>}
          {ctx.items.map((each) => (
            <label key={each.row.id} className="gm-check">
              <input
                type="checkbox"
                checked={rowIds.includes(each.row.id)}
                onChange={(event) => toggle(each.row.id, event.target.checked)}
              />
              <span>{itemLine(each)}</span>
            </label>
          ))}
          <p className="gm-note">{t.requestRowsNote}</p>
        </fieldset>
        <LetterSelect ctx={ctx} value={letterId} onChange={setLetterId} />
        <Problem message={problem} />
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

/** The funder's letter, chosen from the company's evidence. Optional. */
function LetterSelect({
  ctx,
  value,
  onChange,
}: {
  ctx: ScreenContext;
  value: string;
  onChange: (value: string) => void;
}) {
  // A file filed as the funder's letter comes first. Any other file can still be chosen.
  const isLetter = (kind: string | null | undefined) =>
    kind === "FUNDER_LETTER" ? 0 : 1;
  const letters = ctx.companyEvidence
    .filter((each) => each.state.personal !== true)
    .sort((a, b) => isLetter(a.state.kind) - isLetter(b.state.kind));
  if (letters.length === 0 && value === "") return null;
  return (
    <label>
      {t.letterLabel}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t.letterNone}</option>
        {value !== "" && !letters.some((each) => each.id === value) && (
          <option value={value}>
            {evidenceTitle(ctx.evidence.find((each) => each.id === value))}
          </option>
        )}
        {letters.map((each) => (
          <option key={each.id} value={each.id}>
            {evidenceTitle(each)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Records when a request was answered, and with which package. */
function AnsweredDialog({
  ctx,
  request,
  close,
}: {
  ctx: ScreenContext;
  request: FunderRequest;
  close: () => void;
}) {
  const candidates = ctx.state.packages
    .filter((each) => each.purpose === "ANSWER")
    .sort((a, b) => b.builtAt.localeCompare(a.builtAt));
  const here = inZone(ctx.now, OUR_ZONE);
  const [packageId, setPackageId] = useState(candidates.at(0)?.id ?? "");
  const [day, setDay] = useState(here.day);
  const [time, setTime] = useState(here.time);
  const [problem, setProblem] = useState<string | null>(null);
  const chosen = candidates.find((each) => each.id === packageId);

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    const answeredAt = momentInZone(day, time, OUR_ZONE);
    if (answeredAt === null) {
      setProblem(t.dayTimeInvalid);
      return;
    }
    if (chosen === undefined) {
      setProblem(t.requestNeedsPackage);
      return;
    }
    const sent = await ctx.run(
      GrantApplication.actions.markRequestAnswered({
        id: request.id,
        answeredAt,
        packageId: chosen.id,
      }),
    );
    if (sent.ok) close();
    else setProblem(sent.message);
  }

  return (
    <Dialog title={t.requestMarkAnswered} close={close}>
      <form className="gm-stack" onSubmit={(event) => void save(event)}>
        <p className="gm-note">{t.requestAnsweredNote}</p>
        <label>
          {t.requestAnswerPackage}
          <select
            value={packageId}
            onChange={(event) => setPackageId(event.target.value)}
          >
            {candidates.map((each) => (
              <option key={each.id} value={each.id}>
                {fill(t.packageBuiltAt, {
                  at: formatDayTime(each.builtAt),
                  file: each.file.name,
                })}
                {each.outdated ? ` (${t.packageOutdated})` : ""}
              </option>
            ))}
          </select>
        </label>
        {chosen?.outdated === true && (
          <Callout tone="amber" title={t.packageOutdated}>
            {t.submissionOutdatedWarning}
          </Callout>
        )}
        <div className="gm-grid-two">
          <label>
            {t.requestAnsweredDay}
            <input
              type="date"
              value={day}
              onChange={(event) => setDay(event.target.value)}
            />
          </label>
          <label>
            {fill(t.submissionTime, { zone: OUR_ZONE })}
            <input
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
            />
          </label>
        </div>
        <Problem message={problem} />
        <div className="gm-actions">
          <Button onClick={close}>{strings.common.cancel}</Button>
          <Button type="submit" kind="primary" disabled={ctx.busy}>
            {ctx.busy ? strings.common.saving : t.requestMarkAnswered}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function ResultView({
  ctx,
  takeBackOff,
  onTakeBack,
}: {
  ctx: ScreenContext;
  takeBackOff: string;
  onTakeBack: () => void;
}) {
  const result = ctx.state.result;
  if (result == null) return null;
  const criteria = ctx.call?.criteria ?? [];
  return (
    <div className="gm-stack-sm">
      <Callout
        tone={result.funded ? "green" : "slate"}
        icon={<Trophy size={18} aria-hidden />}
        title={result.funded ? t.resultFunded : t.resultNotFunded}
      >
        {fill(t.resultRecorded, {
          day: formatDay(result.decidedOn),
          by: signerName(ctx.state.people, result.by),
        })}
      </Callout>
      <dl className="gm-properties">
        {!result.funded && result.reason != null && (
          <div>
            <dt>{t.resultReasonLabel}</dt>
            <dd>{t.resultReasons[result.reason]}</dd>
          </div>
        )}
        {result.funded && result.amount != null && (
          <div>
            <dt>{t.resultAmount}</dt>
            <dd className="gm-money">
              {formatAmount(result.amount, ctx.call?.currency)}
            </dd>
          </div>
        )}
        {result.total != null && (
          <div>
            <dt>{t.resultTotal}</dt>
            <dd className="gm-money">{result.total}</dd>
          </div>
        )}
        {result.letterId != null && (
          <div>
            <dt>{t.letterLabel}</dt>
            <dd>
              {evidenceTitle(
                ctx.evidence.find((each) => each.id === result.letterId),
              )}
            </dd>
          </div>
        )}
      </dl>
      {result.points.length > 0 && (
        <div className="gm-app-table-wrap">
          <table className="gm-app-table">
            <thead>
              <tr>
                <th scope="col">{t.resultCriterion}</th>
                <th scope="col" className="gm-app-num">
                  {t.resultPoints}
                </th>
                <th scope="col">{t.resultComment}</th>
              </tr>
            </thead>
            <tbody>
              {result.points.map((each) => {
                const scored = criteria.find(
                  (criterion) => criterion.id === each.criterionId,
                );
                return (
                  <tr key={each.id}>
                    <th scope="row" data-label={t.resultCriterion}>
                      {scored?.name || scored?.number || t.criterionUnknown}
                    </th>
                    <td className="gm-app-num" data-label={t.resultPoints}>
                      {each.points == null
                        ? "—"
                        : scored?.maxPoints == null
                          ? each.points
                          : `${each.points} / ${scored.maxPoints}`}
                    </td>
                    <td data-label={t.resultComment}>{each.comment ?? ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="gm-actions">
        <Button disabled={takeBackOff !== "" || ctx.busy} onClick={onTakeBack}>
          {t.resultTakeBack}
        </Button>
      </div>
      <WhyOff text={takeBackOff} />
    </div>
  );
}

const RESULT_PROBLEMS: Record<ResultProblem, string> = {
  OUTCOME: t.resultOutcomeRequired,
  DAY: t.dayInvalid,
  REASON: t.resultReasonRequired,
  AMOUNT: t.amountInvalid,
  TOTAL: t.resultTotalInvalid,
  POINTS: t.resultPointsInvalid,
};

/** A decider records the funder's decision. A proposed result is accepted by recording it here. */
function ResultDialog({
  ctx,
  fromProposal,
  close,
}: {
  ctx: ScreenContext;
  fromProposal: boolean;
  close: () => void;
}) {
  const proposed = fromProposal ? (ctx.state.proposedResult ?? null) : null;
  const criteria = (ctx.call?.criteria ?? []).filter((each) => !each.gone);
  const [form, setForm] = useState<ResultForm>(() => ({
    funded: proposed === null ? null : true,
    reason: "",
    decidedDay: inZone(ctx.now, OUR_ZONE).day,
    amount: proposed?.amount == null ? "" : String(proposed.amount),
    total: "",
    points: criteria.map((each) => ({
      criterionId: each.id,
      points: "",
      comment: "",
    })),
  }));
  const [letterId, setLetterId] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const set = (change: Partial<ResultForm>) =>
    setForm((before) => ({ ...before, ...change }));

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    const input = resultInput(form, generateId);
    if (!input.ok) {
      setProblem(RESULT_PROBLEMS[input.problem]);
      return;
    }
    const sent = await ctx.run(
      GrantApplication.actions.recordResult({
        ...input.value,
        ...(letterId === "" ? {} : { letterId }),
      }),
    );
    if (sent.ok) close();
    else setProblem(sent.message);
  }

  return (
    <Dialog title={t.recordResult} close={close}>
      <form className="gm-stack" onSubmit={(event) => void save(event)}>
        <p className="gm-note">{t.resultDialogNote}</p>
        <fieldset className="gm-fieldset">
          <legend>{t.resultOutcomeLabel}</legend>
          <label className="gm-check">
            <input
              type="radio"
              name="gm-app-outcome"
              checked={form.funded === true}
              onChange={() => set({ funded: true })}
            />
            {t.resultFunded}
          </label>
          <label className="gm-check">
            <input
              type="radio"
              name="gm-app-outcome"
              checked={form.funded === false}
              onChange={() => set({ funded: false })}
            />
            {t.resultNotFunded}
          </label>
        </fieldset>
        {form.funded === false && (
          <label>
            {t.resultReasonLabel}
            <select
              value={form.reason}
              onChange={(event) =>
                set({ reason: event.target.value as ResultForm["reason"] })
              }
            >
              <option value="">{t.resultReasonChoose}</option>
              {REASONS.map((each) => (
                <option key={each} value={each}>
                  {t.resultReasons[each]}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="gm-grid-two">
          <label>
            {t.resultDecidedDay}
            <input
              type="date"
              value={form.decidedDay}
              onChange={(event) => set({ decidedDay: event.target.value })}
            />
          </label>
          {form.funded !== false && (
            <label>
              {fill(t.resultAmountIn, {
                currency: ctx.call?.currency ?? "EUR",
              })}
              <input
                type="text"
                inputMode="decimal"
                value={form.amount}
                onChange={(event) => set({ amount: event.target.value })}
              />
            </label>
          )}
        </div>
        <label>
          {t.resultTotal}
          <input
            type="text"
            inputMode="decimal"
            value={form.total}
            onChange={(event) => set({ total: event.target.value })}
          />
        </label>
        {form.points.length > 0 && (
          <fieldset className="gm-fieldset">
            <legend>{t.resultPointsHeading}</legend>
            {form.points.map((each, index) => {
              const scored = criteria.find(
                (criterion) => criterion.id === each.criterionId,
              );
              const change = (next: Partial<typeof each>) =>
                set({
                  points: form.points.map((before, at) =>
                    at === index ? { ...before, ...next } : before,
                  ),
                });
              return (
                <div key={each.criterionId} className="gm-app-points">
                  <strong>
                    {scored?.name || scored?.number || t.criterionUnknown}
                  </strong>
                  <label>
                    {scored?.maxPoints == null
                      ? t.resultPoints
                      : fill(t.resultPointsOf, { max: scored.maxPoints })}
                    <input
                      type="text"
                      inputMode="decimal"
                      value={each.points}
                      onChange={(event) =>
                        change({ points: event.target.value })
                      }
                    />
                  </label>
                  <label>
                    {t.resultComment}
                    <input
                      type="text"
                      value={each.comment}
                      onChange={(event) =>
                        change({ comment: event.target.value })
                      }
                    />
                  </label>
                </div>
              );
            })}
          </fieldset>
        )}
        <LetterSelect ctx={ctx} value={letterId} onChange={setLetterId} />
        <Problem message={problem} />
        <div className="gm-actions">
          <Button onClick={close}>{strings.common.cancel}</Button>
          <Button type="submit" kind="primary" disabled={ctx.busy}>
            {ctx.busy ? strings.common.saving : t.recordResult}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** After a win: how long the grant contract says the files must be kept. */
function KeepFiles({ ctx }: { ctx: ScreenContext }) {
  const stored = dayPart(ctx.state.keepFilesUntil);
  const [day, setDay] = useState(stored);
  const [problem, setProblem] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    if (!isDayString(day)) {
      setProblem(t.dayInvalid);
      return;
    }
    const sent = await ctx.run(
      GrantApplication.actions.setKeepFilesUntil({ date: toMidnightUtc(day) }),
    );
    if (!sent.ok) setProblem(sent.message);
  }

  return (
    <section className="gm-stack-sm">
      <h3>{t.keepFilesHeading}</h3>
      <p className="gm-note">
        {stored === ""
          ? t.keepFilesNotSet
          : fill(t.keepFilesSet, { day: formatDay(ctx.state.keepFilesUntil) })}
      </p>
      <form className="gm-inline-form" onSubmit={(event) => void save(event)}>
        <label>
          {t.keepFilesLabel}
          <input
            type="date"
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
        </label>
        <Button
          type="submit"
          kind="primary"
          disabled={
            ctx.busy ||
            ctx.allowed.person !== null ||
            day === "" ||
            day === stored
          }
        >
          {strings.common.save}
        </Button>
      </form>
      <Problem message={problem} />
    </section>
  );
}

function LessonDialog({
  ctx,
  lesson,
  close,
}: {
  ctx: ScreenContext;
  lesson: Lesson | null;
  close: () => void;
}) {
  const [text, setText] = useState(lesson?.text ?? "");
  // One choice says what the lesson is about: an item, a criterion, or the whole application.
  const [about, setAbout] = useState(
    lesson?.requirementId != null
      ? `R:${lesson.requirementId}`
      : lesson?.criterionId != null
        ? `C:${lesson.criterionId}`
        : "",
  );
  const [problem, setProblem] = useState<string | null>(null);
  const asked = ctx.items.filter((each) => each.asker === "CALL" && each.known);
  const criteria = ctx.call?.criteria ?? [];

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    if (text.trim() === "") {
      setProblem(t.lessonTextRequired);
      return;
    }
    const sent = await ctx.run(
      GrantApplication.actions.setLesson({
        id: lesson?.id ?? generateId(),
        text: text.trim(),
        ...(about.startsWith("R:") ? { requirementId: about.slice(2) } : {}),
        ...(about.startsWith("C:") ? { criterionId: about.slice(2) } : {}),
      }),
    );
    if (sent.ok) close();
    else setProblem(sent.message);
  }

  return (
    <Dialog title={lesson === null ? t.lessonAdd : t.lessonEdit} close={close}>
      <form className="gm-stack" onSubmit={(event) => void save(event)}>
        <label>
          {t.lessonText}
          <textarea
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <label>
          {t.lessonAbout}
          <select
            value={about}
            onChange={(event) => setAbout(event.target.value)}
          >
            <option value="">{t.lessonAboutAll}</option>
            {asked.length > 0 && (
              <optgroup label={t.rowsHeading}>
                {asked.map((each) => (
                  <option key={each.row.id} value={`R:${each.row.askedById}`}>
                    {itemLine(each)}
                  </option>
                ))}
              </optgroup>
            )}
            {criteria.length > 0 && (
              <optgroup label={t.resultPointsHeading}>
                {criteria.map((each) => (
                  <option key={each.id} value={`C:${each.id}`}>
                    {each.name || each.number}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <Problem message={problem} />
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

export function SubmissionActions({ ctx }: { ctx: ScreenContext }) {
  const [open, setOpen] = useState<"RESULT" | "REQUEST" | null>(null);
  const close = () => setOpen(null);
  return (
    <div className="gm-actions">
      <Button
        kind="primary"
        disabled={ctx.busy || ctx.allowed.recordResult !== null}
        onClick={() => setOpen("RESULT")}
      >
        {t.recordResult}
      </Button>
      <Button
        disabled={ctx.busy || ctx.allowed.recordRequest !== null}
        onClick={() => setOpen("REQUEST")}
      >
        {t.recordFunderRequest}
      </Button>
      {open === "REQUEST" && (
        <RequestDialog ctx={ctx} request={null} close={close} />
      )}
      {open === "RESULT" && (
        <ResultDialog ctx={ctx} fromProposal={false} close={close} />
      )}
    </div>
  );
}
