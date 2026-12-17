import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  dateCorrection,
  dateFields,
  dateFormOf,
} from "../../lib/call/corrections.js";
import type {
  DateCorrection,
  DateForm,
  NewDate,
} from "../../lib/call/corrections.js";
import type { CallDate, CallFile, DateKind } from "../../lib/call/types.js";
import { Button, Dialog } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { Refused } from "./shared.js";

const text = strings.call;

const KINDS: readonly [DateKind, string][] = [
  ["CUT_OFF", text.dateCutOff],
  ["OPENS", text.dateOpens],
  ["RESULT", text.dateResult],
];

/** The time zones the browser knows, for the list under the field. */
function knownZones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return [];
  }
}

/**
 * Adds a date the reading missed, or corrects one. A day is the funder's
 * day, and a time is the time on the funder's clock.
 */
export function DateDialog({
  date,
  defaultZone,
  files,
  busy,
  refusal,
  newId,
  onAdd,
  onCorrect,
  onClose,
}: {
  /** The date to correct, or null to add one. */
  date: CallDate | null;
  defaultZone: string;
  /** The call's files, to say which one the funder's words are in. */
  files: readonly CallFile[];
  busy: boolean;
  refusal: string | undefined;
  newId: () => string;
  onAdd: (input: NewDate) => Promise<boolean>;
  onCorrect: (input: DateCorrection) => Promise<boolean>;
  onClose: () => void;
}) {
  const [form, setForm] = useState<DateForm>(() =>
    dateFormOf(date, defaultZone, files.at(0)?.id ?? ""),
  );
  const [problem, setProblem] = useState<string>();
  const zones = useMemo(() => knownZones(), []);

  function set<Field extends keyof DateForm>(
    field: Field,
    value: DateForm[Field],
  ) {
    setForm((before) => ({ ...before, [field]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(undefined);
    if (date === null) {
      const fields = dateFields(form);
      if (!fields.ok) {
        setProblem(fields.message);
        return;
      }
      if (await onAdd({ id: newId(), ...fields.value })) onClose();
      return;
    }
    const correction = dateCorrection(date, form);
    if (!correction.ok) {
      setProblem(correction.message);
      return;
    }
    if (correction.value === null) {
      onClose();
      return;
    }
    if (await onCorrect(correction.value)) onClose();
  }

  return (
    <Dialog
      title={date === null ? text.addDateTitle : text.correctDateTitle}
      close={onClose}
    >
      <form className="gm-stack" onSubmit={(event) => void submit(event)}>
        <Refused message={problem ?? refusal} />
        <p className="gm-note">{text.dateNote}</p>
        <label>
          {text.fieldDateKind}
          <select
            value={form.kind}
            onChange={(e) => set("kind", e.target.value as DateKind)}
          >
            {KINDS.map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className="gm-call-grid">
          <label>
            {text.fieldDay}
            <input
              type="date"
              required
              value={form.day}
              onChange={(e) => set("day", e.target.value)}
            />
          </label>
          <label>
            {text.fieldTimeZone}
            <input
              type="text"
              required
              list="gm-call-zones"
              value={form.timeZone}
              placeholder={text.fieldTimeZoneHint}
              onChange={(e) => set("timeZone", e.target.value)}
            />
            <datalist id="gm-call-zones">
              {zones.map((zone) => (
                <option key={zone} value={zone} />
              ))}
            </datalist>
          </label>
        </div>
        <label className="gm-check">
          <input
            type="checkbox"
            checked={form.timeKnown}
            onChange={(e) => set("timeKnown", e.target.checked)}
          />
          {text.fieldTimeKnown}
        </label>
        {form.timeKnown && (
          <label>
            {text.fieldTime}
            <input
              type="time"
              required
              value={form.time}
              onChange={(e) => set("time", e.target.value)}
            />
          </label>
        )}
        <fieldset className="gm-call-fieldset">
          <legend>{text.fieldQuoteOptional}</legend>
          {files.length === 0 ? (
            <p className="gm-note">{text.itemNeedsFile}</p>
          ) : (
            <>
              <div className="gm-call-grid">
                <label>
                  {text.fieldQuoteFile}
                  <select
                    value={form.quoteFileId}
                    onChange={(e) => set("quoteFileId", e.target.value)}
                  >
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
                  rows={2}
                  value={form.quoteWords}
                  onChange={(e) => set("quoteWords", e.target.value)}
                />
              </label>
            </>
          )}
        </fieldset>
        {date !== null && (
          <label className="gm-check">
            <input
              type="checkbox"
              checked={form.gone}
              onChange={(e) => set("gone", e.target.checked)}
            />
            {text.fieldDateGone}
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
    </Dialog>
  );
}
