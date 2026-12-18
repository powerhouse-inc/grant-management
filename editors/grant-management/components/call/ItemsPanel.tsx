import { FileText, Pencil, Plus, UserCheck } from "lucide-react";
import { requirementAnchor } from "../../lib/call/focus.js";
import type { PageRef } from "../../lib/call/judgements.js";
import { fill } from "../../lib/call/text.js";
import type { CallFile, Criterion, Requirement } from "../../lib/call/types.js";
import { Button, RequirementKindBadge } from "../../ui/components.js";
import {
  ExpandableTable,
  type ExpandableTableHandle,
} from "../../ui/ExpandableTable.js";
import { strings } from "../../ui/strings.js";
import type { RefObject } from "react";
import { QuoteBlock } from "./shared.js";

const text = strings.call;

const UNITS: Record<NonNullable<Requirement["limitUnit"]>, string> = {
  CHARACTERS: text.unitCharacters,
  WORDS: text.unitWords,
  PAGES: text.unitPages,
};

/** The funder's form a required item belongs in, when it names one. */
function formLine(
  item: Requirement,
  files: readonly CallFile[],
): string | null {
  if (item.formFileId == null) return null;
  const file = files.find((each) => each.id === item.formFileId);
  return fill(text.formLine, { form: file?.name ?? text.formFileUnknown });
}

/** A person's mark. Items the call no longer has are listed apart, in `GoneItemsPanel`. */
function Marks({ corrected }: { corrected: boolean }) {
  if (!corrected) return null;
  return (
    <span className="gm-badge" data-tone="green">
      <UserCheck size={14} aria-hidden />
      {text.correctedByPerson}
    </span>
  );
}

/** A limit as the card says it, with its unit or saying the unit is not given. */
function limitText(item: Requirement): string | null {
  if (item.limit == null) return null;
  return item.limitUnit
    ? fill(text.limitLine, { limit: item.limit, unit: UNITS[item.limitUnit] })
    : fill(text.limitNoUnit, { limit: item.limit });
}

const REQUIREMENT_COLUMNS = [
  { key: "item", label: text.itemsTable.item },
  { key: "kind", label: text.itemsTable.kind, className: "gm-xt-fit" },
  { key: "needed", label: text.itemsTable.needed, className: "gm-xt-fit" },
];
const CRITERION_COLUMNS = [
  { key: "criterion", label: text.itemsTable.criterion },
  { key: "points", label: text.itemsTable.points, className: "gm-xt-fit" },
];

