import { useState } from "react";
import type { FormEvent } from "react";
import { generateId } from "document-model";
import { GrantApplication } from "document-models/grant-application";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { CodeFinding } from "../../kit/rules/index.js";
import {
  followStored,
  lineInput,
  liveBudget,
} from "../../lib/application/budget.js";
import { saidFinding } from "../../lib/application/finding-words.js";
import { fill, formatAmount, parseAmount } from "../../lib/application/text.js";
import type { BudgetLine } from "../../lib/application/types.js";
import {
  Badge,
  Button,
  Dialog,
  MakerBadge,
  Panel,
} from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { findingBlocking } from "../../ui/vocabulary.js";
import type { ScreenContext } from "./context.js";
import { LaptopOnly, Problem, WhyOff, offText } from "./parts.js";

const t = strings.application;

/** A finding of the budget check, worked out on every change and shown where it applies. */
function BudgetFinding({
  finding,
  currency,
}: {
  finding: CodeFinding;
  currency: string | null | undefined;
}) {
  return (
    <p className="gm-app-budget-finding" role="status">
      {finding.blocks && <Badge entry={findingBlocking} />}
      <MakerBadge value="CODE" />
      <span>{saidFinding(finding, currency)}</span>
    </p>
  );
}

export function BudgetPanel({ ctx }: { ctx: ScreenContext }) {
  const { state, allowed, run } = ctx;
  const currency = ctx.call?.currency;
  const stored = state.requested == null ? "" : String(state.requested);
  const [requested, setRequested] = useState(stored);
  // The amount changed elsewhere: the field follows, unless the person is typing another one.
  const [storedBefore, setStoredBefore] = useState(stored);
  if (stored !== storedBefore) {
    setStoredBefore(stored);
    setRequested(followStored(requested, storedBefore, stored));
  }
  const [line, setLine] = useState<BudgetLine | "NEW" | null>(null);
  const [removing, setRemoving] = useState<BudgetLine | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const editOff = offText(allowed.editBudget, "editBudget", state.people);
  const typed = requested.trim() === "" ? null : parseAmount(requested);
  // While a person types a new amount, the check already runs on it.
  const previewed =
    editOff === "" && typed !== null ? typed : (state.requested ?? null);
  const live = liveBudget(
    { budget: state.budget, requested: previewed, brief: state.brief },
    ctx.call,
    ctx.company,
  );
  const changed = typed !== (state.requested ?? null);
  const money = (amount: number) => formatAmount(amount, currency);

  async function saveRequested(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    if (typed === null) {
      setProblem(t.amountInvalid);
      return;
    }
    const result = await run(
      GrantApplication.actions.setRequested({ requested: typed }),
    );
    if (!result.ok) setProblem(result.message);
  }

  async function remove(target: BudgetLine) {
    setProblem(null);
    const result = await run(
      GrantApplication.actions.removeBudgetLine({ id: target.id }),
    );
    if (result.ok) setRemoving(null);
    else setProblem(result.message);
  }

  return (
    <Panel className="gm-stack gm-app-section">
      <div className="gm-between">
        <h2 id="gm-app-budget" tabIndex={-1}>
          {t.budgetHeading}
        </h2>
        {editOff === "" && (
          <LaptopOnly>
            <Button disabled={ctx.busy} onClick={() => setLine("NEW")}>
              <Plus size={15} aria-hidden />
              {t.budgetAddLine}
            </Button>
          </LaptopOnly>
        )}
      </div>
      {state.role === "PARTNER" && (
        <p className="gm-note">{t.budgetPartnerNote}</p>
      )}
      {ctx.call === null && <p className="gm-note">{t.budgetNoCall}</p>}

      {state.budget.length === 0 ? (
        <p className="gm-note">{t.budgetEmpty}</p>
      ) : (
        <div className="gm-app-table-wrap">
          <table className="gm-app-table">
            <thead>
              <tr>
                <th scope="col">{t.budgetCategory}</th>
                <th scope="col">{t.budgetDescription}</th>
                <th scope="col" className="gm-app-num">
                  {t.budgetAmount}
                </th>
                <th scope="col">{t.budgetEligible}</th>
                <th scope="col">
                  <span className="gm-app-sr">{t.budgetActions}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {state.budget.map((each) => (
                <tr key={each.id}>
                  <th scope="row" data-label={t.budgetCategory}>
                    {each.category}
                  </th>
                  <td data-label={t.budgetDescription}>{each.description}</td>
                  <td
                    className="gm-money gm-app-num"
                    data-label={t.budgetAmount}
                  >
                    {money(each.amount)}
                  </td>
                  <td data-label={t.budgetEligible}>
                    {each.eligible ? t.budgetEligibleYes : t.budgetEligibleNo}
                  </td>
                  <td className="gm-app-budget-actions">
                    {editOff === "" && (
                      <div className="gm-app-laptop gm-row">
                        <Button
                          iconOnly
                          kind="quiet"
                          title={fill(t.budgetEditLine, {
                            line: each.category,
                          })}
                          aria-label={fill(t.budgetEditLine, {
                            line: each.category,
                          })}
                          disabled={ctx.busy}
                          onClick={() => setLine(each)}
                        >
                          <Pencil size={15} aria-hidden />
                        </Button>
                        <Button
                          iconOnly
                          kind="quiet"
                          title={fill(t.budgetRemoveLine, {
                            line: each.category,
                          })}
                          aria-label={fill(t.budgetRemoveLine, {
                            line: each.category,
                          })}
                          disabled={ctx.busy}
                          onClick={() => setRemoving(each)}
                        >
                          <Trash2 size={15} aria-hidden />
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {live.aboutBudget.map((finding) => (
        <BudgetFinding
          key={finding.check + finding.text}
          finding={finding}
          currency={currency}
        />
      ))}

      <dl className="gm-properties gm-app-sums">
        <div>
          <dt>{t.budgetTotal}</dt>
          <dd className="gm-money">{money(live.sums.total)}</dd>
        </div>
        <div>
          <dt>{t.budgetEligibleTotal}</dt>
          <dd className="gm-money">{money(live.sums.eligible)}</dd>
        </div>
        <div>
          <dt>{t.budgetMaxRequest}</dt>
          <dd className="gm-money">
            {live.sums.maxRequest === null
              ? t.budgetNoRate
              : `${money(live.sums.maxRequest)} ${fill(t.budgetRate, {
                  rate: ctx.call?.fundingRate ?? 0,
                })}`}
          </dd>
        </div>
        <div>
          <dt>{t.budgetLimits}</dt>
          <dd className="gm-money">
            {ctx.call?.amountMin == null && ctx.call?.amountMax == null
              ? t.budgetNoLimits
              : [
                  ctx.call.amountMin == null
                    ? null
                    : fill(t.budgetMin, { amount: money(ctx.call.amountMin) }),
                  ctx.call.amountMax == null
                    ? null
                    : fill(t.budgetMax, { amount: money(ctx.call.amountMax) }),
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </dd>
        </div>
        <div>
          <dt>{t.budgetOwnShare}</dt>
          <dd className="gm-money">
            {live.sums.ownShare === null ? t.notSet : money(live.sums.ownShare)}
          </dd>
        </div>
      </dl>

      <form
        className="gm-stack-sm gm-app-requested"
        onSubmit={(event) => void saveRequested(event)}
      >
        <label>
          {t.budgetRequested}
          <input
            type="text"
            inputMode="decimal"
            value={requested}
            disabled={editOff !== ""}
            onChange={(event) => setRequested(event.target.value)}
          />
        </label>
        {live.aboutRequest.map((finding) => (
          <BudgetFinding
            key={finding.check + finding.text}
            finding={finding}
            currency={currency}
          />
        ))}
        {editOff === "" && changed && (
          <div className="gm-actions">
            <Button type="submit" kind="primary" disabled={ctx.busy}>
              {t.budgetSaveRequested}
            </Button>
          </div>
        )}
      </form>
      <Problem message={problem} />
      <WhyOff text={editOff} />

      {line !== null && (
        <LineDialog
          ctx={ctx}
          line={line === "NEW" ? null : line}
          close={() => setLine(null)}
        />
      )}
      {removing !== null && (
        <Dialog title={t.budgetRemoveTitle} close={() => setRemoving(null)}>
          <div className="gm-stack">
            <p>
              {fill(t.budgetRemoveBody, {
                line: removing.category,
                amount: money(removing.amount),
              })}
            </p>
            <Problem message={problem} />
            <div className="gm-actions">
              <Button onClick={() => setRemoving(null)}>
                {strings.common.cancel}
              </Button>
              <Button
                kind="danger"
                disabled={ctx.busy}
                onClick={() => void remove(removing)}
              >
                {strings.common.remove}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </Panel>
  );
}

function LineDialog({
  ctx,
  line,
  close,
}: {
  ctx: ScreenContext;
  line: BudgetLine | null;
  close: () => void;
}) {
  const [category, setCategory] = useState(line?.category ?? "");
  const [description, setDescription] = useState(line?.description ?? "");
  const [amount, setAmount] = useState(line ? String(line.amount) : "");
  const [eligible, setEligible] = useState(line?.eligible ?? true);
  const [problem, setProblem] = useState<string | null>(null);

  async function save(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    const input = lineInput({ category, description, amount, eligible });
    if (!input.ok) {
      setProblem(
        input.problem === "CATEGORY"
          ? t.budgetCategoryRequired
          : t.amountInvalid,
      );
      return;
    }
    const result = await ctx.run(
      GrantApplication.actions.setBudgetLine({
        id: line?.id ?? generateId(),
        ...input.value,
      }),
    );
    if (result.ok) close();
    else setProblem(result.message);
  }

  return (
    <Dialog
      title={line === null ? t.budgetAddLine : t.budgetChangeLine}
      close={close}
    >
      <form className="gm-stack" onSubmit={(event) => void save(event)}>
        <label>
          {t.budgetCategory}
          <input
            type="text"
            value={category}
            placeholder={t.budgetCategoryPlaceholder}
            onChange={(event) => setCategory(event.target.value)}
          />
        </label>
        <label>
          {t.budgetDescription}
          <input
            type="text"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <label>
          {t.budgetAmount}
          <input
            type="text"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
        <label className="gm-check">
          <input
            type="checkbox"
            checked={eligible}
            onChange={(event) => setEligible(event.target.checked)}
          />
          {t.budgetEligibleLabel}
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
