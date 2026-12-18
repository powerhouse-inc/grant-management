import { useEditorFileDrop } from "@powerhousedao/reactor-browser";
import { useEffect, useId, useRef, useState } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import {
  Bot,
  Check,
  ChevronDown,
  CalendarClock,
  CircleCheck,
  Clock3,
  FileDiff,
  FilePenLine,
  Quote,
  ShieldAlert,
  ShieldOff,
  Sparkles,
  TriangleAlert,
  Upload,
  X,
} from "lucide-react";
import {
  aiRules,
  applicationStages,
  callStatuses,
  companySizes,
  conditionOutcomes,
  evidenceKinds,
  findingBlocking,
  findingStates,
  makers,
  requirementKinds,
  roles,
  rowStates,
  sourceProblems,
  stageLabel,
} from "./vocabulary.js";
import type {
  AiRule,
  ApplicationStage,
  CallStatus,
  CompanySize,
  ConditionOutcome,
  EvidenceKind,
  FindingState,
  Maker,
  RequirementKind,
  Role,
  RowState,
  SourceProblem,
  Tone,
  VocabEntry,
} from "./vocabulary.js";
import { strings } from "./strings.js";

/** Puts values into a "{name}" template. A value's own "$" stays as written. */
const fillIn = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

export function Badge({
  entry,
  labelOverride,
  dashed,
  iconOnly,
}: {
  entry: VocabEntry;
  labelOverride?: string;
  dashed?: boolean;
  /**
   * Shows the icon alone, as in a table column; the words stay for screen
   * readers and on hover. Always a solid circle, never dashed, so every
   * table's icons look alike; the opened card shows the dashed badge.
   */
  iconOnly?: boolean;
}) {
  const [label, tone, Icon] = entry;
  const text = labelOverride ?? label;
  return (
    <span
      className={
        "gm-badge" +
        (dashed && !iconOnly ? " gm-badge-dashed" : "") +
        (iconOnly ? " gm-badge-icon" : "")
      }
      data-tone={tone}
      title={iconOnly ? text : undefined}
    >
      <Icon size={14} aria-hidden />
      {iconOnly ? <span className="gm-visually-hidden">{text}</span> : text}
    </span>
  );
}

/** An item of the call that a newer version added or changed, with that version. */
export function ChangedBadge({
  version,
  iconOnly,
}: {
  version: number;
  iconOnly?: boolean;
}) {
  const text = fillIn(strings.common.changedInVersion, {
    version: String(version),
  });
  return (
    <span
      className={"gm-badge" + (iconOnly ? " gm-badge-icon" : "")}
      data-tone="amber"
      title={iconOnly ? text : undefined}
    >
      <FileDiff size={14} aria-hidden />
      {iconOnly ? <span className="gm-visually-hidden">{text}</span> : text}
    </span>
  );
}

export function StageBadge({
  value,
  role,
  decision,
}: {
  value: ApplicationStage;
  role?: Role;
  decision?: "funded" | "not_funded";
}) {
  return (
    <Badge
      entry={applicationStages[value]}
      labelOverride={stageLabel(value, role, decision)}
    />
  );
}

export function RowStateBadge({
  value,
  iconOnly,
}: {
  value: RowState;
  iconOnly?: boolean;
}) {
  return (
    <Badge
      entry={rowStates[value]}
      dashed={value === "DRAFTED" || value === "ASKED"}
      iconOnly={iconOnly}
    />
  );
}

export function ConditionOutcomeBadge({
  value,
  iconOnly,
}: {
  value: ConditionOutcome;
  iconOnly?: boolean;
}) {
  return (
    <Badge
      entry={conditionOutcomes[value]}
      dashed={value === "NOT_KNOWN" || value === "TO_DECLARE"}
      iconOnly={iconOnly}
    />
  );
}

export function MakerBadge({
  value,
  iconOnly,
}: {
  value: Maker;
  iconOnly?: boolean;
}) {
  return <Badge entry={makers[value]} iconOnly={iconOnly} />;
}

export function AiRuleBadge({ value }: { value: AiRule }) {
  return <Badge entry={aiRules[value]} />;
}

export function FindingStateBadge({ value }: { value: FindingState }) {
  return <Badge entry={findingStates[value]} />;
}

export function CallStatusBadge({ value }: { value: CallStatus }) {
  return <Badge entry={callStatuses[value]} />;
}