/** What the funder asks us to hand in, and how the application is scored. */
export function ItemsPanel({
  table,
  requirements,
  criteria,
  threshold,
  readingConfirmed,
  files,
  callId,
  writeOff,
  onCorrectRequirement,
  onCorrectCriterion,
  onAddRequirement,
  onAddCriterion,
  onOpenPage,
}: {
  /** How a link to one item, such as from a blocking finding, opens it. */
  table: RefObject<ExpandableTableHandle | null>;
  /** The items the call still has. */
  requirements: readonly Requirement[];
  criteria: readonly Criterion[];
  /** The points an application needs in all. */
  threshold: number | null;
  readingConfirmed: boolean;
  files: readonly CallFile[];
  callId: string;
  /** Why the call can't be corrected now, such as being signed out. */
  writeOff: string | undefined;
  onCorrectRequirement: (item: Requirement) => void;
  onCorrectCriterion: (item: Criterion) => void;
  onAddRequirement: () => void;
  onAddCriterion: () => void;
  onOpenPage: (page: PageRef, words: string) => void;
}) {
  const cardClass =
    "gm-condition" + (readingConfirmed ? "" : " gm-unconfirmed");
  return (
    <>
      <section className="gm-stack-sm" aria-labelledby="gm-call-requirements">
        <div className="gm-between">
          <h2 tabIndex={-1} id="gm-call-requirements">
            {text.requirementsHeading} ({requirements.length})
          </h2>
          <Button
            kind="quiet"
            disabled={writeOff !== undefined}
            title={writeOff}
            onClick={onAddRequirement}
          >
            <Plus size={15} aria-hidden />
            {text.addRequirement}
          </Button>
        </div>
        {requirements.length === 0 && (
          <p className="gm-note">{text.noRequirements}</p>
        )}
        {requirements.length > 0 && (
          <ExpandableTable
            ref={table}
            labelledBy="gm-call-requirements"
            columns={REQUIREMENT_COLUMNS}
            rows={requirements.map((item) => ({
              id: item.id,
              anchor: requirementAnchor(item.id),
              cells: {
                item: (
                  <>
                    <span className="gm-num">{item.number}</span>
                    <span className="gm-xt-text">{item.text}</span>
                  </>
                ),
                kind: <RequirementKindBadge value={item.kind} />,
                needed: item.mandatory ? text.mandatory : text.optional,
              },
              detail: () => {
                const form = formLine(item, files);
                const limit = limitText(item);
                return (
                  <article className={cardClass + " gm-stack-sm"}>
                    <h3>{item.text}</h3>
                    <div className="gm-row gm-wrap-row">
                      {form !== null && (
                        <span className="gm-badge" data-tone="blue">
                          <FileText size={14} aria-hidden />
                          {form}
                        </span>
                      )}
                      {limit !== null && (
                        <span className="gm-badge" data-tone="slate">
                          {limit}
                        </span>
                      )}
                      {item.copies != null && (
                        <span className="gm-badge" data-tone="slate">
                          {fill(text.copiesLine, { copies: item.copies })}
                        </span>
                      )}
                      {item.maxAgeDays != null && (
                        <span className="gm-badge" data-tone="slate">
                          {fill(text.maxAgeLine, { days: item.maxAgeDays })}
                        </span>
                      )}
                      {item.formats.length > 0 && (
                        <span className="gm-badge" data-tone="slate">
                          {item.formats.join(", ")}
                        </span>
                      )}
                      <Marks corrected={item.corrected} />
                    </div>
                    <QuoteBlock
                      quote={item.source}
                      files={files}
                      callId={callId}
                      onOpenPage={onOpenPage}
                    />
                    <div className="gm-condition-actions">
                      <Button
                        kind="quiet"
                        disabled={writeOff !== undefined}
                        title={writeOff}
                        onClick={() => onCorrectRequirement(item)}
                      >
                        <Pencil size={15} aria-hidden />
                        {text.correctItem}
                      </Button>
                    </div>
                  </article>
                );
              },
            }))}
          />
        )}
      </section>

      <section className="gm-stack-sm" aria-labelledby="gm-call-criteria">
        <div className="gm-between">
          <h2 tabIndex={-1} id="gm-call-criteria">
            {text.criteriaHeading} ({criteria.length})
          </h2>
          <Button
            kind="quiet"
            disabled={writeOff !== undefined}
            title={writeOff}
            onClick={onAddCriterion}
          >
            <Plus size={15} aria-hidden />
            {text.addCriterion}
          </Button>
        </div>
        {threshold !== null && (
          <p className="gm-note">
            {fill(text.thresholdLine, { points: threshold })}
          </p>
        )}
        {criteria.length === 0 && <p className="gm-note">{text.noCriteria}</p>}
        {criteria.length > 0 && (
          <ExpandableTable
            labelledBy="gm-call-criteria"
            columns={CRITERION_COLUMNS}
            rows={criteria.map((item) => ({
              id: item.id,
              cells: {
                criterion: (
                  <>
                    <span className="gm-num">{item.number}</span>
                    <span className="gm-xt-text">{item.name}</span>
                  </>
                ),
                points:
                  item.maxPoints == null
                    ? null
                    : fill(text.pointsLine, { points: item.maxPoints }),
              },
              detail: () => (
                <article className={cardClass + " gm-stack-sm"}>
                  <h3>{item.name}</h3>
                  {(item.threshold != null || item.corrected) && (
                    <div className="gm-row gm-wrap-row">
                      {item.threshold != null && (
                        <span className="gm-badge" data-tone="slate">
                          {fill(text.itemThresholdLine, {
                            points: item.threshold,
                          })}
                        </span>
                      )}
                      <Marks corrected={item.corrected} />
                    </div>
                  )}
                  <QuoteBlock
                    quote={item.source}
                    files={files}
                    callId={callId}
                    onOpenPage={onOpenPage}
                  />
                  <div className="gm-condition-actions">
                    <Button
                      kind="quiet"
                      disabled={writeOff !== undefined}
                      title={writeOff}
                      onClick={() => onCorrectCriterion(item)}
                    >
                      <Pencil size={15} aria-hidden />
                      {text.correctItem}
                    </Button>
                  </div>
                </article>
              ),
            }))}
          />
        )}
      </section>
    </>
  );
}
