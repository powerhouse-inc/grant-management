import { useState } from "react";
import type { FormEvent } from "react";
import {
  itemCorrection,
  itemFormOf,
  newItem,
  numberTaken,
} from "../../lib/call/corrections.js";
import type {
  ItemCorrection,
  ItemForm,
  NewItem,
} from "../../lib/call/corrections.js";
import { marksGone } from "../../lib/call/gone.js";
import { fill } from "../../lib/call/text.js";
import type {
  CallFile,
  CallState,
  Condition,
  Criterion,
  ItemKind,
  Requirement,
} from "../../lib/call/types.js";
import { Button, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { requirementKinds } from "../../ui/vocabulary.js";
import { Refused } from "./shared.js";

const text = strings.call;

export type HeldItem =
  | { kind: "CONDITION"; item: Condition }
  | { kind: "REQUIREMENT"; item: Requirement }
  | { kind: "CRITERION"; item: Criterion };

const ITEM_KINDS: readonly [ItemKind, string][] = [
  ["CONDITION", text.itemCondition],
  ["REQUIREMENT", text.itemRequirement],
  ["CRITERION", text.itemCriterion],
];

const APPLIES_TO: readonly [ItemForm["appliesTo"], string][] = [
  ["EVERYONE", text.appliesEveryone],
  ["LEAD", text.appliesLead],
  ["PARTNER", text.appliesPartner],
];

const CHECKED_BY: readonly [ItemForm["checkedBy"], string][] = [
  ["REGISTER", text.checkedRegister],
  ["DECLARATION", text.checkedDeclaration],
  ["DOCUMENT", text.checkedDocument],
  ["FUNDER_RECORDS", text.checkedFunderRecords],
];

const FACTS: readonly [Exclude<ItemForm["testFact"], "">, string][] = [
  ["COUNTRY", text.factCountry],
  ["REGION", text.factRegion],
  ["LEGAL_FORM", text.factLegalForm],
  ["REGISTERED_ON", text.factRegisteredOn],
  ["MAIN_ACTIVITY", text.factMainActivity],
  ["SIZE", text.factSize],
  ["EMPLOYEES", text.factEmployees],
  ["TURNOVER", text.factTurnover],
  ["BALANCE_SHEET_TOTAL", text.factBalanceSheetTotal],
  ["SHARE_CAPITAL", text.factShareCapital],
  ["RESEARCH_STAFF", text.factResearchStaff],
  ["EARLIER_AWARD", text.factEarlierAward],
];

const OPS: readonly [ItemForm["testOp"], string][] = [
  ["ONE_OF", text.opOneOf],
  ["NONE_OF", text.opNoneOf],
  ["AT_LEAST", text.opAtLeast],
  ["AT_MOST", text.opAtMost],
  ["BETWEEN", text.opBetween],
];

const LIMIT_UNITS: readonly [Exclude<ItemForm["limitUnit"], "">, string][] = [
  ["CHARACTERS", text.unitCharacters],
  ["WORDS", text.unitWords],
  ["PAGES", text.unitPages],
];

const REQUIREMENT_KINDS = Object.keys(requirementKinds) as ItemForm["kind"][];

/**
 * Adds a condition, a required item or a criterion the reading missed, or
 * corrects one. Every item needs the funder's own words: the reducer
 * refuses one without.
 */
export function ItemDialog({
  held,
  startKind,
  startFileId,
  files,
  lists,
  busy,
  refusal,
  newId,
  onAdd,
  onCorrect,
  onClose,
}: {
  /** The item to correct, or null to add one. */
  held: HeldItem | null;
  /** The kind a new item starts as. */
  startKind: ItemKind;
  /** The file a new item's words start from. The first file by default. */
  startFileId?: string;
  files: readonly CallFile[];
  /** The call's items, to say a number is taken before sending. */
  lists: Pick<CallState, "conditions" | "requirements" | "criteria">;
  busy: boolean;
  refusal: string | undefined;
  newId: () => string;
  onAdd: (input: NewItem) => Promise<boolean>;
  onCorrect: (input: ItemCorrection) => Promise<boolean>;
  onClose: () => void;
}) {
  const firstFileId =
    files.find((file) => file.id === startFileId)?.id ?? files.at(0)?.id ?? "";
  const [form, setForm] = useState<ItemForm>(() =>
    itemFormOf(held?.kind ?? startKind, held?.item ?? null, firstFileId),
  );
  const [problem, setProblem] = useState<string>();
  // A correction that takes the item out of the call waits for a "yes".
  const [goneAsked, setGoneAsked] = useState<ItemCorrection | null>(null);

  function set<Field extends keyof ItemForm>(
    field: Field,
    value: ItemForm[Field],
  ) {
    setForm((before) => ({ ...before, [field]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(undefined);
    const taken = numberTaken(form, lists, held?.item.id ?? null);
    if (taken !== null) {
      setProblem(taken);
      return;
    }
    if (held === null) {
      const item = newItem(form, newId());
      if (!item.ok) {
        setProblem(item.message);
        return;
      }
      if (await onAdd(item.value)) onClose();
      return;
    }
    const correction = itemCorrection(held.item, form);
    if (!correction.ok) {
      setProblem(correction.message);
      return;
    }
    if (correction.value === null) {
      onClose();
      return;
    }
    if (marksGone(held.item, correction.value)) {
      setGoneAsked(correction.value);
      return;
    }
    if (await onCorrect(correction.value)) onClose();
  }

  async function confirmGone() {
    if (goneAsked === null) return;
    const applied = await onCorrect(goneAsked);
    setGoneAsked(null);
    if (applied) onClose();
  }

  const kind = form.itemKind;

  return (
    <Dialog
      title={held === null ? text.addItemTitle : text.correctItemTitle}
      close={onClose}
    >
      <form className="gm-stack" onSubmit={(event) => void submit(event)}>
        <Refused message={problem ?? refusal} />
        <p className="gm-note">{text.correctionNote}</p>
        {files.length === 0 && <p className="gm-note">{text.itemNeedsFile}</p>}

        <div className="gm-call-grid">
          {held === null && (
            <label>
              {text.fieldItemKind}
              <select
                value={kind}
                onChange={(e) => set("itemKind", e.target.value as ItemKind)}
              >
                {ITEM_KINDS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {text.fieldItemNumber}
            <input
              type="text"
              required
              value={form.number}
              placeholder={text.fieldItemNumberHint}
              onChange={(e) => set("number", e.target.value)}
            />
          </label>
        </div>

        <label>
          {kind === "CRITERION" ? text.fieldItemName : text.fieldItemText}
          <textarea
            rows={3}
            required
            value={form.text}
            onChange={(e) => set("text", e.target.value)}
          />
        </label>

        <fieldset className="gm-call-fieldset">
          <legend>{text.fieldQuote}</legend>
          <div className="gm-call-grid">
            <label>
              {text.fieldQuoteFile}
              <select
                value={form.quoteFileId}
                onChange={(e) => set("quoteFileId", e.target.value)}
              >
                {files.length === 0 && <option value="">{text.noFiles}</option>}
                {files.map((file) => (
                  <option key={file.id} value={file.id}>
                    {file.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {text.fieldQuotePage}
              <input
                type="text"
                inputMode="numeric"
                value={form.quotePage}
                onChange={(e) => set("quotePage", e.target.value)}
              />
            </label>
          </div>
          <label>
            {text.fieldQuoteWords}
            <textarea
              rows={3}
              required
              value={form.quoteWords}
              onChange={(e) => set("quoteWords", e.target.value)}
            />
          </label>
        </fieldset>

        {kind === "CONDITION" && (
          <>
            <div className="gm-call-grid">
              <label>
                {text.fieldAppliesTo}
                <select
                  value={form.appliesTo}
                  onChange={(e) =>
                    set("appliesTo", e.target.value as ItemForm["appliesTo"])
                  }
                >
                  {APPLIES_TO.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {text.fieldCheckedBy}
                <select
                  value={form.checkedBy}
                  onChange={(e) =>
                    set("checkedBy", e.target.value as ItemForm["checkedBy"])
                  }
                >
                  {CHECKED_BY.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {text.fieldGroup}
                <input
                  type="text"
                  value={form.group}
                  onChange={(e) => set("group", e.target.value)}
                />
              </label>
            </div>
            <fieldset className="gm-call-fieldset">
              <legend>{text.fieldTest}</legend>
              <p className="gm-note">{text.fieldTestNote}</p>
              <div className="gm-call-grid">
                <label>
                  {text.fieldTestFact}
                  <select
                    value={form.testFact}
                    onChange={(e) =>
                      set("testFact", e.target.value as ItemForm["testFact"])
                    }
                  >
                    <option value="">{text.noTest}</option>
                    {FACTS.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {form.testFact !== "" && (
                  <>
                    <label>
                      {text.fieldTestOp}
                      <select
                        value={form.testOp}
                        onChange={(e) =>
                          set("testOp", e.target.value as ItemForm["testOp"])
                        }
                      >
                        {OPS.map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      {text.fieldTestValues}
                      <input
                        type="text"
                        value={form.testValues}
                        placeholder={text.fieldTestValuesHint}
                        onChange={(e) => set("testValues", e.target.value)}
                      />
                    </label>
                    <label>
                      {text.fieldTestYear}
                      <input
                        type="text"
                        inputMode="numeric"
                        value={form.testYear}
                        onChange={(e) => set("testYear", e.target.value)}
                      />
                    </label>
                  </>
                )}
              </div>
            </fieldset>
          </>
        )}

        {kind === "REQUIREMENT" && (
          <>
            <label>
              {text.fieldFormFile}
              <select
                value={form.formFileId}
                onChange={(e) => set("formFileId", e.target.value)}
              >
                <option value="">{text.noFormFile}</option>
                {form.formFileId !== "" &&
                  !files.some((file) => file.id === form.formFileId) && (
                    <option value={form.formFileId}>
                      {text.formFileUnknown}
                    </option>
                  )}
                {files.map((file) => (
                  <option key={file.id} value={file.id}>
                    {file.name}
                  </option>
                ))}
              </select>
              <span className="gm-note">{text.fieldFormFileNote}</span>
            </label>
            <div className="gm-call-grid">
              <label>
                {text.fieldRequirementKind}
                <select
                  value={form.kind}
                  onChange={(e) =>
                    set("kind", e.target.value as ItemForm["kind"])
                  }
                >
                  {REQUIREMENT_KINDS.map((value) => (
                    <option key={value} value={value}>
                      {requirementKinds[value][0]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {text.fieldLimit}
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.limit}
                  onChange={(e) => set("limit", e.target.value)}
                />
              </label>
              <label>
                {text.fieldLimitUnit}
                <select
                  value={form.limitUnit}
                  onChange={(e) =>
                    set("limitUnit", e.target.value as ItemForm["limitUnit"])
                  }
                >
                  <option value="">{text.noLimitUnit}</option>
                  {LIMIT_UNITS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {text.fieldCopies}
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.copies}
                  onChange={(e) => set("copies", e.target.value)}
                />
              </label>
              <label>
                {text.fieldMaxAge}
                <input
                  type="text"
                  inputMode="numeric"
                  value={form.maxAgeDays}
                  onChange={(e) => set("maxAgeDays", e.target.value)}
                />
              </label>
              <label>
                {text.fieldFormats}
                <input
                  type="text"
                  value={form.formats}
                  placeholder={text.fieldFormatsHint}
                  onChange={(e) => set("formats", e.target.value)}
                />
              </label>
            </div>
            <label className="gm-check">
              <input
                type="checkbox"
                checked={form.mandatory}
                onChange={(e) => set("mandatory", e.target.checked)}
              />
              {text.fieldMandatory}
            </label>
          </>
        )}

        {kind === "CRITERION" && (
          <div className="gm-call-grid">
            <label>
              {text.fieldMaxPoints}
              <input
                type="text"
                inputMode="decimal"
                value={form.maxPoints}
                onChange={(e) => set("maxPoints", e.target.value)}
              />
            </label>
            <label>
              {text.fieldItemThreshold}
              <input
                type="text"
                inputMode="decimal"
                value={form.threshold}
                onChange={(e) => set("threshold", e.target.value)}
              />
            </label>
          </div>
        )}

        {held !== null && (
          <label className="gm-check">
            <input
              type="checkbox"
              checked={form.gone}
              onChange={(e) => set("gone", e.target.checked)}
            />
            {text.fieldItemGone}
          </label>
        )}

        <div className="gm-actions">
          <Button onClick={onClose} disabled={busy}>
            {strings.common.cancel}
          </Button>
          <Button type="submit" kind="primary" disabled={busy}>
            {busy ? strings.common.saving : strings.common.save}
          </Button>
        </div>
      </form>
      {goneAsked !== null && held !== null && (
        <Dialog title={text.goneConfirmTitle} close={() => setGoneAsked(null)}>
          <div className="gm-stack">
            <p>
              {fill(text.goneConfirmBody, {
                name:
                  ITEM_KINDS.find(([value]) => value === held.kind)?.[1] ?? "",
                number: held.item.number,
              })}
            </p>
            <div className="gm-actions">
              <Button disabled={busy} onClick={() => setGoneAsked(null)}>
                {text.goneKeep}
              </Button>
              <Button
                kind="danger"
                disabled={busy}
                onClick={() => void confirmGone()}
              >
                {busy ? strings.common.saving : text.goneConfirm}
              </Button>
            </div>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
