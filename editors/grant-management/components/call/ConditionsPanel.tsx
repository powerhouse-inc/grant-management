import { VaultCitationName } from "../vault/VaultLink.js";
import { useVaultNotes } from "../data/useVaultNotes.js";
import {
  BookOpenText,
  CircleDashed,
  ExternalLink,
  Pencil,
  Plus,
  Quote,
  Scale,
  UserCheck,
} from "lucide-react";
import type {
  JudgedCondition,
  PageRef,
  ShownSource,
  Tally,
} from "../../lib/call/judgements.js";
import type { ChangeMark } from "../../lib/application/call-changes.js";
import type { Allowed } from "../../lib/call/stage-actions.js";
import { testInWords } from "../../lib/call/test-words.js";
import { fill, ourDay } from "../../lib/call/text.js";
import { isPowerBdNote } from "../../lib/powerbd/convert.js";
import type {
  CallFile,
  Condition,
  Maker,
  Outcome,
} from "../../lib/call/types.js";
import {
  Badge,
  Button,
  ChangedBadge,
  ConditionOutcomeBadge,
} from "../../ui/components.js";
import { ExpandableTable } from "../../ui/ExpandableTable.js";
import { strings } from "../../ui/strings.js";
import { conditionOutcomes, makers, sourceKinds } from "../../ui/vocabulary.js";
import { Locked, QuoteBlock } from "./shared.js";

const text = strings.call;

const OUTCOMES = Object.keys(conditionOutcomes) as Outcome[];

const JUDGED_BY: Record<Maker, string> = {
  CODE: text.judgedByCode,
  MODEL: text.judgedByModel,
  PERSON: text.judgedByPerson,
};

const APPLIES: Record<Condition["appliesTo"], string> = {
  EVERYONE: text.appliesEveryone,
  LEAD: text.appliesLead,
  PARTNER: text.appliesPartner,
};

const COLUMNS = [
  { key: "condition", label: text.conditionsTable.condition },
  {
    key: "outcome",
    label: text.conditionsTable.outcome,
    className: "gm-xt-fit",
  },
  { key: "by", label: text.conditionsTable.judgedBy, className: "gm-xt-fit" },
  { key: "marks", label: text.conditionsTable.marks, className: "gm-xt-fit" },
];

/** A condition's outcome, or that nobody judged it yet, as an icon; the opened card says it in words. */
function OutcomeCell({ item }: { item: JudgedCondition }) {
  return item.judgement ? (
    <ConditionOutcomeBadge value={item.judgement.outcome} iconOnly />
  ) : (
    <span
      className="gm-badge gm-badge-icon"
      data-tone="slate"
      title={text.notJudged}
    >
      <CircleDashed size={14} aria-hidden />
      <span className="gm-visually-hidden">{text.notJudged}</span>
    </span>
  );
}

/** What the card marks besides, as icons: corrected by a person, changed by the call. */
function MarksCell({
  corrected,
  change,
}: {
  corrected: boolean;
  change: ChangeMark | null;
}) {
  if (!corrected && change === null) return null;
  return (
    <span className="gm-xt-facts">
      {corrected && (
        <span
          className="gm-badge gm-badge-icon"
          data-tone="green"
          title={text.correctedByPerson}
        >
          <UserCheck size={14} aria-hidden />
          <span className="gm-visually-hidden">{text.correctedByPerson}</span>
        </span>
      )}
      {change !== null && <ChangedBadge version={change.version} iconOnly />}
    </span>
  );
}

const CHECKED_BY: Record<Condition["checkedBy"], string> = {
  REGISTER: text.checkedRegister,
  DECLARATION: text.checkedDeclaration,
  DOCUMENT: text.checkedDocument,
  FUNDER_RECORDS: text.checkedFunderRecords,
};

function SourceRow({
  shown,
  evidenceName,
  onOpenPage,
}: {
  shown: ShownSource;
  evidenceName: (documentId: string) => string | undefined;
  onOpenPage: (page: PageRef, words: string) => void;
}) {
  const { source, page } = shown;
  const vaultNotes = useVaultNotes(
    source.kind === "VAULT" ? [source.documentId] : [],
  );
  const note =
    source.kind === "VAULT" && source.documentId
      ? vaultNotes.get(source.documentId)
      : undefined;
  const name =
    source.kind === "EVIDENCE" && source.documentId
      ? evidenceName(source.documentId)
      : undefined;
  return (
    <figure className="gm-citation">
      <figcaption className="gm-between gm-citation-head">
        <span className="gm-row gm-wrap-row">
          <Quote size={14} aria-hidden />
          <strong>{sourceKinds[source.kind]}</strong>
          {name && <span>{name}</span>}
          {note && source.documentId && (
            <VaultCitationName documentId={source.documentId} note={note} />
          )}
          {source.page != null && (
            <span className="gm-note">
              {strings.common.pageLabel} {source.page}
            </span>
          )}
        </span>
        <span className="gm-row gm-wrap-row gm-citation-meta">
          <span className="gm-note">
            {strings.common.seenOn} {ourDay(source.seenAt)}
          </span>
          {page && (
            <Button
              kind="quiet"
              aria-label={fill(text.seePageOf, { page: page.page })}
              onClick={() => onOpenPage(page, source.quote ?? "")}
            >
              <BookOpenText size={15} aria-hidden />
              {text.seePage}
            </Button>
          )}
          {source.url && (
            <a href={source.url} target="_blank" rel="noreferrer noopener">
              <ExternalLink size={14} aria-hidden /> {text.openLink}
            </a>
          )}
        </span>
      </figcaption>
      {source.quote ? (
        <blockquote>“{source.quote}”</blockquote>
      ) : (
        <p className="gm-note">{text.sourceNoWords}</p>
      )}
    </figure>
  );
}

