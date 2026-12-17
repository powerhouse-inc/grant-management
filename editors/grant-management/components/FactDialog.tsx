import { useState } from "react";
import type { FormEvent } from "react";
import { ShieldAlert, TriangleAlert } from "lucide-react";
import type { CompanyFact } from "../lib/companies.js";
import { factValueHint, validateFactValue } from "../lib/companies.js";
import { Button, Callout, Dialog } from "../ui/components.js";
import { strings } from "../ui/strings.js";
import { companySizes, factKeys } from "../ui/vocabulary.js";
import type { CompanySize, FactKey } from "../ui/vocabulary.js";

const FACT_KEY_OPTIONS = Object.keys(factKeys) as FactKey[];
const SIZE_OPTIONS = Object.keys(companySizes) as CompanySize[];

export type FactFormValues = {
  key: FactKey;
  label?: string;
  year?: number;
  value: string;
  quote?: string;
};

type FactDialogProps = {
  existing?: CompanyFact;
  externalError?: string;
  onSave: (values: FactFormValues) => void;
  onClose: () => void;
};

/** Add or correct a company fact (source kind PERSON). */
export function FactDialog({
  existing,
  externalError,
  onSave,
  onClose,
}: FactDialogProps) {
  const [key, setKey] = useState<FactKey>(existing?.key ?? "TAX_NUMBER");
  const [label, setLabel] = useState(existing?.label ?? "");
  const [yearText, setYearText] = useState(
    existing?.year != null ? String(existing.year) : "",
  );
  const [value, setValue] = useState(existing?.value ?? "");
  const [quote, setQuote] = useState(existing?.source.quote ?? "");
  const [formError, setFormError] = useState<string>();

  const hint = factValueHint(key);
  const error = formError ?? externalError;
  const isConfirmedEdit = Boolean(existing?.confirmedBy);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(undefined);

    const validationError = validateFactValue(key, value);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    let parsedYear: number | undefined;
    const trimmedYear = yearText.trim();
    if (trimmedYear) {
      const n = Number(trimmedYear);
      if (!Number.isInteger(n) || n < 1800 || n > 2200) {
        setFormError(strings.company.factInvalidYear);
        return;
      }
      parsedYear = n;
    }

    onSave({
      key,
      label: key === "OTHER" ? label.trim() || undefined : undefined,
      year: parsedYear,
      value: value.trim(),
      quote: quote.trim() || undefined,
    });
  }

  return (
    <Dialog
      title={
        existing
          ? strings.company.correctFactTitle
          : strings.company.addFactTitle
      }
      close={onClose}
    >
      <form className="gm-stack" onSubmit={handleSubmit}>
        {error && (
          <Callout
            tone="red"
            role="alert"
            icon={<ShieldAlert size={18} aria-hidden />}
          >
            {error}
          </Callout>
        )}

        {isConfirmedEdit && (
          <Callout tone="amber" icon={<TriangleAlert size={17} aria-hidden />}>
            {strings.company.confirmedFactEditNote}
          </Callout>
        )}

        <label>
          {strings.company.factKeyLabel}
          <select
            value={key}
            onChange={(e) => {
              const nextKey = e.target.value as FactKey;
              setKey(nextKey);
              if (
                nextKey === "SIZE" &&
                !SIZE_OPTIONS.includes(value as CompanySize)
              ) {
                setValue("SMALL");
              }
            }}
          >
            {FACT_KEY_OPTIONS.map((k) => (
              <option key={k} value={k}>
                {factKeys[k]}
              </option>
            ))}
          </select>
        </label>

        {key === "OTHER" && (
          <label>
            {strings.company.factCustomLabel}
            <input
              type="text"
              value={label}
              placeholder={strings.company.factCustomLabelPlaceholder}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
        )}

        <label>
          {strings.company.factValueLabel}
          {key === "SIZE" ? (
            <select
              value={
                SIZE_OPTIONS.includes(value as CompanySize) ? value : "SMALL"
              }
              onChange={(e) => setValue(e.target.value)}
            >
              {SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {companySizes[size][0]} ({size})
                </option>
              ))}
            </select>
          ) : key === "REGISTERED_ON" ? (
            <input
              type="date"
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          ) : (
            <input
              type="text"
              required
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          )}
          {hint && <span className="gm-note">{hint}</span>}
        </label>

        <label>
          {strings.company.factYearLabel}
          <input
            type="number"
            inputMode="numeric"
            value={yearText}
            placeholder={strings.company.factYearPlaceholder}
            onChange={(e) => setYearText(e.target.value)}
          />
        </label>

        <label>
          {strings.company.factQuoteLabel}
          <textarea
            rows={2}
            value={quote}
            placeholder={strings.company.factQuotePlaceholder}
            onChange={(e) => setQuote(e.target.value)}
          />
        </label>

        <div className="gm-actions">
          <Button onClick={onClose}>{strings.common.cancel}</Button>
          <Button type="submit" kind="primary">
            {strings.common.save}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
