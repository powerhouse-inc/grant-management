import { CircleCheck, FilePenLine, Trash2 } from "lucide-react";
import type { CompanyFact, EvidenceDocument } from "../../lib/companies.js";
import { factSourceView, formatFactValue } from "../../lib/companies.js";
import { fill } from "../../lib/call/text.js";
import { Button, ConfirmationMarker } from "../../ui/components.js";
import { strings } from "../../ui/strings.js";
import { factKeys } from "../../ui/vocabulary.js";
import { FactSource } from "./FactSource.js";

const text = strings.company;

/** A fact's name: its key, or the label a person gave an "Other" fact. */
export function factTitle(fact: CompanyFact): string {
  if (fact.key === "OTHER" && fact.label?.trim()) {
    return fact.label.trim();
  }
  return factKeys[fact.key];
}

export type SeePage = {
  documentId: string;
  title: string;
  page: number;
  quote: string | null;
};

type FactRowProps = {
  fact: CompanyFact;
  /** Every evidence file in the drive: a source may cite another company's file. */
  evidence: readonly EvidenceDocument[];
  /** Who confirmed it, as people read it. */
  confirmedByName?: string;
  onSeePage: (page: SeePage) => void;
  onCorrect: (fact: CompanyFact) => void;
  onRemove: (fact: CompanyFact) => void;
  onConfirm: (fact: CompanyFact) => void;
};

/**
 * One fact as a register line: its name, its value, where it comes from and
 * the words it rests on, whether a person confirmed it and who found it, and
 * the ways to confirm, correct or remove it.
 */
export function FactRow({
  fact,
  evidence,
  confirmedByName,
  onSeePage,
  onCorrect,
  onRemove,
  onConfirm,
}: FactRowProps) {
  const confirmed = fact.confirmedBy != null;
  const source = factSourceView(fact, evidence);
  const { pageOf, page } = source;
  const title = factTitle(fact);

  return (
    <li
      className={"gm-co-fact" + (confirmed ? "" : " gm-unconfirmed")}
      data-confirmed={confirmed ? "true" : "false"}
    >
      <div className="gm-co-fact-label">
        <h4>{title}</h4>
        {fact.year != null ? (
          <span className="gm-note">
            {text.yearLabel} {fact.year}
          </span>
        ) : null}
      </div>

      <p className="gm-co-fact-value">{formatFactValue(fact)}</p>

      <div className="gm-co-fact-status">
        <ConfirmationMarker
          confirmed={confirmed}
          confirmedBy={confirmed ? confirmedByName : undefined}
          maker={source.foundByModel ? "MODEL" : undefined}
          editedBy={source.editedByPerson ? text.aPerson : undefined}
        />
      </div>

      <div className="gm-co-fact-source">
        <FactSource
          view={source}
          onSeePage={
            pageOf !== null && page !== null
              ? () =>
                  onSeePage({
                    documentId: pageOf,
                    title: source.documentTitle ?? text.evidenceHeading,
                    page,
                    quote: source.quote,
                  })
              : undefined
          }
        />
        {source.foundByModel && !confirmed ? (
          <p className="gm-note">{text.foundByAiNote}</p>
        ) : null}
      </div>

      <div className="gm-co-actions gm-co-fact-actions">
        {confirmed ? null : (
          <Button kind="primary" onClick={() => onConfirm(fact)}>
            <CircleCheck size={15} aria-hidden />
            {text.confirmFact}
          </Button>
        )}
        <Button
          kind="quiet"
          iconOnly
          aria-label={fill(text.correctFactNamed, { fact: title })}
          title={text.correctFact}
          onClick={() => onCorrect(fact)}
        >
          <FilePenLine size={16} aria-hidden />
        </Button>
        <Button
          kind="quiet"
          iconOnly
          className="gm-co-remove"
          aria-label={fill(text.removeFactNamed, { fact: title })}
          title={text.removeFact}
          onClick={() => onRemove(fact)}
        >
          <Trash2 size={16} aria-hidden />
        </Button>
      </div>
    </li>
  );
}