function ConditionCard({
  item,
  change,
  readingConfirmed,
  files,
  callId,
  mayJudge,
  writeOff,
  evidenceName,
  onJudge,
  onCorrect,
  onOpenPage,
}: {
  item: JudgedCondition;
  /** Set while a change of the call to this condition waits for a person. */
  change: ChangeMark | null;
  readingConfirmed: boolean;
  files: readonly CallFile[];
  callId: string;
  /** Null when there is no application to judge for yet. */
  mayJudge: Allowed | null;
  /** Why the call can't be corrected now, such as being signed out. */
  writeOff: string | undefined;
  evidenceName: (documentId: string) => string | undefined;
  onJudge: (condition: Condition, outcome: Outcome | "") => void;
  onCorrect: (condition: Condition) => void;
  onOpenPage: (page: PageRef, words: string) => void;
}) {
  const { condition, judgement } = item;
  return (
    <article
      className={"gm-condition" + (readingConfirmed ? "" : " gm-unconfirmed")}
      data-confirmed={readingConfirmed ? "true" : "false"}
    >
      <div className="gm-between gm-condition-head">
        <div className="gm-row">
          <span className="gm-num">{condition.number}</span>
          <h3>{condition.text}</h3>
        </div>
        {judgement ? (
          <ConditionOutcomeBadge value={judgement.outcome} />
        ) : (
          <span className="gm-badge gm-badge-dashed" data-tone="slate">
            <CircleDashed size={14} aria-hidden />
            {text.notJudged}
          </span>
        )}
      </div>

      <div className="gm-row gm-wrap-row">
        {judgement && (
          <Badge
            entry={makers[judgement.madeBy]}
            labelOverride={JUDGED_BY[judgement.madeBy]}
            dashed={judgement.madeBy !== "PERSON"}
          />
        )}
        {!item.applies && (
          <span className="gm-badge" data-tone="slate">
            {fill(text.notForOurRole, { who: APPLIES[condition.appliesTo] })}
          </span>
        )}
        {condition.corrected && (
          <span className="gm-badge" data-tone="green">
            <UserCheck size={14} aria-hidden />
            {text.correctedByPerson}
          </span>
        )}
        {change !== null && <ChangedBadge version={change.version} />}
      </div>
      {change !== null && (
        <p className="gm-note">
          {change.matched
            ? text.conditionChanged
            : text.conditionChangedUnmatched}
        </p>
      )}

      {judgement && judgement.why.trim() !== "" && (
        <p className="gm-condition-proof">{judgement.why}</p>
      )}

      {item.sources.length > 0 && (
        <div className="gm-stack-sm">
          <span className="gm-note">{text.proofHeading}</span>
          {item.sources.map((shown) => (
            <SourceRow
              key={shown.key}
              shown={shown}
              evidenceName={evidenceName}
              onOpenPage={onOpenPage}
            />
          ))}
        </div>
      )}

      <div className="gm-stack-sm">
        {!isPowerBdNote(condition.source) && (
          <span className="gm-note">{text.callSays}</span>
        )}
        <QuoteBlock
          quote={condition.source}
          files={files}
          callId={callId}
          onOpenPage={onOpenPage}
        />
        <p className="gm-note">
          {fill(text.checkedByLine, { how: CHECKED_BY[condition.checkedBy] })}
          {condition.group
            ? ` · ${fill(text.groupLine, { group: condition.group })}`
            : ""}
        </p>
        {condition.test && (
          <p className="gm-note">{testInWords(condition.test)}</p>
        )}
      </div>

      <div className="gm-condition-actions">
        <div className="gm-row gm-wrap-row">
          {mayJudge?.ok && (
            <Button onClick={() => onJudge(condition, "")}>
              <Scale size={15} aria-hidden />
              {judgement ? text.judgeAgain : text.judge}
            </Button>
          )}
          <Button
            kind="quiet"
            disabled={writeOff !== undefined}
            title={writeOff}
            onClick={() => onCorrect(condition)}
          >
            <Pencil size={15} aria-hidden />
            {text.correctItem}
          </Button>
        </div>
      </div>
    </article>
  );
}

