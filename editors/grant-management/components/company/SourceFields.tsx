import { fill } from "../../lib/call/text.js";
import type { SourceDraft } from "../../lib/companies.js";
import { strings } from "../../ui/strings.js";
import { sourceKinds } from "../../ui/vocabulary.js";
import type { SourceKind } from "../../ui/vocabulary.js";

const text = strings.company;

/** An evidence file a source can cite. */
export type CitableFile = {
  id: string;
  title: string;
  /** True for a file of another company. */
  otherCompany: boolean;
};

type SourceFieldsProps = {
  draft: SourceDraft;
  onChange: (draft: SourceDraft) => void;
  files: readonly CitableFile[];
  /** The kind of a source a person can't pick, such as a vault note, kept as it was found. */
  asIsKind?: SourceKind;
  disabled?: boolean;
};

/**
 * Where a value comes from, as a person gives it: their own word with a
 * note, a web page by its link, or a page of an evidence file with the exact
 * words. A vault note or a call stays as it was found unless the person
 * picks another kind.
 */
export function SourceFields({
  draft,
  onChange,
  files,
  asIsKind,
  disabled = false,
}: SourceFieldsProps) {
  const set = (values: Partial<SourceDraft>) =>
    onChange({ ...draft, ...values });
  const chosenMissing =
    draft.kind === "EVIDENCE" &&
    draft.documentId !== "" &&
    !files.some((file) => file.id === draft.documentId);

  return (
    <fieldset className="gm-fieldset gm-stack-sm">
      <legend>{text.sourceKindLabel}</legend>
      <select
        aria-label={text.sourceKindLabel}
        value={draft.kind}
        disabled={disabled}
        onChange={(e) => set({ kind: e.target.value as SourceDraft["kind"] })}
      >
        {asIsKind !== undefined && (
          <option value="AS_IS">
            {fill(text.sourceAsIs, { kind: sourceKinds[asIsKind] })}
          </option>
        )}
        <option value="PERSON">{text.sourceKindPerson}</option>
        <option value="WEB">{text.sourceKindWeb}</option>
        <option value="EVIDENCE">{text.sourceKindEvidence}</option>
      </select>

      {draft.kind === "AS_IS" && (
        <>
          <p className="gm-note">{text.sourceAsIsNote}</p>
          {draft.quote.trim() !== "" && (
            <figure className="gm-citation">
              <blockquote>“{draft.quote.trim()}”</blockquote>
            </figure>
          )}
        </>
      )}

      {draft.kind === "WEB" && (
        <label>
          {text.sourceUrlLabel}
          <input
            type="url"
            required
            inputMode="url"
            value={draft.url}
            disabled={disabled}
            placeholder={text.sourceUrlPlaceholder}
            onChange={(e) => set({ url: e.target.value })}
          />
        </label>
      )}

      {draft.kind === "EVIDENCE" &&
        (files.length === 0 && !chosenMissing ? (
          <p className="gm-note">{text.sourceNoFiles}</p>
        ) : (
          <div className="gm-grid-two">
            <label>
              {text.sourceFileLabel}
              <select
                value={draft.documentId}
                disabled={disabled}
                onChange={(e) => set({ documentId: e.target.value })}
              >
                <option value="">{text.sourceChooseFile}</option>
                {chosenMissing && (
                  <option value={draft.documentId}>
                    {text.sourceDocumentGone}
                  </option>
                )}
                {files.map((file) => (
                  <option key={file.id} value={file.id}>
                    {file.otherCompany
                      ? fill(text.sourceOtherCompanyFile, { title: file.title })
                      : file.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {text.sourcePageLabel}
              <input
                type="number"
                min={1}
                step={1}
                inputMode="numeric"
                value={draft.page}
                disabled={disabled}
                onChange={(e) => set({ page: e.target.value })}
              />
            </label>
          </div>
        ))}

      {draft.kind !== "AS_IS" && (
        <label>
          {draft.kind === "PERSON"
            ? text.factQuoteLabel
            : text.sourceWordsLabel}
          <textarea
            rows={2}
            value={draft.quote}
            disabled={disabled}
            placeholder={
              draft.kind === "PERSON"
                ? text.factQuotePlaceholder
                : text.sourceWordsPlaceholder
            }
            onChange={(e) => set({ quote: e.target.value })}
          />
        </label>
      )}
    </fieldset>
  );
}
