import { useState } from "react";
import type { FormEvent } from "react";
import { ShieldAlert } from "lucide-react";
import type {
  CompanyAward,
  SourceDraft,
  SourceInput,
} from "../lib/companies.js";
import {
  sourceDraftOf,
  sourceDraftProblem,
  sourceFromDraft,
} from "../lib/companies.js";
import { readNumber } from "../lib/numbers.js";
import { dayPart, isDayString, toMidnightUtc } from "../lib/dates.js";
import { Button, Callout, Dialog } from "../ui/components.js";
import { strings } from "../ui/strings.js";
import { SourceFields } from "./company/SourceFields.js";
import type { CitableFile } from "./company/SourceFields.js";

export type AwardFormValues = {
  programme: string;
  project: string;
  awardedOn: string;
  amount?: number;
  currency?: string;
  /** Null keeps the source the award has. */
  source: SourceInput | null;
};

type AwardDialogProps = {
  existing?: CompanyAward;
  /** The evidence files a source can cite. */
  files: readonly CitableFile[];
  externalError?: string;
  onSave: (values: AwardFormValues) => void;
  onClose: () => void;
};

/** Add or edit a past grant award for a company, with where it comes from. */
export function AwardDialog({
  existing,
  files,
  externalError,
  onSave,
  onClose,
}: AwardDialogProps) {
  const [programme, setProgramme] = useState(existing?.programme ?? "");
  const [project, setProject] = useState(existing?.project ?? "");
  const [awardedDay, setAwardedDay] = useState(
    existing ? dayPart(existing.awardedOn) : "",
  );
  const [amountText, setAmountText] = useState(
    existing?.amount != null ? String(existing.amount) : "",
  );
  const [currency, setCurrency] = useState(existing?.currency ?? "EUR");
  const [source, setSource] = useState<SourceDraft>(() =>
    sourceDraftOf(existing?.source),
  );
  const [formError, setFormError] = useState<string>();

  const error = formError ?? externalError;
  const asIsKind =
    existing?.source.kind === "VAULT" || existing?.source.kind === "CALL"
      ? existing.source.kind
      : undefined;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(undefined);

    const trimmedProgramme = programme.trim();
    const trimmedProject = project.trim();
    if (!trimmedProgramme || !trimmedProject || !isDayString(awardedDay)) {
      setFormError(strings.company.awardRequired);
      return;
    }

    // People write 50 000, 50,000 or 12.500,50 for an amount; an empty field is no amount.
    const amount = readNumber(amountText, "AMOUNT");
    if (!amount.ok) {
      setFormError(strings.company.awardInvalidAmount);
      return;
    }
    const parsedAmount = amount.value ?? undefined;

    const sourceError = sourceDraftProblem(source);
    if (sourceError) {
      setFormError(sourceError);
      return;
    }

    onSave({
      programme: trimmedProgramme,
      project: trimmedProject,
      awardedOn: toMidnightUtc(awardedDay),
      amount: parsedAmount,
      currency: currency.trim() || undefined,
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
          ? strings.company.editAwardTitle
          : strings.company.addAwardTitle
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

        <label>
          {strings.company.awardProgrammeLabel}
          <input
            type="text"
            required
            value={programme}
            placeholder={strings.company.awardProgrammePlaceholder}
            onChange={(e) => setProgramme(e.target.value)}
          />
        </label>

        <label>
          {strings.company.awardProjectLabel}
          <input
            type="text"
            required
            value={project}
            placeholder={strings.company.awardProjectPlaceholder}
            onChange={(e) => setProject(e.target.value)}
          />
        </label>

        <label>
          {strings.company.awardDateLabel}
          <input
            type="date"
            required
            value={awardedDay}
            onChange={(e) => setAwardedDay(e.target.value)}
          />
        </label>

        <div className="gm-grid-two">
          <label>
            {strings.company.awardAmountLabel}
            <input
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
            />
          </label>

          <label>
            {strings.company.awardCurrencyLabel}
            <input
              type="text"
              value={currency}
              placeholder={strings.company.awardCurrencyPlaceholder}
              onChange={(e) => setCurrency(e.target.value)}
            />
          </label>
        </div>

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