/**
 * The conditions with their proof. On top is the one condition to settle
 * next, so a person on a phone answers one question at a time.
 */
export function ConditionsPanel({
  items,
  marks,
  next,
  count,
  readingConfirmed,
  hasApplication,
  companyName,
  files,
  callId,
  mayJudge,
  writeOff,
  evidenceName,
  onJudge,
  onCorrect,
  onAdd,
  onOpenPage,
}: {
  items: JudgedCondition[];
  /** The conditions a change of the call left marked, by id. */
  marks: ReadonlyMap<string, ChangeMark>;
  next: JudgedCondition | null;
  count: Tally;
  readingConfirmed: boolean;
  hasApplication: boolean;
  companyName: string;
  files: readonly CallFile[];
  callId: string;
  mayJudge: Allowed | null;
  /** Why the call can't be corrected now, such as being signed out. */
  writeOff: string | undefined;
  evidenceName: (documentId: string) => string | undefined;
  onJudge: (condition: Condition, outcome: Outcome | "") => void;
  onCorrect: (condition: Condition) => void;
  onAdd: () => void;
  onOpenPage: (page: PageRef, words: string) => void;
}) {
  return (
    <section className="gm-stack-sm" aria-labelledby="gm-call-conditions">
      <div className="gm-between">
        <h2 tabIndex={-1} id="gm-call-conditions">
          {text.conditionsHeading} ({items.length})
        </h2>
        <Button
          kind="quiet"
          disabled={writeOff !== undefined}
          title={writeOff}
          onClick={onAdd}
        >
          <Plus size={15} aria-hidden />
          {text.addCondition}
        </Button>
      </div>

      {hasApplication && count.applies > 0 && (
        <p className="gm-note">
          {fill(text.tally, {
            met: count.met,
            notMet: count.notMet,
            open: count.notKnown + count.notJudged,
            declare: count.toDeclare,
          })}
        </p>
      )}
      {!hasApplication && items.length > 0 && (
        <p className="gm-note">{text.judgeNeedsApplication}</p>
      )}
      {mayJudge && !mayJudge.ok && <Locked allowed={mayJudge} />}

      {next && mayJudge?.ok && (
        <div className="gm-question-box">
          <div className="gm-between">
            <strong>{text.nextQuestionHeading}</strong>
            <span className="gm-note">
              {fill(text.nextQuestionLeft, {
                count: count.notKnown + count.notJudged,
              })}
            </span>
          </div>
          <p className="gm-question-prompt">
            {fill(text.judgeQuestion, { company: companyName })}
          </p>
          <p>
            <span className="gm-num">{next.condition.number}</span>{" "}
            {next.condition.text}
          </p>
          <QuoteBlock
            quote={next.condition.source}
            files={files}
            callId={callId}
            onOpenPage={onOpenPage}
          />
          <div className="gm-condition-actions">
            <div className="gm-row gm-wrap-row">
              {OUTCOMES.map((outcome) => (
                <Button
                  key={outcome}
                  onClick={() => onJudge(next.condition, outcome)}
                >
                  {conditionOutcomes[outcome][0]}
                </Button>
              ))}
            </div>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <p className="gm-note">{text.noConditions}</p>
      ) : (
        <ExpandableTable
          labelledBy="gm-call-conditions"
          columns={COLUMNS}
          rows={items.map((item) => {
            const { condition, judgement } = item;
            const change = marks.get(condition.id) ?? null;
            return {
              id: condition.id,
              tone: item.applies ? undefined : "muted",
              cells: {
                condition: (
                  <>
                    <span className="gm-num">{condition.number}</span>
                    <span className="gm-xt-text">{condition.text}</span>
                    {!item.applies && (
                      <span className="gm-note">
                        {fill(text.notForOurRole, {
                          who: APPLIES[condition.appliesTo],
                        })}
                      </span>
                    )}
                  </>
                ),
                outcome: <OutcomeCell item={item} />,
                by: judgement ? (
                  <Badge
                    entry={makers[judgement.madeBy]}
                    labelOverride={JUDGED_BY[judgement.madeBy]}
                    iconOnly
                  />
                ) : null,
                marks: (
                  <MarksCell corrected={condition.corrected} change={change} />
                ),
              },
              detail: () => (
                <ConditionCard
                  item={item}
                  change={change}
                  readingConfirmed={readingConfirmed}
                  files={files}
                  callId={callId}
                  mayJudge={mayJudge}
                  writeOff={writeOff}
                  evidenceName={evidenceName}
                  onJudge={onJudge}
                  onCorrect={onCorrect}
                  onOpenPage={onOpenPage}
                />
              ),
            };
          })}
        />
      )}
    </section>
  );
}