export function SourceProblemBadge({ value }: { value: SourceProblem }) {
  return <Badge entry={sourceProblems[value]} />;
}

export function RoleBadge({ value }: { value: Role }) {
  return <Badge entry={roles[value]} />;
}

export function RequirementKindBadge({ value }: { value: RequirementKind }) {
  return <Badge entry={requirementKinds[value]} />;
}

export function EvidenceKindBadge({ value }: { value: EvidenceKind }) {
  return <Badge entry={evidenceKinds[value]} />;
}

export function CompanySizeBadge({ value }: { value: CompanySize }) {
  return <Badge entry={companySizes[value]} />;
}

export function Button({
  kind = "secondary",
  iconOnly = false,
  className = "",
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: "primary" | "secondary" | "quiet" | "danger";
  iconOnly?: boolean;
}) {
  return (
    <button
      type="button"
      className={"gm-btn " + className}
      data-kind={kind}
      data-icon-only={iconOnly || undefined}
      {...rest}
    />
  );
}

export function Segment({
  items,
  value,
  change,
  label,
}: {
  items: readonly string[];
  value: string;
  change: (value: string) => void;
  label: string;
}) {
  return (
    <div className="gm-segment" role="group" aria-label={label}>
      {items.map((name) => (
        <button
          type="button"
          key={name}
          aria-pressed={name === value}
          onClick={() => change(name)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

/** Whether a pointer event fell on a dialog's backdrop: outside its box. */
function outside(
  dialog: HTMLElement,
  event: { clientX: number; clientY: number },
): boolean {
  const box = dialog.getBoundingClientRect();
  return (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  );
}

export function Dialog({
  title,
  close,
  children,
  wide = false,
  closeOnOutsideClick = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  /** For a file or a page that needs the room. */
  wide?: boolean;
  /** Closes on a click outside it. Only for dialogs that hold nothing to lose. */
  closeOnOutsideClick?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const id = useId();
  useEffect(() => {
    const el = ref.current!;
    const opener = document.activeElement;
    el.showModal();
    return () => {
      if (el.open) el.close();
      const restore =
        opener instanceof HTMLElement && opener.isConnected
          ? opener
          : document.querySelector<HTMLElement>(".ds-content h1");
      restore?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className={wide ? "gm-dialog gm-dialog--wide" : "gm-dialog"}
      onMouseDown={(event) => {
        pressedOutside.current =
          closeOnOutsideClick && outside(event.currentTarget, event);
      }}
      onClick={(event) => {
        // A press that began inside, such as dragging an image, never closes it.
        if (
          pressedOutside.current &&
          event.target === event.currentTarget &&
          outside(event.currentTarget, event)
        )
          close();
        pressedOutside.current = false;
      }}
    >
      <div className="gm-between">
        <h2 id={id}>{title}</h2>
        <Button
          iconOnly
          kind="quiet"
          aria-label={strings.shell.closeDialog}
          onClick={close}
        >
          <X />
        </Button>
      </div>
      {children}
    </dialog>
  );
}

export function Callout({
  tone,
  icon,
  title,
  children,
  action,
  role,
}: {
  tone: Tone;
  icon?: ReactNode;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  role?: "alert" | "status";
}) {
  return (
    <div className="gm-callout" data-tone={tone} role={role}>
      {icon && <span className="gm-callout-icon">{icon}</span>}
      <div className="gm-callout-body">
        {title && <strong>{title}</strong>}
        <div>{children}</div>
      </div>
      {action && <div className="gm-callout-action">{action}</div>}
    </div>
  );
}

export function Panel({
  unconfirmed,
  className = "",
  children,
}: {
  unconfirmed?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={
        "gm-panel " + (unconfirmed ? "gm-unconfirmed " : "") + className
      }
      data-confirmed={unconfirmed ? "false" : "true"}
    >
      {children}
    </section>
  );
}

export type Citation = {
  kind: string;
  page?: string;
  quote: string;
  dateSeen: string;
  maker?: Maker;
};

export function SourceCitation({ citation }: { citation: Citation }) {
  return (
    <figure className="gm-citation">
      <figcaption className="gm-between gm-citation-head">
        <span className="gm-row">
          <Quote size={14} aria-hidden />
          <strong>{citation.kind}</strong>
          {citation.page && (
            <span className="gm-note">
              {strings.common.pageLabel} {citation.page}
            </span>
          )}
        </span>
        <span className="gm-row gm-citation-meta">
          {citation.maker && <MakerBadge value={citation.maker} />}
          <span className="gm-note">
            {strings.common.seenOn} {citation.dateSeen}
          </span>
        </span>
      </figcaption>
      <blockquote>“{citation.quote}”</blockquote>
    </figure>
  );
}

export function ConfirmationMarker({
  confirmed,
  confirmedBy,
  confirmedDate,
  maker,
  editedBy,
  editedDate,
  unconfirmedLabel,
}: {
  confirmed: boolean;
  confirmedBy?: string;
  confirmedDate?: string;
  maker?: Maker;
  editedBy?: string;
  editedDate?: string;
  unconfirmedLabel?: string;
}) {
  return (
    <div className="gm-row gm-wrap-row">
      {confirmed ? (
        <span className="gm-badge" data-tone="green">
          <CircleCheck size={14} aria-hidden />
          {strings.common.confirmed}
          {confirmedBy ? ` · ${confirmedBy}` : ""}
          {confirmedDate ? ` · ${confirmedDate}` : ""}
        </span>
      ) : (
        <span className="gm-badge gm-badge-dashed" data-tone="amber">
          <Clock3 size={14} aria-hidden />
          {unconfirmedLabel ?? strings.common.unconfirmed}
        </span>
      )}
      {maker && <MakerBadge value={maker} />}
      {maker === "MODEL" && editedBy && (
        <span className="gm-note">
          {strings.common.aiEditedNote} {editedBy}
          {editedDate ? ` · ${editedDate}` : ""}
        </span>
      )}
    </div>
  );
}

export type DeadlineInfo = {
  kind: "dated" | "no_time" | "no_deadline";
  funderTime?: string;
  ourTime?: string;
  dateOnly?: string;
  funderZone?: string;
  ourZone?: string;
  daysLeft?: number;
};

export function DeadlineDisplay({
  deadline,
  compact,
}: {
  deadline: DeadlineInfo;
  compact?: boolean;
}) {
  if (deadline.kind === "no_deadline") {
    return (
      <div className={"gm-deadline" + (compact ? " gm-deadline-compact" : "")}>
        <span className="gm-badge" data-tone="slate">
          <CalendarClock size={14} aria-hidden />
          {strings.common.noDeadline}
        </span>
        {!compact && (
          <span className="gm-note">{strings.common.noDeadlineNote}</span>
        )}
      </div>
    );
  }

  const days = deadline.daysLeft;
  const daysTone: Tone =
    days === undefined
      ? "slate"
      : days < 0
        ? "red"
        : days <= 14
          ? "amber"
          : "blue";
  const daysText =
    days === undefined
      ? ""
      : days < 0
        ? `${Math.abs(days)} ${Math.abs(days) === 1 ? strings.common.dayOverdue : strings.common.daysOverdue}`
        : days === 0
          ? strings.common.dueToday
          : `${days} ${days === 1 ? strings.common.dayLeft : strings.common.daysLeft}`;

  return (
    <div className={"gm-deadline" + (compact ? " gm-deadline-compact" : "")}>
      <div className="gm-deadline-times">
        {deadline.kind === "no_time" ? (
          <>
            <span>
              <strong>{deadline.dateOnly}</strong> ·{" "}
              <em>{strings.common.timeNotGiven}</em>
            </span>
            <span className="gm-note">
              {deadline.funderZone === deadline.ourZone
                ? `${strings.common.timeZone}: ${deadline.funderZone}`
                : `${strings.common.funderTime}: ${deadline.funderZone} · ${strings.common.ourTime}: ${deadline.ourZone}`}
            </span>
          </>
        ) : deadline.funderTime === deadline.ourTime ? (
          // The two times name their zone, so equal text means one zone.
          <span>
            <span className="gm-note">{strings.common.bothTime}: </span>
            <strong>{deadline.funderTime}</strong>
          </span>
        ) : (
          <>
            <span>
              <span className="gm-note">{strings.common.funderTime}: </span>
              <strong>{deadline.funderTime}</strong>
            </span>
            <span>
              <span className="gm-note">{strings.common.ourTime}: </span>
              <strong>{deadline.ourTime}</strong>
            </span>
          </>
        )}
      </div>
      {daysText && (
        <span className="gm-badge" data-tone={daysTone}>
          <Clock3 size={14} aria-hidden />
          {daysText}
        </span>
      )}
    </div>
  );
}

export type StageStep = {
  stage: ApplicationStage;
  date?: string;
};

export function StageTracker({
  steps,
  current,
  role,
  decision,
}: {
  steps: StageStep[];
  current: ApplicationStage;
  role?: Role;
  decision?: "funded" | "not_funded";
}) {
  const activeIndex = steps.findIndex((s) => s.stage === current);
  return (
    <ol className="gm-stages" aria-label={strings.application.stagesHeading}>
      {steps.map((step, index) => {
        const state =
          index < activeIndex
            ? "done"
            : index === activeIndex
              ? "current"
              : "upcoming";
        const [, , Icon] = applicationStages[step.stage];
        return (
          <li
            key={step.stage}
            className="gm-stage"
            data-state={state}
            aria-current={state === "current" ? "step" : undefined}
          >
            <div className="gm-stage-head">
              <span className="gm-stage-dot" aria-hidden>
                <Icon size={14} />
              </span>
              <strong>
                {stageLabel(
                  step.stage,
                  role,
                  step.stage === "DECIDED" ? decision : undefined,
                )}
              </strong>
            </div>
            <span className="gm-note">{step.date ?? "—"}</span>
          </li>
        );
      })}
    </ol>
  );
}

export type ConditionItem = {
  number: number;
  title: string;
  outcome: ConditionOutcome;
  confirmed: boolean;
  confirmedBy?: string;
  confirmedDate?: string;
  proof: string;
  proofSource: string;
  proofDate: string;
  maker: Maker;
  citation: Citation;
};

export function ConditionRow({
  item,
  onJudge,
}: {
  item: ConditionItem;
  onJudge?: (outcome: ConditionOutcome) => void;
}) {
  return (
    <article
      className={"gm-condition" + (item.confirmed ? "" : " gm-unconfirmed")}
      data-confirmed={item.confirmed ? "true" : "false"}
    >
      <div className="gm-between gm-condition-head">
        <div className="gm-row">
          <span className="gm-num">{String(item.number).padStart(2, "0")}</span>
          <h3>{item.title}</h3>
        </div>
        <ConditionOutcomeBadge value={item.outcome} />
      </div>
      <ConfirmationMarker
        confirmed={item.confirmed}
        confirmedBy={item.confirmedBy}
        confirmedDate={item.confirmedDate}
        maker={item.maker}
      />
      <p className="gm-condition-proof">
        {item.proof}{" "}
        <span className="gm-note">
          ({item.proofSource} · {item.proofDate})
        </span>
      </p>
      <SourceCitation citation={item.citation} />
      {onJudge && (
        <div className="gm-condition-actions">
          <span className="gm-note">{strings.call.judgeLabel}:</span>
          <div className="gm-row gm-wrap-row">
            {(
              [
                "MET",
                "NOT_MET",
                "NOT_KNOWN",
                "TO_DECLARE",
              ] as ConditionOutcome[]
            ).map((outcome) => (
              <Button
                key={outcome}
                kind={
                  item.outcome === outcome && item.confirmed
                    ? "primary"
                    : "secondary"
                }
                onClick={() => onJudge(outcome)}
              >
                {conditionOutcomes[outcome][0]}
              </Button>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}

export type AppRequirementRow = {
  id: string;
  title: string;
  kind: RequirementKind;
  state: RowState;
  maker: Maker;
  source: string;
  date: string;
  confirmedBy?: string;
  confirmedDate?: string;
  editedBy?: string;
  editedDate?: string;
  content: string;
  question?: {
    askedOf: string;
    prompt: string;
    citation: Citation;
  };
};

export function ApplicationRowCard({
  row,
  aiRule,
  aiPaused,
  onAnswer,
  onConfirm,
  onEdit,
  onDraftAi,
}: {
  row: AppRequirementRow;
  aiRule: AiRule;
  aiPaused?: boolean;
  onAnswer?: (answer: string) => void;
  onConfirm?: () => void;
  onEdit?: (nextText: string) => void;
  onDraftAi?: () => void;
}) {
  const [answer, setAnswer] = useState("");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(row.content);
  const isConfirmed = row.state === "CONFIRMED" || row.state === "NOT_NEEDED";
  const isUnconfirmed = row.state === "DRAFTED" || row.state === "ASKED";

  return (
    <article
      className={"gm-req-row" + (isUnconfirmed ? " gm-unconfirmed" : "")}
      data-confirmed={isConfirmed ? "true" : "false"}
    >
      <div className="gm-between">
        <div className="gm-row gm-wrap-row">
          <RequirementKindBadge value={row.kind} />
          <h3>{row.title}</h3>
        </div>
        <RowStateBadge value={row.state} />
      </div>

      <ConfirmationMarker
        confirmed={row.state === "CONFIRMED"}
        confirmedBy={row.confirmedBy}
        confirmedDate={row.confirmedDate}
        maker={row.maker}
        editedBy={row.editedBy}
        editedDate={row.editedDate}
        unconfirmedLabel={
          row.state === "DRAFTED"
            ? strings.common.draftedUnconfirmed
            : row.state === "NOT_NEEDED"
              ? rowStates.NOT_NEEDED[0]
              : strings.common.unconfirmed
        }
      />

      <p className="gm-note">
        {row.source} · {row.date}
      </p>

      {row.state === "ASKED" && row.question ? (
        <div className="gm-question-box">
          <div className="gm-between">
            <strong>{strings.application.questionHeading}</strong>
            <span className="gm-note">
              {fillIn(strings.application.questionFor, {
                name: row.question.askedOf,
              })}
            </span>
          </div>
          <p className="gm-question-prompt">{row.question.prompt}</p>
          <SourceCitation citation={row.question.citation} />
          {aiRule === "BANNED" && (
            <p className="gm-callout" data-tone="red">
              <ShieldOff size={16} aria-hidden />
              {strings.aiBanner.bannedReminder}
            </p>
          )}
          {onAnswer && (
            <div className="gm-stack-sm">
              <label>
                {strings.application.answerLabel}
                <textarea
                  rows={3}
                  value={answer}
                  placeholder={strings.application.answerPlaceholder}
                  onChange={(e) => setAnswer(e.target.value)}
                />
              </label>
              <div className="gm-actions">
                <Button
                  kind="primary"
                  disabled={!answer.trim()}
                  onClick={() => {
                    onAnswer(answer.trim());
                    setAnswer("");
                  }}
                >
                  {strings.application.saveAnswer}
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : editing ? (
        <div className="gm-stack-sm">
          {row.maker === "MODEL" && (
            <p className="gm-note">
              <Bot size={14} aria-hidden /> Editing an AI statement keeps its
              “Written by AI” mark visible.
            </p>
          )}
          {aiRule === "BANNED" && (
            <p className="gm-callout" data-tone="red">
              <ShieldOff size={16} aria-hidden />
              {strings.aiBanner.bannedReminder}
            </p>
          )}
          <label>
            {row.title}
            <textarea
              rows={3}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </label>
          <div className="gm-actions">
            <Button onClick={() => setEditing(false)}>
              {strings.common.cancel}
            </Button>
            <Button
              kind="primary"
              disabled={!draft.trim()}
              onClick={() => {
                onEdit?.(draft.trim());
                setEditing(false);
              }}
            >
              {strings.application.saveEdit}
            </Button>
          </div>
        </div>
      ) : (
        <p className="gm-req-content">{row.content}</p>
      )}

      {row.state !== "ASKED" && row.state !== "NOT_NEEDED" && !editing && (
        <div className="gm-actions">
          {onEdit && (
            <Button
              onClick={() => {
                setDraft(row.content);
                setEditing(true);
              }}
            >
              <FilePenLine size={15} aria-hidden />
              {strings.application.editItem}
            </Button>
          )}
          {onDraftAi && aiRule !== "BANNED" && row.state === "OPEN" && (
            <Button disabled={aiPaused} onClick={onDraftAi}>
              <Sparkles size={15} aria-hidden />
              {strings.application.draftWithAi}
            </Button>
          )}
          {onConfirm && row.state !== "CONFIRMED" && (
            <Button kind="primary" onClick={onConfirm}>
              <CircleCheck size={15} aria-hidden />
              {strings.application.confirmRow}
            </Button>
          )}
        </div>
      )}
    </article>
  );
}

export type FindingItem = {
  id: string;
  title: string;
  detail: string;
  state: FindingState;
  blocking: boolean;
  maker: Maker;
  date: string;
  citation: Citation;
  dismissReason?: string;
};

export function FindingCard({
  finding,
  onFix,
  onDismiss,
}: {
  finding: FindingItem;
  onFix?: () => void;
  onDismiss?: (reason: string) => void;
}) {
  const [dismissing, setDismissing] = useState(false);
  const [reason, setReason] = useState("");
  const activeBlock = finding.blocking && finding.state === "OPEN";

  return (
    <article
      className={"gm-finding" + (activeBlock ? " gm-finding-blocking" : "")}
    >
      <div className="gm-between">
        <div className="gm-row gm-wrap-row">
          <FindingStateBadge value={finding.state} />
          {activeBlock && <Badge entry={findingBlocking} />}
          <MakerBadge value={finding.maker} />
        </div>
        <span className="gm-note">{finding.date}</span>
      </div>
      <h3>{finding.title}</h3>
      <p>{finding.detail}</p>
      <SourceCitation citation={finding.citation} />
      {finding.state === "DISMISSED" && finding.dismissReason && (
        <p className="gm-note">
          <strong>{strings.application.dismissedReason}:</strong>{" "}
          {finding.dismissReason}
        </p>
      )}
      {finding.state === "OPEN" && (onFix || onDismiss) && (
        <>
          {dismissing ? (
            <div className="gm-stack-sm">
              <label>
                {strings.application.dismissReasonLabel}
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <div className="gm-actions">
                <Button onClick={() => setDismissing(false)}>
                  {strings.common.cancel}
                </Button>
                <Button
                  kind="primary"
                  disabled={!reason.trim()}
                  onClick={() => {
                    onDismiss?.(reason.trim());
                    setDismissing(false);
                    setReason("");
                  }}
                >
                  {strings.application.dismissFinding}
                </Button>
              </div>
            </div>
          ) : (
            <div className="gm-actions">
              {onDismiss && (
                <Button onClick={() => setDismissing(true)}>
                  {strings.application.dismissFinding}
                </Button>
              )}
              {onFix && (
                <Button kind="primary" onClick={onFix}>
                  {strings.application.markFixed}
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </article>
  );
}

export function AiRuleBanner({
  rule,
  citation,
}: {
  rule: AiRule;
  citation?: Citation;
}) {
  const config: Record<
    AiRule,
    { tone: Tone; title: string; body: string; icon: ReactNode }
  > = {
    BANNED: {
      tone: "red",
      title: strings.aiBanner.bannedTitle,
      body: strings.aiBanner.bannedBody,
      icon: <ShieldOff size={18} aria-hidden />,
    },
    DISCLOSE: {
      tone: "amber",
      title: strings.aiBanner.discloseTitle,
      body: strings.aiBanner.discloseBody,
      icon: <TriangleAlert size={18} aria-hidden />,
    },
    ALLOWED: {
      tone: "green",
      title: strings.aiBanner.allowedTitle,
      body: strings.aiBanner.allowedBody,
      icon: <CircleCheck size={18} aria-hidden />,
    },
    NOT_STATED: {
      tone: "slate",
      title: strings.aiBanner.notStatedTitle,
      body: strings.aiBanner.notStatedBody,
      icon: <ShieldAlert size={18} aria-hidden />,
    },
  };
  const info = config[rule];
  return (
    <div className="gm-ai-banner" data-tone={info.tone} data-rule={rule}>
      <div className="gm-ai-banner-head">
        <span className="gm-callout-icon">{info.icon}</span>
        <div className="gm-callout-body">
          <strong>{info.title}</strong>
          <p>{info.body}</p>
        </div>
        <AiRuleBadge value={rule} />
      </div>
      {citation && <SourceCitation citation={citation} />}
    </div>
  );
}

export type StepState = "DONE" | "CURRENT" | "LATER";

/**
 * One numbered step of a screen that walks a person through its work. The
 * head says where the step stands in a line; the body opens on the current
 * step and on demand. A closed body stays mounted, so typed text survives.
 */
export function StepSection({
  id,
  number,
  title,
  state,
  summary,
  open,
  onToggle,
  children,
}: {
  id: string;
  number: number;
  title: string;
  state: StepState;
  summary: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const bodyId = `${id}-body`;
  return (
    <section
      id={id}
      className="gm-step"
      data-state={state.toLowerCase()}
      data-open={open}
      aria-current={state === "CURRENT" ? "step" : undefined}
      tabIndex={-1}
    >
      <button
        type="button"
        className="gm-step-head"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
      >
        <span className="gm-step-dot" aria-hidden>
          {state === "DONE" ? <Check size={15} /> : number}
        </span>
        <span className="gm-step-titles">
          <span className="gm-step-title">
            <span className="gm-visually-hidden">{strings.steps[state]} </span>
            {title}
          </span>
          <span className="gm-step-summary">{summary}</span>
        </span>
        <ChevronDown className="gm-step-chevron" size={18} aria-hidden />
      </button>
      <div id={bodyId} className="gm-step-body gm-stack" hidden={!open}>
        {children}
      </div>
    </section>
  );
}

/** Whether a file's name ends in one of the kinds a picker's `accept` lists. */
export function acceptsFile(accept: string, name: string): boolean {
  const kinds = accept
    .split(",")
    .map((kind) => kind.trim().toLowerCase())
    .filter(Boolean);
  const lower = name.toLowerCase();
  return kinds.length === 0 || kinds.some((kind) => lower.endsWith(kind));
}

function sizeOf(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Where a person drops or chooses files. It takes files dropped on it or
 * chosen with the button, lists them, and shows each one's upload progress
 * (0 to 100) when given. Connect's own drop zone leaves drops on it alone.
 */
export function FileDrop({
  accept,
  multiple = false,
  files,
  onFiles,
  disabled = false,
  progress,
}: {
  /** File kinds with the dot, comma-separated, as an input's `accept`. */
  accept: string;
  multiple?: boolean;
  files: File[];
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  /** Upload progress by file name, 0 to 100. */
  progress?: Record<string, number>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [leftOut, setLeftOut] = useState<string[]>([]);
  const t = strings.fileDrop;

  const take = (chosen: File[]) => {
    if (disabled || chosen.length === 0) return;
    const fits = chosen.filter((file) => acceptsFile(accept, file.name));
    setLeftOut(
      chosen
        .filter((file) => !acceptsFile(accept, file.name))
        .map((file) => file.name),
    );
    if (fits.length === 0) return;
    if (!multiple) {
      onFiles(fits.slice(0, 1));
      return;
    }
    const same = (a: File, b: File) => a.name === b.name && a.size === b.size;
    onFiles([
      ...files,
      ...fits.filter((file) => !files.some((had) => same(had, file))),
    ]);
  };

  // No `accept` here: a file of another kind is reported, not silently dropped.
  const { dragProps, isDragOver } = useEditorFileDrop({ onFiles: take });

  return (
    <div className="gm-file-drop" data-disabled={disabled || undefined}>
      <div
        {...dragProps}
        className="gm-file-drop__zone"
        data-over={isDragOver || undefined}
      >
        <Upload size={20} aria-hidden="true" />
        <span>
          {isDragOver ? t.dropNow : multiple ? t.drop : t.dropOne}
          {!isDragOver && (
            <>
              {" "}
              {t.or}{" "}
              <button
                type="button"
                className="gm-link-button"
                disabled={disabled}
                onClick={() => input.current?.click()}
              >
                {multiple ? t.choose : t.chooseOne}
              </button>
            </>
          )}
        </span>
        <input
          ref={input}
          type="file"
          hidden
          multiple={multiple}
          accept={accept}
          disabled={disabled}
          onChange={(event) => {
            take(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </div>
      {leftOut.length > 0 && (
        <p className="gm-note" role="status">
          {strings.fileDrop.notAccepted.replace("{names}", leftOut.join(", "))}
        </p>
      )}
      {files.length > 0 && (
        <ul className="gm-file-drop__list" aria-label={t.chosen}>
          {files.map((file) => {
            const done = progress?.[file.name];
            return (
              <li key={`${file.name}-${file.size}`}>
                <span className="gm-file-drop__name">{file.name}</span>
                <span className="gm-note">{sizeOf(file.size)}</span>
                {done !== undefined ? (
                  <progress max={100} value={done} aria-label={file.name} />
                ) : (
                  <Button
                    kind="quiet"
                    iconOnly
                    disabled={disabled}
                    aria-label={t.remove.replace("{name}", file.name)}
                    onClick={() => onFiles(files.filter((had) => had !== file))}
                  >
                    <X size={16} aria-hidden="true" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
