import { DraftContext, draftKey } from "./RowDrafts.js";
import { useContext, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { generateId } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import { Plus, Sparkles } from "lucide-react";
import type { AskedItem } from "../../lib/application/call.js";
import { changeMarks } from "../../lib/application/call-changes.js";
import {
  blockers,
  groupFindings,
  openCount,
} from "../../lib/application/findings.js";
import { countRows, openQuestion } from "../../lib/application/rows.js";
import { deciderNames } from "../../lib/application/stages.js";
import { fill } from "../../lib/application/text.js";
import type {
  LimitUnit,
  RequirementKind,
} from "../../lib/application/types.js";
import {
  dayPart,
  formatDayTime,
  isDayString,
  requestState,
  toMidnightUtc,
} from "../../lib/dates.js";
import { readNumber } from "../../lib/numbers.js";
import {
  Button,
  Callout,
  ChangedBadge,
  Dialog,
  MakerBadge,
  Panel,
  RowStateBadge,
} from "../../ui/components.js";
import {
  ExpandableTable,
  type ExpandableTableHandle,
} from "../../ui/ExpandableTable.js";
import { strings } from "../../ui/strings.js";
import { aiRules, requirementKinds } from "../../ui/vocabulary.js";
import type { ScreenContext } from "./context.js";
import { PasteReminder, Problem, WhyOff, offText } from "./parts.js";
import { itemLabel, itemText } from "./labels.js";
import { RowCard } from "./RowCard.js";

const t = strings.application;

const KINDS = Object.keys(requirementKinds) as RequirementKind[];
const UNITS: LimitUnit[] = ["CHARACTERS", "WORDS", "PAGES"];

type ItemDialog =
  | { from: "LEAD" | "FUNDER"; item: null }
  | { from: "LEAD" | "FUNDER"; item: AskedItem };

const columns = [
  { key: "item", label: t.rowsTable.item },
  { key: "state", label: t.rowsTable.state, className: "gm-xt-fit" },
  { key: "by", label: t.rowsTable.writtenBy, className: "gm-xt-fit" },
  { key: "files", label: t.rowsTable.files, className: "gm-xt-fit" },
  { key: "findings", label: t.rowsTable.findings, className: "gm-xt-fit" },
];

/** Who wrote an item's answer: AI when any of its statements came from a model. */
function writtenBy(item: AskedItem) {
  const { statements } = item.row;
  if (statements.length === 0) return null;
  const byModel = statements.some((each) => each.madeBy === "MODEL");
  return <MakerBadge value={byModel ? "MODEL" : "PERSON"} iconOnly />;
}

function filesLine(count: number): string {
  if (count === 0) return "";
  return count === 1
    ? t.rowsTable.fileOne
    : fill(t.rowsTable.filesMany, { count });
}

/**
 * One line per item the call asks for, plus what the lead or the funder
 * asked for besides. Each line opens the item's card.
 */
export function RowsSection({
  ctx,
  table,
}: {
  ctx: ScreenContext;
  /** How the screen's links, such as "Go to item", open an item. */
  table: RefObject<ExpandableTableHandle | null>;
}) {
  const { state, items, allowed, run } = ctx;
  const { drafts } = useContext(DraftContext);
  const [dialog, setDialog] = useState<ItemDialog | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const counts = countRows(state.rows);
  const question = openQuestion(state, items);
  const groups = groupFindings(state.findings, state.rows);
  const marks = changeMarks(state, ctx.call?.requirements ?? []);
  const drafting = requestState(state.draftAskedAt, Date.parse(ctx.now));
  const draftOff = offText(allowed.requestDraft, "requestDraft", state.people);
  const leadOff = allowed.addLeadItem;
  const funderOff = allowed.addFunderItem;

  async function askForDraft() {
    setProblem(null);
    const result = await run(
      GrantApplication.actions.requestDraft({ at: new Date().toISOString() }),
    );
    if (!result.ok) setProblem(result.message);
  }

  return (
    <section className="gm-stack-sm gm-app-section">
      <div className="gm-between">
        <h2 id="gm-app-rows" tabIndex={-1}>
          {t.rowsHeading}
        </h2>
        <span className="gm-note">
          {fill(t.rowsCount, {
            confirmed: counts.confirmed,
            remaining: counts.remaining,
          })}
        </span>
      </div>

      {ctx.aiOffered ? (
        <div className="gm-stack-sm">
          {drafting === "WAITING" && (
            <Callout
              tone="purple"
              role="status"
              icon={<Sparkles size={18} aria-hidden />}
            >
              {t.draftWorking}
            </Callout>
          )}
          {drafting === "NONE" && state.draftStopped && (
            <Callout tone="amber" icon={<Sparkles size={18} aria-hidden />}>
              <strong>
                {strings.now.kinds.DRAFT_STOPPED} ·{" "}
                {formatDayTime(state.draftStopped.at)}
              </strong>{" "}
              {state.draftStopped.why}
            </Callout>
          )}
          {drafting === "LATE" && (
            <Callout
              tone="amber"
              icon={<Sparkles size={18} aria-hidden />}
              action={
                <Button disabled={ctx.busy} onClick={() => void askForDraft()}>
                  {strings.common.tryAgain}
                </Button>
              }
            >
              {t.draftDidNotFinish}
            </Callout>
          )}
          {drafting === "NONE" && allowed.requestDraft !== "STAGE" && (
            <div className="gm-actions">
              <Button
                disabled={draftOff !== "" || ctx.busy}
                onClick={() => void askForDraft()}
              >
                <Sparkles size={15} aria-hidden />
                {t.draftAsk}
              </Button>
            </div>
          )}
          {drafting === "NONE" && allowed.requestDraft !== "STAGE" && (
            <WhyOff text={draftOff} />
          )}
        </div>
      ) : (
        <p className="gm-note">
          {fill(t.draftNotOffered, { rule: aiRules[ctx.aiRule][0] })}{" "}
          {ctx.aiRule === "NOT_STATED"
            ? fill(t.aiWhoMayAllow, {
                names: deciderNames(state.people).join(", ") || t.why.nobody,
              })
            : ""}
        </p>
      )}
      <Problem message={problem} />

      {question !== null && (
        <div className="gm-row gm-wrap-row">
          {question.waiting > 0 && (
            <p className="gm-note">
              {fill(t.questionsWaiting, { count: question.waiting })}
            </p>
          )}
          <Button
            kind="quiet"
            onClick={() => table.current?.reveal(question.item.row.id)}
          >
            {t.rowsTable.toQuestion}
          </Button>
        </div>
      )}

      {items.length === 0 && (
        <Panel>
          <p className="gm-note">
            {state.role === "PARTNER" ? t.rowsNonePartner : t.rowsNone}
          </p>
        </Panel>
      )}

      {items.length > 0 && (
        <div className="gm-xt-wrap">
          <ExpandableTable
            ref={table}
            labelledBy="gm-app-rows"
            columns={columns}
            // The one question that waits starts open, so it is answered here.
            initiallyOpen={question === null ? [] : [question.item.row.id]}
            rows={items.map((item) => {
              const { row } = item;
              const findings = groups.byRow.get(row.id) ?? [];
              const open = openCount(findings);
              const blocking = openCount(blockers(findings));
              const change =
                item.asker === "CALL"
                  ? (marks.get(row.askedById) ?? null)
                  : null;
              return {
                id: row.id,
                cells: {
                  item: (
                    <>
                      {item.number !== null ? (
                        <span className="gm-num">{item.number}</span>
                      ) : (
                        <strong>{itemLabel(item)}</strong>
                      )}
                      <span className="gm-xt-text">{itemText(item)}</span>
                      {!row.mandatory && (
                        <span className="gm-note">{t.rowOptional}</span>
                      )}
                    </>
                  ),
                  state: (
                    <span className="gm-xt-facts">
                      <RowStateBadge value={row.state} iconOnly />
                      {drafts.has(draftKey(ctx.applicationId, row.id)) && (
                        <span className="gm-badge" data-tone="amber">
                          {t.unsaved}
                        </span>
                      )}
                      {change !== null && (
                        <ChangedBadge version={change.version} iconOnly />
                      )}
                    </span>
                  ),
                  by: writtenBy(item),
                  files: filesLine(row.evidenceIds.length),
                  findings:
                    open === 0 ? null : (
                      <span
                        className="gm-badge"
                        data-tone={blocking > 0 ? "red" : "amber"}
                      >
                        {blocking > 0
                          ? fill(t.rowsTable.blocking, { count: blocking })
                          : fill(t.rowsTable.open, { count: open })}
                      </span>
                    ),
                },
                detail: () => (
                  <RowCard
                    ctx={ctx}
                    item={item}
                    findings={findings}
                    isTheQuestion={question?.item.row.id === row.id}
                    change={change}
                    onChangeItem={(changed) =>
                      setDialog({
                        from: changed.extraItem?.from ?? "FUNDER",
                        item: changed,
                      })
                    }
                  />
                ),
              };
            })}
          />
        </div>
      )}

      <div className="gm-actions">
        {state.role === "PARTNER" && (
          <Button
            disabled={leadOff !== null || ctx.busy}
            onClick={() => setDialog({ from: "LEAD", item: null })}
          >
            <Plus size={15} aria-hidden />
            {t.extraAddLead}
          </Button>
        )}
        {funderOff !== "STAGE" && (
          <Button
            disabled={funderOff !== null || ctx.busy}
            onClick={() => setDialog({ from: "FUNDER", item: null })}
          >
            <Plus size={15} aria-hidden />
            {t.extraAddFunder}
          </Button>
        )}
      </div>
      {state.role === "PARTNER" && (
        <WhyOff text={offText(leadOff, "addLeadItem", state.people)} />
      )}
      {funderOff !== "STAGE" && (
        <WhyOff text={offText(funderOff, "addFunderItem", state.people)} />
      )}

      {dialog !== null && (
        <ExtraItemDialog
          ctx={ctx}
          from={dialog.from}
          item={dialog.item}
          close={() => setDialog(null)}
        />
      )}
    </section>
  );
}

/** Adds, changes or removes something the lead or the funder asked for that the call doesn't list. */
function ExtraItemDialog({
  ctx,
  from,
  item,
  close,
}: {
  ctx: ScreenContext;
  from: "LEAD" | "FUNDER";
  item: AskedItem | null;
  close: () => void;
}) {
  const existing = item?.extraItem ?? null;
  const [text, setText] = useState(existing?.text ?? "");
  const [kind, setKind] = useState<RequirementKind>(
    existing?.kind ?? "DOCUMENT",
  );
  const [mandatory, setMandatory] = useState(existing?.mandatory ?? true);
  const [limit, setLimit] = useState(
    existing?.limit == null ? "" : String(existing.limit),
  );
  const [limitUnit, setLimitUnit] = useState<LimitUnit>(
    existing?.limitUnit ?? "CHARACTERS",
  );
  const [dueDay, setDueDay] = useState(dayPart(existing?.dueAt));
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const stageOff = offText(
    from === "LEAD" ? ctx.allowed.addLeadItem : ctx.allowed.addFunderItem,
    from === "LEAD" ? "addLeadItem" : "addFunderItem",
    ctx.state.people,
  );

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    if (text.trim() === "") {
      setProblem(t.extraTextRequired);
      return;
    }
    const readLimit = readNumber(limit, "WHOLE");
    const wholeLimit = readLimit.ok ? readLimit.value : null;
    if (!readLimit.ok || (wholeLimit !== null && wholeLimit <= 0)) {
      setProblem(t.extraLimitInvalid);
      return;
    }
    if (dueDay !== "" && !isDayString(dueDay)) {
      setProblem(t.dayInvalid);
      return;
    }
    const result = await ctx.run(
      GrantApplication.actions.setExtraItem({
        id: existing?.id ?? generateId(),
        from,
        text: text.trim(),
        kind,
        mandatory,
        ...(wholeLimit === null ? {} : { limit: wholeLimit, limitUnit }),
        ...(dueDay === "" ? {} : { dueAt: toMidnightUtc(dueDay) }),
        rowId: item?.row.id ?? generateId(),
      }),
    );
    if (result.ok) close();
    else setProblem(result.message);
  }

  async function remove() {
    if (existing === null) return;
    setProblem(null);
    const result = await ctx.run(
      GrantApplication.actions.removeExtraItem({ id: existing.id }),
    );
    if (result.ok) close();
    else setProblem(result.message);
  }

  const title =
    existing !== null
      ? t.extraChange
      : from === "LEAD"
        ? t.extraAddLead
        : t.extraAddFunder;

  if (removing) {
    return (
      <Dialog title={t.extraRemoveTitle} close={close}>
        <div className="gm-stack">
          <p>{t.extraRemoveBody}</p>
          <Problem message={problem} />
          <div className="gm-actions">
            <Button onClick={() => setRemoving(false)}>
              {strings.common.back}
            </Button>
            <Button
              kind="danger"
              disabled={ctx.busy}
              onClick={() => void remove()}
            >
              {t.extraRemove}
            </Button>
          </div>
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title={title} close={close}>
      <form className="gm-stack" onSubmit={(event) => void save(event)}>
        {ctx.aiRule === "BANNED" && <PasteReminder />}
        <p className="gm-note">
          {from === "LEAD" ? t.extraLeadNote : t.extraFunderNote}
        </p>
        {existing !== null && <p className="gm-note">{t.extraChangeNote}</p>}
        <label>
          {t.extraText}
          <textarea
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <div className="gm-grid-two">
          <label>
            {t.extraKind}
            <select
              value={kind}
              onChange={(event) =>
                setKind(event.target.value as RequirementKind)
              }
            >
              {KINDS.map((each) => (
                <option key={each} value={each}>
                  {requirementKinds[each][0]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t.extraDue}
            <input
              type="date"
              value={dueDay}
              onChange={(event) => setDueDay(event.target.value)}
            />
          </label>
        </div>
        <div className="gm-grid-two">
          <label>
            {t.extraLimit}
            <input
              type="number"
              min={1}
              step={1}
              inputMode="numeric"
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
            />
          </label>
          <label>
            {t.extraLimitUnit}
            <select
              value={limitUnit}
              onChange={(event) =>
                setLimitUnit(event.target.value as LimitUnit)
              }
            >
              {UNITS.map((each) => (
                <option key={each} value={each}>
                  {t.units[each]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label className="gm-check">
          <input
            type="checkbox"
            checked={mandatory}
            onChange={(event) => setMandatory(event.target.checked)}
          />
          {t.extraMandatory}
        </label>
        <Problem message={problem} />
        <WhyOff text={stageOff} />
        <div className="gm-actions">
          {existing !== null && (
            <Button kind="danger" onClick={() => setRemoving(true)}>
              {t.extraRemove}
            </Button>
          )}
          <Button onClick={close}>{strings.common.cancel}</Button>
          <Button
            type="submit"
            kind="primary"
            disabled={ctx.busy || stageOff !== ""}
          >
            {ctx.busy ? strings.common.saving : strings.common.save}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
