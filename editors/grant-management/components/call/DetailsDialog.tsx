import { useState } from "react";
import type { FormEvent } from "react";
import { COMPANY_SIZES } from "../../kit/rules/funding-rate.js";
import type { CompanySizeValue } from "../../kit/rules/funding-rate.js";
import {
  detailsCorrection,
  detailsFormOf,
} from "../../lib/call/corrections.js";
import type {
  DetailsCorrection,
  DetailsForm,
  SettledDetail,
} from "../../lib/call/corrections.js";
import { fill } from "../../lib/call/text.js";
import type { CallState, CallStatus } from "../../lib/call/types.js";
import { Button, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { callStatuses, companySizes } from "../../ui/vocabulary.js";
import { Refused } from "./shared.js";

const text = strings.call;
const STATUSES = Object.keys(callStatuses) as CallStatus[];

/**
 * Corrects the call's details. Only the fields that changed are sent, and
 * the detail being settled, which the call's files disagree on, even when
 * unchanged.
 */
export function DetailsDialog({
  call,
  settle,
  busy,
  refusal,
  onSave,
  onClose,
}: {
  call: CallState;
  /** A detail the call's files disagree on, opened from its notice. */
  settle?: SettledDetail;
  busy: boolean;
  refusal: string | undefined;
  onSave: (correction: DetailsCorrection) => Promise<boolean>;
  onClose: () => void;
}) {
  // The call as this form was opened on. It may change behind the form, and
  // what somebody else corrected meanwhile isn't this person's to put back.
  const [opened] = useState(call);
  const [held] = useState<DetailsForm>(() => detailsFormOf(opened));
  const [form, setForm] = useState<DetailsForm>(held);
  const [problem, setProblem] = useState<string>();

  function set<Field extends keyof DetailsForm>(
    field: Field,
    value: DetailsForm[Field],
  ) {
    setForm((before) => ({ ...before, [field]: value }));
  }

  function setRate(size: CompanySizeValue, value: string) {
    setForm((before) => ({
      ...before,
      ratesBySize: { ...before.ratesBySize, [size]: value },
    }));
  }

  // The funder's words are asked for only once a rate by size is new or changed.
  const rateChanged = COMPANY_SIZES.some(
    (size) =>
      form.ratesBySize[size].trim() !== "" &&
      form.ratesBySize[size].trim() !== held.ratesBySize[size],
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(undefined);
    const correction = detailsCorrection(
      opened,
      form,
      settle === undefined ? [] : [settle],
    );
    if (!correction.ok) {
      setProblem(correction.message);
      return;
    }
    if (correction.value === null) {
      onClose();
      return;
    }
    if (await onSave(correction.value)) onClose();
  }

  return (
    <Dialog title={text.detailsTitle} close={onClose}>
      <form className="gm-stack" onSubmit={(event) => void submit(event)}>
        <Refused message={problem ?? refusal} />
        {settle !== undefined && (
          <p>
            {fill(text.conflictDialogNote, {
              detail: text.conflictDetails[settle],
            })}
          </p>
        )}
        <p className="gm-note">{text.correctionNote}</p>
        <label>
          {text.fieldTitle}
          <input
            type="text"
            value={form.title}
            onChange={(e) => set("title", e.target.value)}
          />
        </label>
        <div className="gm-call-grid">
          <label>
            {text.fieldFunder}
            <input
              type="text"
              value={form.funder}
              onChange={(e) => set("funder", e.target.value)}
            />
          </label>
          <label>
            {text.fieldProgramme}
            <input
              type="text"
              value={form.programme}
              onChange={(e) => set("programme", e.target.value)}
            />
          </label>
        </div>
        <label>
          {text.fieldLink}
          <input
            type="url"
            inputMode="url"
            value={form.url}
            onChange={(e) => set("url", e.target.value)}
          />
        </label>
        <label>
          {text.fieldSummary}
          <textarea
            rows={3}
            value={form.summary}
            onChange={(e) => set("summary", e.target.value)}
          />
        </label>
        <div className="gm-call-grid">
          <label>
            {text.fieldStatus}
            <select
              value={form.status}
              onChange={(e) => set("status", e.target.value as CallStatus)}
            >
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {callStatuses[status][0]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {text.fieldLanguages}
            <input
              type="text"
              value={form.languages}
              placeholder={text.fieldLanguagesHint}
              onChange={(e) => set("languages", e.target.value)}
            />
          </label>
        </div>
        <label className="gm-check">
          <input
            type="checkbox"
            checked={form.rolling}
            onChange={(e) => set("rolling", e.target.checked)}
          />
          {text.fieldRolling}
        </label>
        <div className="gm-call-grid">
          <label>
            {text.fieldAmountMin}
            <input
              type="text"
              inputMode="decimal"
              value={form.amountMin}
              onChange={(e) => set("amountMin", e.target.value)}
            />
          </label>
          <label>
            {text.fieldAmountMax}
            <input
              type="text"
              inputMode="decimal"
              value={form.amountMax}
              onChange={(e) => set("amountMax", e.target.value)}
            />
          </label>
          <label>
            {text.fieldCurrency}
            <input
              type="text"
              value={form.currency}
              placeholder={text.fieldCurrencyHint}
              maxLength={3}
              onChange={(e) => set("currency", e.target.value)}
            />
          </label>
          <label>
            {text.fieldFundingRate}
            <input
              type="text"
              inputMode="decimal"
              value={form.fundingRate}
              onChange={(e) => set("fundingRate", e.target.value)}
            />
          </label>
          <label>
            {text.fieldThreshold}
            <input
              type="text"
              inputMode="decimal"
              value={form.threshold}
              onChange={(e) => set("threshold", e.target.value)}
            />
          </label>
        </div>
        <fieldset className="gm-call-fieldset">
          <legend>{text.fieldRatesBySize}</legend>
          <p className="gm-note">{text.fieldRatesBySizeNote}</p>
          <div className="gm-call-grid">
            {COMPANY_SIZES.map((size) => (
              <label key={size}>
                {companySizes[size][0]}
                <input
                  type="text"
                  inputMode="decimal"
                  value={form.ratesBySize[size]}
                  onChange={(e) => setRate(size, e.target.value)}
                />
              </label>
            ))}
          </div>
          {rateChanged ? (
            <div className="gm-stack-sm">
              <strong>{text.fieldRatesQuote}</strong>
              <div className="gm-call-grid">
                <label>
                  {text.fieldQuoteFile}
                  <select
                    value={form.ratesFileId}
                    onChange={(e) => set("ratesFileId", e.target.value)}
                  >
                    {call.files.length === 0 ? (
                      <option value="">{text.noFiles}</option>
                    ) : null}
                    {call.files.map((file) => (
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
                    value={form.ratesPage}
                    onChange={(e) => set("ratesPage", e.target.value)}
                  />
                </label>
              </div>
              <label>
                {text.fieldQuoteWords}
                <textarea
                  rows={2}
                  value={form.ratesWords}
                  onChange={(e) => set("ratesWords", e.target.value)}
                />
              </label>
            </div>
          ) : null}
        </fieldset>
        <div className="gm-actions">
          <Button onClick={onClose} disabled={busy}>
            {strings.common.cancel}
          </Button>
          <Button type="submit" kind="primary" disabled={busy}>
            {busy ? strings.common.saving : strings.common.save}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
