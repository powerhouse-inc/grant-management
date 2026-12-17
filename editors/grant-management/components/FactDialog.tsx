import { useState } from "react";
import type { FormEvent } from "react";
import { ShieldAlert, TriangleAlert } from "lucide-react";
import type { CompanyFact, FactSave, SourceDraft } from "../lib/companies.js";
import {
  factValueHint,
  sourceDraftOf,
  sourceDraftProblem,
  sourceFromDraft,
  validateFactValue,
} from "../lib/companies.js";
import { Button, Callout, Dialog } from "../ui/components.js";
import { readNumber } from "../lib/numbers.js";
import { strings } from "../ui/strings.js";
import { companySizes, factKeys } from "../ui/vocabulary.js";
import type { CompanySize, FactKey } from "../ui/vocabulary.js";
import { SourceFields } from "./company/SourceFields.js";
import type { CitableFile } from "./company/SourceFields.js";

const FACT_KEY_OPTIONS = Object.keys(factKeys) as FactKey[];
const SIZE_OPTIONS = Object.keys(companySizes) as CompanySize[];

export type FactFormValues = FactSave;

type FactDialogProps = {
  existing?: CompanyFact;
  /** The evidence files a source can cite. */
  files: readonly CitableFile[];
  externalError?: string;
  onSave: (values: FactFormValues) => void;
  onClose: () => void;
};

/**
 * Add or correct a company fact, with where it comes from: a person's word,
 * a web page, or a page of an evidence file. A source left as it was stays
 * exactly as it was found.
 */
export function FactDialog({
  existing,
  files,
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
  const [source, setSource] = useState<SourceDraft>(() =>
    sourceDraftOf(existing?.source),
  );
  const [formError, setFormError] = useState<string>();

  const hint = factValueHint(key);
  const error = formError ?? externalError;
  const isConfirmedEdit = Boolean(existing?.confirmedBy);
  const asIsKind =
    existing?.source.kind === "VAULT" || existing?.source.kind === "CALL"
      ? existing.source.kind
      : undefined;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(undefined);

    if (key === "OTHER" && !label.trim()) {
      setFormError(strings.company.factLabelRequired);
      return;
    }
    const validationError = validateFactValue(key, value);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    let parsedYear: number | undefined;
    const trimmedYear = yearText.trim();
    if (trimmedYear) {
      const read = readNumber(trimmedYear, "WHOLE");
      const n = read.ok ? read.value : null;
      if (n === null || n < 1800 || n > 2200) {
        setFormError(strings.company.factInvalidYear);
        return;
      }
      parsedYear = n;
    }

    const sourceError = sourceDraftProblem(source);
    if (sourceError) {
      setFormError(sourceError);
      return;
    }

    onSave({
      key,
      label: key === "OTHER" ? label.trim() : undefined,
      year: parsedYear,
      value: value.trim(),
      source: sourceFromDraft(
        source,
        existing?.source,
        new Date().toISOString(),
      ),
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
              required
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
                  {companySizes[size][0]}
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
          {hint && key !== "SIZE" && <span className="gm-note">{hint}</span>}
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

        <SourceFields
          draft={source}
          onChange={setSource}
          files={files}
          asIsKind={asIsKind}
        />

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
