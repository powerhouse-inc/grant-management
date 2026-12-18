/**
 * Give back to the vault (ADR 0043): after the funder's result, a person
 * sees exactly what would go to the knowledge vault, leaves out any part,
 * and approves. A job sends it; this panel then says how that went.
 */
import { useMemo, useState } from "react";
import { GrantApplication } from "document-models/grant-application";
import {
  CircleCheck,
  CircleMinus,
  Clock3,
  LibraryBig,
  ShieldAlert,
  TriangleAlert,
} from "lucide-react";
import { fill } from "../../lib/application/text.js";
import type { AllowedPerson } from "../../lib/application/types.js";
import {
  partContent,
  partKey,
  prepareWriteBack,
  type WriteBackDraft,
  type WriteBackInput,
} from "../../lib/application/write-back.js";
import {
  approvalInput,
  leftOutBefore,
  mayApproveAgain,
  writeBackStatus,
  type WriteBackStatus,
} from "../../lib/application/write-back-status.js";
import { formatDay, formatDayTime } from "../../lib/dates.js";
import {
  Badge,
  Button,
  Callout,
  MakerBadge,
  Panel,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import type { VocabEntry } from "../../ui/vocabulary.js";
import { VaultSourceTree } from "../vault/VaultSourceTree.js";
import type { ScreenContext } from "./context.js";
import { signerName } from "./labels.js";
import { Problem, WhyOff, offText } from "./parts.js";

const t = strings.application.writeBack;
const LEFT_OUT: VocabEntry = [t.leftOut, "slate", CircleMinus, t.leftOutNote];

type Approved = Exclude<
  WriteBackStatus,
  { kind: "HIDDEN" | "TO_APPROVE" }
>["approved"];

/** What the builder reads, from what the screen already holds. The job reads the same. */
function builderInput(
  ctx: Pick<ScreenContext, "applicationId" | "state" | "call" | "evidence">,
  companyName: string | null,
  keptFromModels: WriteBackInput["keptFromModels"],
): WriteBackInput {
  const { call } = ctx;
  return {
    applicationId: ctx.applicationId,
    application: ctx.state,
    call:
      call === null
        ? null
        : {
            title: call.title,
            funder: call.funder,
            requirements: call.requirements,
            criteria: call.criteria,
          },
    companyName,
    evidence: ctx.evidence.map((each) => ({
      id: each.id,
      title: each.state.title,
      kind: each.state.kind,
      confidential: each.state.confidential,
      personal: each.state.personal,
    })),
    keptFromModels,
  };
}

export function WriteBackPanel({
  ctx,
  hasVault,
  companyName,
  keptFromModels,
}: {
  ctx: ScreenContext;
  /** Whether the drive's settings name a knowledge vault. */
  hasVault: boolean;
  /** The name of the company we apply as, as the job reads it. */
  companyName: string | null;
  /** What the settings keep from models: none of it goes to the vault. */
  keptFromModels: WriteBackInput["keptFromModels"];
}) {
  const { state, call, evidence, applicationId } = ctx;
  const status = writeBackStatus(state, hasVault, ctx.now);
  const draft = useMemo(
    () =>
      prepareWriteBack(
        builderInput(
          { applicationId, state, call, evidence },
          companyName,
          keptFromModels,
        ),
      ),
    [applicationId, state, call, evidence, companyName, keptFromModels],
  );

  if (status.kind === "HIDDEN") return null;
  const people = state.people;
  const approved = status.kind === "TO_APPROVE" ? null : status.approved;
  return (
    <Panel className="gm-stack gm-app-section">
      <h2 id="gm-app-write-back" tabIndex={-1}>
        {t.heading}
      </h2>
      <StatusNote status={status} people={people} />
      {status.kind === "SENT" && approved?.sourceId != null && (
        <VaultSourceTree sourceId={approved.sourceId} title={approved.title} />
      )}
      {approved === null || mayApproveAgain(status) ? (
        <Chooser
          ctx={ctx}
          draft={draft}
          approved={approved}
          // A new approval starts from the last one, so remount on each.
          key={approved?.approvedAt ?? ""}
        />
      ) : (
        <WhatWasSent approved={approved} sent={status.kind === "SENT"} />
      )}
    </Panel>
  );
}

/** Where the write-back stands: waiting, failed, not sent, or sent. */
function StatusNote({
  status,
  people,
}: {
  status: WriteBackStatus;
  people: readonly AllowedPerson[];
}) {
  if (status.kind === "HIDDEN" || status.kind === "TO_APPROVE") {
    return (
      <>
        <p>{t.intro}</p>
        <p className="gm-note">{t.never}</p>
      </>
    );
  }
  const approved = status.approved;
  const who = signerName(people, approved.approvedBy) || t.someone;
  const when = formatDayTime(approved.approvedAt);
  switch (status.kind) {
    case "WAITING":
      return status.request === "NOT_FINISHED" ? (
        <Callout
          tone="amber"
          role="status"
          icon={<TriangleAlert size={18} aria-hidden />}
          title={t.notFinished}
        >
          {fill(t.notFinishedBody, { who, when })}
        </Callout>
      ) : (
        <Callout
          tone={status.request === "SLOW" ? "amber" : "blue"}
          role="status"
          icon={<Clock3 size={18} aria-hidden />}
          title={status.request === "SLOW" ? t.slow : t.waiting}
        >
          {fill(t.waitingBody, { who, when })}
        </Callout>
      );
    case "FAILED":
      return (
        <Callout
          tone="red"
          role="alert"
          icon={<ShieldAlert size={18} aria-hidden />}
          title={t.failed}
        >
          {fill(t.failedBody, {
            when: formatDayTime(status.at),
            problem: status.problem,
          })}
        </Callout>
      );
    case "NOT_SENT":
      return (
        <Callout
          tone="amber"
          icon={<TriangleAlert size={18} aria-hidden />}
          title={t.notSent}
        >
          {fill(t.notSentBody, { who, when })}
        </Callout>
      );
    case "SENT":
      return (
        <Callout
          tone="green"
          icon={<CircleCheck size={18} aria-hidden />}
          title={fill(t.sent, { day: formatDay(status.sentAt), who })}
        >
          {t.sentBody}
        </Callout>
      );
  }
}

/** The approved text, exactly as it went or will go. */
function WhatWasSent({
  approved,
  sent,
}: {
  approved: Approved;
  sent: boolean;
}) {
  return (
    <details className="gm-app-details">
      <summary>{sent ? t.sentWhat : t.approvedWhat}</summary>
      <div className="gm-app-give-text">
        <strong>{approved.title}</strong>
        {"\n\n"}
        {approved.header}
      </div>
      <ul className="gm-app-plain gm-stack-sm gm-app-give-sent">
        {approved.parts.map((part) => (
          <li key={partKey(part)} className="gm-app-give-part">
            <div className="gm-app-give-head">
              <span className="gm-app-break">{t.kinds[part.kind]}</span>
              {part.byAi && <MakerBadge value="MODEL" />}
            </div>
            <div className="gm-app-give-text">{partContent(part)}</div>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Every part that may go, each with a box to leave it out, and the approval. */
function Chooser({
  ctx,
  draft,
  approved,
}: {
  ctx: ScreenContext;
  draft: WriteBackDraft | null;
  approved: Approved | null;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const callLoading = ctx.state.callId != null && ctx.call === null;

  if (callLoading) return <p className="gm-note">{t.loading}</p>;
  if (draft === null) return <p className="gm-note">{t.nothingToSend}</p>;
  if (draft.blocked !== null) {
    return (
      <Callout tone="amber" icon={<ShieldAlert size={18} aria-hidden />}>
        {t.blocked[draft.blocked]}
      </Callout>
    );
  }
  if (draft.parts.length === 0) {
    return <p className="gm-note">{t.nothingToSend}</p>;
  }

  const leftOut = chosen ?? leftOutBefore(draft, approved);
  const sending = draft.parts.length - leftOut.size;
  const personOff = offText(ctx.allowed.person, "row", ctx.state.people);

  function toggle(key: string) {
    const next = new Set(leftOut);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setChosen(next);
    setProblem(null);
  }

  async function approve() {
    setProblem(null);
    if (draft === null) return;
    const input = approvalInput(draft, leftOut, new Date().toISOString());
    if (input === null) {
      setProblem(t.nothingChosen);
      return;
    }
    const sent = await ctx.run(
      GrantApplication.actions.approveWriteBack(input),
    );
    if (!sent.ok) setProblem(sent.message);
  }

  return (
    <div className="gm-stack">
      <section className="gm-stack-sm">
        <h3>{t.headerLabel}</h3>
        <p className="gm-note">{t.headerNote}</p>
        <div className="gm-app-give-text">
          <strong>{draft.title}</strong>
          {"\n\n"}
          {draft.header}
        </div>
      </section>

      <section className="gm-stack-sm">
        <h3>{t.partsLabel}</h3>
        <ul className="gm-app-plain gm-stack-sm">
          {draft.parts.map((part) => {
            const key = partKey(part);
            const out = leftOut.has(key);
            return (
              <li key={key} className="gm-app-give-part" data-left-out={out}>
                <div className="gm-app-give-head">
                  <label className="gm-check">
                    <input
                      type="checkbox"
                      checked={!out}
                      onChange={() => toggle(key)}
                    />
                    <span className="gm-app-break">
                      {t.kinds[part.kind]}: {part.heading}
                    </span>
                  </label>
                  {(part.byAi || out) && (
                    <span className="gm-row">
                      {part.byAi && <MakerBadge value="MODEL" />}
                      {out && <Badge entry={LEFT_OUT} />}
                    </span>
                  )}
                </div>
                {!out && (
                  <div className="gm-app-give-text">{partContent(part)}</div>
                )}
              </li>
            );
          })}
        </ul>
        {draft.withheld.length > 0 && (
          <div className="gm-note">
            <p>{t.withheld}</p>
            <ul className="gm-app-list">
              {draft.withheld.map((each, index) => (
                <li key={`${each.kind}:${each.fromId ?? ""}:${index}`}>
                  {t.kinds[each.kind]}: {t.withheldWhy[each.why]}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <div className="gm-stack-sm">
        <p className="gm-note" aria-live="polite">
          {fill(t.partsCount, {
            count: String(sending),
            total: String(draft.parts.length),
          })}{" "}
          {t.approvedNote}
        </p>
        <div className="gm-actions">
          <Button
            kind="primary"
            disabled={ctx.busy || ctx.allowed.person !== null || sending === 0}
            onClick={() => void approve()}
          >
            <LibraryBig size={16} aria-hidden />
            {ctx.busy
              ? t.approving
              : approved === null
                ? t.approve
                : t.approveAgain}
          </Button>
        </div>
        {sending === 0 && <p className="gm-note">{t.nothingChosen}</p>}
        <WhyOff text={personOff} />
        <Problem message={problem} />
      </div>
    </div>
  );
}
